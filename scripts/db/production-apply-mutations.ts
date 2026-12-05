import { getProdDbUrl } from './db-workflow-lib.ts';
import { OperatorError } from './operator-cli-ux.ts';
import { PRODUCTION_APPLY_OPERATION_TYPE } from './production-apply-phases.ts';
import { matchProductionWritePermit } from './production-write-permit.ts';
import {
	ensureCriticalProductionBackup,
	revalidateCriticalProductionBackup,
} from './critical-production-backup.ts';
import {
	applyPreparedProductionPatch,
	prepareProductionPatchFile,
	ProductionPatchApplyError,
} from './run-prod-patch.ts';
import { productionPatchApplyCommand } from './sql-safety.ts';
import type { ProductionApplyPlan, ProductionApplyPlanItem } from './production-apply-plan.ts';
import type {
	ProductionApplyExecuteDeps,
	ProductionApplyOutcomeRow,
} from './production-apply-deps.ts';
import { resolveInvitationPackageInput } from '../provision/invitation-package-input.ts';
import { orchestrateInvitationPromotion } from '../provision/invitation-promotion-orchestrator.ts';
import type { PromotionApplyReport } from '../provision/invitation-promote.ts';

/** Pre-apply checks the live objects only; after the apply every package image must be live. */
export const PRE_APPLY_MEDIA_VERIFICATION_FLAGS = [
	'--provider-only',
	'--allow-empty',
	'--current-state',
] as const;
export const POST_APPLY_MEDIA_VERIFICATION_FLAGS = ['--strict'] as const;

const ARTIFACT_DRIFT_REMEDIATION = [
	'Vuelva a generar y revisar el plan de Production.',
	'No reutilice la autorización de un artefacto anterior.',
];

export function failureDetail(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

export function replaceOutcome(
	outcomes: ProductionApplyOutcomeRow[],
	id: string,
	row: ProductionApplyOutcomeRow,
): void {
	const index = outcomes.findIndex((item) => item.id === id);
	if (index === -1) {
		outcomes.push(row);
		return;
	}
	outcomes[index] = row;
}

export function outcomeFromItem(item: ProductionApplyPlanItem): ProductionApplyOutcomeRow {
	if (item.readiness === 'NOT_APPLICABLE') {
		return { id: item.id, outcome: 'skipped_out_of_scope', detail: item.summary };
	}
	if (item.readiness === 'IN_SYNC') {
		return { id: item.id, outcome: 'already_applied', detail: item.summary };
	}
	if (item.readiness === 'BLOCKED') {
		return { id: item.id, outcome: 'blocked', detail: item.detail };
	}
	if (item.readiness === 'UNKNOWN') {
		return { id: item.id, outcome: 'unknown', detail: item.detail };
	}
	return { id: item.id, outcome: 'pending', detail: item.summary };
}

function assertDelegatedPermit(dbUrl: string, bindingHex: string): void {
	const match = matchProductionWritePermit({
		dbUrl,
		bindingHex,
		operationType: PRODUCTION_APPLY_OPERATION_TYPE,
	});
	if (match === 'ok') return;
	throw new OperatorError({
		title: 'Autorización de Production no reutilizable',
		cause: `El permiso interno no coincide con el plan aprobado (${match}).`,
		code: 'PRODUCTION_WRITE_PERMIT_REQUIRED',
		remediation: [
			'Ejecute pnpm prod:apply con --apply en una TTY del propietario.',
			'Un permiso de otro plan, proceso o proyecto no autoriza esta operación.',
		],
	});
}

function throwInvitationApplyFailure(report: PromotionApplyReport): never {
	throw new OperatorError({
		title: 'Promoción de invitación fallida',
		cause: report.reason ?? report.status,
		code: report.blockCode ?? 'INVITATION_APPLY_FAILED',
		remediation: [
			'Corrija el bloqueo y vuelva a ejecutar pnpm prod:apply.',
			'El plan se reconstruye desde el estado vivo; no edite receipts.',
		],
	});
}

/** Default published-image verifier (lazy import keeps the verifier out of unit tests). */
function defaultMediaVerifier(flags: readonly string[]): (slug: string) => Promise<void> {
	return async (slug: string) => {
		const { assertPublishedImageVerification } =
			await import('../invitation/verify-published-images.ts');
		await assertPublishedImageVerification([
			'--target',
			'production',
			'--slug',
			slug,
			...flags,
		]);
	};
}

async function verifyMediaBeforeApply(
	item: ProductionApplyPlanItem,
	deps: ProductionApplyExecuteDeps,
): Promise<void> {
	const hasPreexisting =
		item.preflight?.engineResult === undefined ||
		typeof item.preflight.engineResult.plan?.targetPreconditions?.existingPublishedVersion ===
			'number';
	const verify =
		deps.verifyInvitationMediaBefore ??
		(deps.applyInvitation
			? undefined
			: defaultMediaVerifier(PRE_APPLY_MEDIA_VERIFICATION_FLAGS));
	if (hasPreexisting && verify) {
		try {
			await deps.timings!.measure('verification', () => verify(item.id), `${item.id}:antes`);
		} catch (error) {
			throw new OperatorError({
				title: 'La verificación previa de imágenes falló',
				cause: failureDetail(error),
				code: 'PUBLISHED_IMAGE_PRECHECK_FAILED',
				remediation: [
					'No se realizó la promoción.',
					'Repare o verifique el objeto activo antes de volver a aplicar.',
				],
			});
		}
	}
}

async function verifyMediaAfterApply(
	item: ProductionApplyPlanItem,
	deps: ProductionApplyExecuteDeps,
	outcomes: ProductionApplyOutcomeRow[],
): Promise<void> {
	const verify =
		deps.verifyInvitationMedia ??
		(deps.applyInvitation
			? undefined
			: defaultMediaVerifier(POST_APPLY_MEDIA_VERIFICATION_FLAGS));
	if (verify) {
		try {
			const slug = item.id;
			await deps.timings!.measure('verification', () => verify(slug), `${slug}:después`);
		} catch (error) {
			replaceOutcome(outcomes, item.id, {
				id: item.id,
				outcome: 'APPLIED_VERIFICATION_FAILED',
				detail: failureDetail(error),
			});
			throw new OperatorError({
				title: 'La verificación de imágenes publicadas falló',
				cause: failureDetail(error),
				code: 'PUBLISHED_IMAGE_VERIFICATION_FAILED',
				remediation: [
					'No declare cerrada la promoción.',
					'Repare los objetos faltantes mediante un manifiesto revisado y vuelva a verificar.',
				],
			});
		}
	}
}

async function applyOneInvitationMutation(
	item: ProductionApplyPlanItem,
	reviewed: ProductionApplyPlan,
	deps: ProductionApplyExecuteDeps,
	outcomes: ProductionApplyOutcomeRow[],
): Promise<boolean> {
	const resolvePackage =
		deps.resolvePackage ??
		(async (slug: string) => {
			const resolved = await resolveInvitationPackageInput({ slug });
			return resolved.packageData;
		});
	const packageData = await resolvePackage(item.id);
	if (packageData.packageHash !== item.binding) {
		throw new OperatorError({
			title: 'El artefacto de invitación cambió antes de escribir',
			cause: `La huella actual de ${item.id} no coincide con el plan revisado.`,
			code: 'ARTIFACT_DRIFT',
			remediation: ARTIFACT_DRIFT_REMEDIATION,
		});
	}
	const applyInvitation: NonNullable<ProductionApplyExecuteDeps['applyInvitation']> =
		deps.applyInvitation ??
		((input) =>
			orchestrateInvitationPromotion({
				ensureBackup: (input) =>
					deps.timings!.measureSync(
						'backup',
						() => ensureCriticalProductionBackup(input),
						item.id,
					),
				packageData: input.packageData,
				updateScope: input.updateScope,
				reviewedPreflight: input.reviewedPreflight,
				acknowledgeDiscardUnpublishedDraft: input.acknowledgeDiscardUnpublishedDraft,
				authorizedProductionPermit: {
					bindingHex: input.authorizedPlanBindingHex,
					operationType: PRODUCTION_APPLY_OPERATION_TYPE,
				},
				requireOwnerApply: async (gate) => {
					assertDelegatedPermit(gate.dbUrl, input.authorizedPlanBindingHex);
				},
			}));
	await verifyMediaBeforeApply(item, deps);
	const publish = () =>
		applyInvitation({
			packageData,
			authorizedPlanBindingHex: reviewed.planId,
			updateScope: item.updateScope,
			reviewedPreflight: item.preflight,
			acknowledgeDiscardUnpublishedDraft: item.readiness === 'READY_AFTER_DISCARD',
		});
	const report = await deps.timings!.measure('publication', publish, item.id);
	if (report.status === 'BLOCKED' || report.status === 'APPLIED_BUT_VERIFICATION_FAILED') {
		replaceOutcome(outcomes, item.id, {
			id: item.id,
			outcome:
				report.status === 'APPLIED_BUT_VERIFICATION_FAILED'
					? 'APPLIED_VERIFICATION_FAILED'
					: 'NOT_APPLIED',
			detail: report.reason ?? report.status,
		});
		throwInvitationApplyFailure(report);
	}
	await verifyMediaAfterApply(item, deps, outcomes);
	replaceOutcome(outcomes, item.id, {
		id: item.id,
		outcome: report.status === 'IN_SYNC' ? 'already_applied' : 'APPLIED_AND_VERIFIED',
		detail: report.status,
	});
	return report.status === 'PROMOTED';
}

export async function applyInvitationMutations(
	mutations: readonly ProductionApplyPlanItem[],
	reviewed: ProductionApplyPlan,
	deps: ProductionApplyExecuteDeps,
	outcomes: ProductionApplyOutcomeRow[],
): Promise<boolean> {
	let wrote = false;
	for (const item of mutations.filter((entry) => entry.domain === 'invitation')) {
		try {
			wrote = (await applyOneInvitationMutation(item, reviewed, deps, outcomes)) || wrote;
		} catch (error) {
			if (
				!(error instanceof OperatorError) ||
				!['NOT_APPLIED', 'APPLIED_VERIFICATION_FAILED'].includes(
					outcomes.find((row) => row.id === item.id)?.outcome ?? '',
				)
			) {
				replaceOutcome(outcomes, item.id, {
					id: item.id,
					outcome: 'NOT_APPLIED',
					detail: failureDetail(error),
				});
			}
			throw error;
		}
	}
	return wrote;
}

export async function applyPatchMutation(
	mutations: readonly ProductionApplyPlanItem[],
	reviewed: ProductionApplyPlan,
	ownerUserId: string | undefined,
	deps: ProductionApplyExecuteDeps,
	outcomes: ProductionApplyOutcomeRow[],
): Promise<boolean> {
	const patchMutation = mutations.find((item) => item.domain === 'patch');
	if (!patchMutation) return false;
	try {
		const prepared = (deps.preparePatch ?? prepareProductionPatchFile)(patchMutation.id);
		if (prepared.fingerprint !== patchMutation.binding) {
			throw new OperatorError({
				title: 'El artefacto de parche cambió antes de escribir',
				cause: `La huella actual de ${patchMutation.id} no coincide con el plan revisado.`,
				code: 'ARTIFACT_DRIFT',
				remediation: [
					'Vuelva a generar y revisar el plan de Production.',
					'No reutilice la autorización de un parche anterior.',
				],
			});
		}
		const dbUrl = (deps.getProductionDbUrl ?? getProdDbUrl)().url;
		const retryCommand = productionPatchApplyCommand(patchMutation.id, prepared.sql);
		const manifestPath =
			deps.preparedCriticalBackupManifestPath ??
			(deps.ensurePatchBackup ?? ensureCriticalProductionBackup)({
				prodDbUrl: dbUrl,
				purpose: 'standalone',
				planId: reviewed.planId,
				retryCommand,
				operationLabel: 'la aplicación del parche especializado',
			}).manifestPath;
		(deps.revalidatePatchBackup ?? revalidateCriticalProductionBackup)({
			prodDbUrl: dbUrl,
			manifestPath,
			retryCommand,
		});
		const applyPatch = deps.applyPatch ?? applyPreparedProductionPatch;
		await applyPatch({
			prepared,
			ownerUserId,
			authorizedPlanBindingHex: reviewed.planId,
		});
		replaceOutcome(outcomes, patchMutation.id, {
			id: patchMutation.id,
			outcome: 'APPLIED_AND_VERIFIED',
		});
		return true;
	} catch (error) {
		replaceOutcome(outcomes, patchMutation.id, {
			id: patchMutation.id,
			outcome:
				error instanceof ProductionPatchApplyError
					? 'APPLIED_VERIFICATION_FAILED'
					: 'NOT_APPLIED',
			detail: failureDetail(error),
		});
		throw error;
	}
}

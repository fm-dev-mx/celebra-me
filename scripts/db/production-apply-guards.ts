import { getProdDbUrl } from './db-workflow-lib.ts';
import { OperatorError } from './operator-cli-ux.ts';
import { prepareProductionPatchFile, resolveProductionPatchApiUrl } from './run-prod-patch.ts';
import { patchSqlRequiresOwnerUserId, productionPatchApplyCommand } from './sql-safety.ts';
import { mutationItemsOf } from './production-apply-plan.ts';
import type { ProductionApplyPlan, ProductionApplyPlanItem } from './production-apply-plan.ts';
import type { ProductionApplyExecuteDeps } from './production-apply-deps.ts';
import { resolveInvitationPackageInput } from '../provision/invitation-package-input.ts';
import { revalidatePromotionVolatilePreconditions } from '../provision/promotion-volatile-revalidation.ts';

const PLAN_DRIFT_REMEDIATION = [
	'Vuelva a ejecutar pnpm prod:apply sin --apply.',
	'Revisar el plan nuevo y aplicar de nuevo (no reutilice la autorización anterior).',
];

export function throwIfPatchMissingOwner(
	mutations: readonly ProductionApplyPlanItem[],
	ownerUserId: string | undefined,
	deps: ProductionApplyExecuteDeps,
): void {
	if (ownerUserId) return;
	const patch = mutations.find((item) => item.domain === 'patch');
	if (!patch) return;
	const prepared = (deps.preparePatch ?? prepareProductionPatchFile)(patch.id);
	if (!patchSqlRequiresOwnerUserId(prepared.sql)) return;
	throw new OperatorError({
		title: 'Falta --owner-user-id',
		cause: 'Este parche asigna dueño y exige --owner-user-id.',
		code: 'OWNER_USER_ID_REQUIRED',
		remediation: [`Reintente con ${productionPatchApplyCommand(patch.id, prepared.sql)}.`],
	});
}

export function throwIfPatchApiIdentityInvalid(
	mutations: readonly ProductionApplyPlanItem[],
	deps: ProductionApplyExecuteDeps,
): void {
	if (!mutations.some((item) => item.domain === 'patch')) return;
	const dbUrl = (deps.getProductionDbUrl ?? getProdDbUrl)().url;
	try {
		resolveProductionPatchApiUrl(dbUrl);
	} catch (error: unknown) {
		throw new OperatorError({
			title: 'Falta la identidad API de Production',
			cause: error instanceof Error ? error.message : String(error),
			code: 'PRODUCTION_API_IDENTITY_INVALID',
			remediation: [
				'PROD_DB_URL debe apuntar al proyecto Production allowlisted.',
				'Si define PROD_SUPABASE_URL, debe coincidir con ese proyecto.',
				'No use SUPABASE_URL local. Este chequeo corre antes del respaldo.',
			],
		});
	}
}

export function throwIfPlanDrifted(reviewed: ProductionApplyPlan, live: ProductionApplyPlan): void {
	if (live.planId === reviewed.planId) return;
	throw new OperatorError({
		title: 'El plan cambió antes de aplicar',
		cause: 'La evidencia en vivo ya no coincide con el plan autorizado.',
		code: 'PLAN_DRIFT',
		remediation: PLAN_DRIFT_REMEDIATION,
	});
}

export function isInvitationOnlyPlan(plan: ProductionApplyPlan): boolean {
	return (
		!plan.scope.schema &&
		!plan.scope.patchFile &&
		plan.items.some((item) => item.domain === 'invitation')
	);
}

/** IN_SYNC items never write (and may lack an approval); only mutations need volatile checks. */
export function invitationItemsNeedingRevalidation(
	plan: ProductionApplyPlan,
): ProductionApplyPlanItem[] {
	const mutationIds = new Set(mutationItemsOf(plan).map((entry) => entry.id));
	return plan.items.filter(
		(item) => item.domain === 'invitation' && item.preflight && mutationIds.has(item.id),
	);
}

export async function revalidateInvitationOnlyPlan(
	reviewed: ProductionApplyPlan,
	deps: ProductionApplyExecuteDeps,
): Promise<void> {
	if (deps.revalidateInvitationPlan) {
		await deps.revalidateInvitationPlan(reviewed);
		return;
	}
	const resolvePackage =
		deps.resolvePackage ??
		(async (target: string) => {
			const resolved = await resolveInvitationPackageInput({ slug: target });
			return resolved.packageData;
		});
	const revalidate = new Set(invitationItemsNeedingRevalidation(reviewed));
	for (const item of reviewed.items.filter((entry) => entry.domain === 'invitation')) {
		const packageData = await resolvePackage(item.id);
		if (item.packageHash && packageData.packageHash !== item.packageHash) {
			throw new OperatorError({
				title: 'El artefacto de invitación cambió antes de aplicar',
				cause: `La huella actual de ${item.id} no coincide con el plan autorizado.`,
				code: 'PLAN_DRIFT',
				remediation: PLAN_DRIFT_REMEDIATION,
			});
		}
		if (!item.preflight || !revalidate.has(item)) continue;
		await revalidatePromotionVolatilePreconditions({
			reviewed: item.preflight,
			packageData,
			getProductionDbUrl: deps.getProductionDbUrl ?? getProdDbUrl,
		});
	}
}

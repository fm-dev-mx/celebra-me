/**
 * Thin Production apply orchestrator.
 *
 * Composes canonical schema preflight/migrate, invitation promotion preflight/apply,
 * and explicit patch primitives. Does not reimplement classifiers, fingerprints,
 * backups, receipts, or SQL execution.
 *
 * Responsibilities live in sibling modules; this file keeps the gate ordering
 * (preflight → owner gate → first write) and re-exports the public surface:
 *   - production-apply-deps: dependency and result types
 *   - production-apply-guards: pre-write guards and drift/revalidation checks
 *   - production-apply-mutations: invitation and patch writes, media verification
 */
import {
	applyProductionApplyPhases,
	ownerGateInputFor,
	PRODUCTION_APPLY_OPERATION_TYPE,
} from './production-apply-phases.ts';
import { getProdDbUrl } from './db-workflow-lib.ts';
import { ProductionApplyTimings } from './production-apply-timings.ts';
import { OperatorError } from './operator-cli-ux.ts';
import { assertServingWorkerFirst } from './production-worker-content-guard.ts';
import { MigrateApplyError, orchestrateMigrate } from './migrate-orchestrator.ts';
import { requireOwnerProductionApply } from './owner-production-apply.ts';
import {
	clearProductionWritePermit,
	withProductionPermitScope,
} from './production-write-permit.ts';
import { ensureCriticalProductionBackup } from './critical-production-backup.ts';
import { inspectPatch } from './production-apply-patch-plan.ts';
import { assertNoPreviewScopeForProduction } from '../provision/preview-write-auth.ts';
import {
	assembleProductionApplyPlan,
	evaluateApplyEligibility,
	mutationItemsOf,
	type ProductionApplyPlan,
	type ProductionApplyPlanItem,
	type ProductionApplyScope,
} from './production-apply-plan.ts';
import type { ProductionApplyCliArgs } from './production-apply-cli-args.ts';
import { toPublicProductionApplyPlan } from './production-apply-format.ts';
import {
	discoverProductionApplySlugs,
	inspectInvitation,
	inspectSchema,
} from './production-apply-inspectors.ts';
import {
	defaultAssertReleaseReadiness,
	type ProductionApplyAssemblerDeps,
	type ProductionApplyExecuteDeps,
	type ProductionApplyExecution,
	type ProductionApplyOutcomeRow,
} from './production-apply-deps.ts';
import {
	invitationItemsNeedingRevalidation,
	isInvitationOnlyPlan,
	revalidateInvitationOnlyPlan,
	throwIfPatchApiIdentityInvalid,
	throwIfPatchMissingOwner,
	throwIfPlanDrifted,
} from './production-apply-guards.ts';
import {
	applyInvitationMutations,
	applyPatchMutation,
	failureDetail,
	outcomeFromItem,
	POST_APPLY_MEDIA_VERIFICATION_FLAGS,
	PRE_APPLY_MEDIA_VERIFICATION_FLAGS,
	replaceOutcome,
} from './production-apply-mutations.ts';

export type {
	ProductionApplyAssemblerDeps,
	ProductionApplyExecuteDeps,
	ProductionApplyExecution,
} from './production-apply-deps.ts';
export {
	invitationItemsNeedingRevalidation,
	POST_APPLY_MEDIA_VERIFICATION_FLAGS,
	PRE_APPLY_MEDIA_VERIFICATION_FLAGS,
};

export async function buildProductionApplyPlan(
	args: ProductionApplyCliArgs,
	deps: ProductionApplyAssemblerDeps = {},
): Promise<ProductionApplyPlan> {
	return deps.timings
		? deps.timings.measure('plan', () => assemblePlan(args, deps))
		: assemblePlan(args, deps);
}

async function assemblePlan(
	args: ProductionApplyCliArgs,
	deps: ProductionApplyAssemblerDeps,
): Promise<ProductionApplyPlan> {
	const scope: ProductionApplyScope = {
		schema: args.schema || args.inspectAll,
		slugs: args.inspectAll || args.allReady ? [] : args.slugs,
		allReady: args.allReady,
		patchFile: args.patchFile,
		inspectAll: args.inspectAll,
	};
	const schemaItem = await inspectSchema(scope.schema, deps, args.expectedPin);
	const schemaReadyInPlan = schemaItem.readiness === 'READY';

	// Explicit --slug keeps expired invitations addressable; only discovery leaves them out.
	const discovered =
		scope.inspectAll || scope.allReady ? discoverProductionApplySlugs(deps) : null;
	const slugList = discovered?.slugs ?? [...scope.slugs];
	const expiredSlugs = discovered?.expiredSlugs ?? [];
	const authoringSlugs = discovered?.authoringSlugs ?? [];

	const invitationItems: ProductionApplyPlanItem[] = [];
	for (const slug of slugList) {
		invitationItems.push(
			await inspectInvitation(
				slug,
				schemaReadyInPlan,
				deps,
				args.acknowledgeDiscardUnpublishedDraft,
			),
		);
	}

	const patchItem = inspectPatch(scope.patchFile, deps);
	const items: ProductionApplyPlanItem[] = [schemaItem, ...invitationItems];
	if (patchItem) items.push(patchItem);

	return assembleProductionApplyPlan(
		{
			...scope,
			slugs: slugList,
		},
		items,
		{ expiredSlugs, authoringSlugs },
	);
}

function throwIfIneligible(plan: ProductionApplyPlan): void {
	const eligibility = evaluateApplyEligibility(plan);
	if (eligibility.ok) return;
	throw new OperatorError({
		title: 'El plan no es aplicable',
		cause: eligibility.detail,
		code: eligibility.code,
		remediation: [
			'Corrija los elementos BLOCKED o UNKNOWN.',
			'Vuelva a ejecutar pnpm prod:apply sin --apply para revisar el plan.',
		],
	});
}

/** One owner confirmation per reviewed plan; runs before any Production write below. */
async function authorizeReviewedPlan(
	reviewed: ProductionApplyPlan,
	mutations: readonly ProductionApplyPlanItem[],
	deps: ProductionApplyExecuteDeps,
): Promise<void> {
	const ownerGateInput = ownerGateInputFor(reviewed, mutations, deps);
	if (ownerGateInput.operationVerb !== 'APPLY' || ownerGateInput.bindingHex !== reviewed.planId) {
		throw new Error('Owner gate input must bind APPLY to the reviewed plan.');
	}
	if (deps.requireOwnerApply) {
		await deps.requireOwnerApply(ownerGateInput);
		return;
	}
	await requireOwnerProductionApply(ownerGateInput);
}

async function applySchemaMutation(
	mutations: readonly ProductionApplyPlanItem[],
	reviewed: ProductionApplyPlan,
	deps: ProductionApplyExecuteDeps,
	outcomes: ProductionApplyOutcomeRow[],
	expectedPin: readonly string[] | null = null,
): Promise<boolean> {
	const schemaMutation = mutations.find((item) => item.domain === 'schema');
	if (!schemaMutation) return false;
	try {
		const applySchema =
			deps.applySchema ??
			((input: { authorizedPlanBindingHex: string }) =>
				orchestrateMigrate({
					target: 'production',
					mode: 'apply',
					expectedPin,
					authorizedPlanBindingHex: input.authorizedPlanBindingHex,
					authorizedPermitOperationType: PRODUCTION_APPLY_OPERATION_TYPE,
					preparedCriticalBackupManifestPath: deps.preparedCriticalBackupManifestPath,
					// Release evidence was verified before the backup, and the post-authorization
					// drift rebuild just re-ran the object audit; the pre-write rebuild still runs.
					sessionSeed: deps.verifiedReleaseSha
						? {
								releaseCheckCompleted: true,
								releaseEvidenceSha: deps.verifiedReleaseSha,
								productionAuditCompleted: true,
							}
						: undefined,
				}));
		const result = await deps.timings!.measure('schema', () =>
			applySchema({ authorizedPlanBindingHex: reviewed.planId }),
		);
		replaceOutcome(outcomes, 'schema', {
			id: 'schema',
			outcome: 'APPLIED_AND_VERIFIED',
			detail: result.plan.pendingVersions.join(', '),
		});
		return result.wrote;
	} catch (error) {
		replaceOutcome(outcomes, 'schema', {
			id: 'schema',
			outcome: error instanceof MigrateApplyError ? error.state : 'NOT_APPLIED',
			detail: failureDetail(error),
		});
		throw error;
	}
}

export async function applyProductionApplyPlan(
	args: ProductionApplyCliArgs,
	deps: ProductionApplyExecuteDeps = {},
): Promise<ProductionApplyExecution> {
	// Before the owner gate and before any write, schema included.
	assertNoPreviewScopeForProduction();
	const timings = deps.timings ?? new ProductionApplyTimings();
	deps = { ...deps, timings };
	const reviewed = await buildProductionApplyPlan(args, deps);
	throwIfIneligible(reviewed);
	const execution = await applyProductionApplyPhases(args, deps, reviewed, {
		buildPlan: buildProductionApplyPlan,
		applyPhase: applyReviewedProductionApplyPlan,
	});
	return { ...execution, timings: timings.rows };
}

async function applyReviewedProductionApplyPlan(
	args: ProductionApplyCliArgs,
	deps: ProductionApplyExecuteDeps,
	reviewed: ProductionApplyPlan,
): Promise<ProductionApplyExecution> {
	throwIfIneligible(reviewed);
	const mutations = mutationItemsOf(reviewed);
	const ownerUserId = args.ownerUserId;
	throwIfPatchMissingOwner(mutations, ownerUserId, deps);
	throwIfPatchApiIdentityInvalid(mutations, deps);
	if (mutations.length === 0) {
		return {
			plan: toPublicProductionApplyPlan(reviewed),
			wrote: false,
			outcomes: reviewed.items.map(outcomeFromItem),
		};
	}

	const hasSchema = mutations.some((item) => item.domain === 'schema');
	const hasPatch = mutations.some((item) => item.domain === 'patch');
	const release = (deps.assertReleaseReadiness ?? defaultAssertReleaseReadiness)({
		remote: hasSchema,
	});
	await assertServingWorkerFirst(mutations, release.sha, deps.assertWorkerServesRelease);
	const shouldPrepareSharedBackup =
		(hasSchema || hasPatch) &&
		Boolean(
			deps.ensureSharedBackup ||
			deps.ensurePatchBackup ||
			(hasSchema && !deps.applySchema) ||
			(hasPatch && !deps.applyPatch),
		);
	let sharedBackupManifest: string | undefined;
	if (shouldPrepareSharedBackup) {
		const dbUrl = (deps.getProductionDbUrl ?? getProdDbUrl)().url;
		const sharedInput = {
			prodDbUrl: dbUrl,
			planId: reviewed.planId,
			retryCommand: 'pnpm prod:apply',
			operationLabel: 'la autorización del plan Production',
		};
		const backup = deps.timings!.measureSync('backup', () =>
			deps.ensureSharedBackup
				? deps.ensureSharedBackup({
						...sharedInput,
						purpose: hasSchema ? 'migrate-pre' : 'standalone',
						reuseExisting: true,
					})
				: deps.ensurePatchBackup
					? deps.ensurePatchBackup({
							...sharedInput,
							purpose: 'standalone',
						})
					: ensureCriticalProductionBackup({
							...sharedInput,
							purpose: hasSchema ? 'migrate-pre' : 'standalone',
							reuseExisting: true,
						}),
		);
		sharedBackupManifest = backup.manifestPath;
	}
	const executeDeps: ProductionApplyExecuteDeps = {
		...deps,
		preparedCriticalBackupManifestPath:
			sharedBackupManifest ?? deps.preparedCriticalBackupManifestPath,
		verifiedReleaseSha: release.sha,
	};

	try {
		await authorizeReviewedPlan(reviewed, mutations, executeDeps);
		if (isInvitationOnlyPlan(reviewed)) {
			await deps.timings!.measure('plan', () =>
				revalidateInvitationOnlyPlan(reviewed, executeDeps),
			);
		} else {
			throwIfPlanDrifted(reviewed, await buildProductionApplyPlan(args, executeDeps));
		}

		const outcomes = reviewed.items.map(outcomeFromItem);
		const wrote = await withProductionPermitScope(
			{
				bindingHex: reviewed.planId,
				operationType: PRODUCTION_APPLY_OPERATION_TYPE,
			},
			async () => {
				const wroteSchema = await applySchemaMutation(
					mutations,
					reviewed,
					executeDeps,
					outcomes,
					args.expectedPin,
				);
				const wroteInvitations = await applyInvitationMutations(
					mutations,
					reviewed,
					executeDeps,
					outcomes,
				);
				const wrotePatch = await applyPatchMutation(
					mutations,
					reviewed,
					ownerUserId,
					executeDeps,
					outcomes,
				);
				return wroteSchema || wroteInvitations || wrotePatch;
			},
		);
		return {
			plan: toPublicProductionApplyPlan(reviewed),
			wrote,
			outcomes,
		};
	} finally {
		clearProductionWritePermit();
	}
}

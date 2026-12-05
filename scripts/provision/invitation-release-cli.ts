#!/usr/bin/env node
/** The sole public managed-invitation release command (Local → Preview → approve → Production). */
/* eslint-disable max-lines, no-useless-assignment -- Managed release CLI handles mode dispatch and per-target planning. */
import { confirm, select } from '@inquirer/prompts';
import { flagValue as value } from '../lib/cli-args.ts';
import { type LocalApplyResult } from './apply-local-invitation.ts';
import { exportInvitationPackage, type InvitationPackageData } from './invitation-package.ts';
import { runImportEngine } from './invitation-import-engine.ts';
import { assertEngineResult } from './invitation-engine-result.ts';
import {
	PackageInputError,
	requireConfirmedPreviewPackage,
	resolveInvitationPackageInput,
} from './invitation-package-input.ts';
import {
	buildCancellationResults,
	buildPreflightBlockedResults,
	deriveLifecycleExitCode,
	deriveLifecycleFinalStatus,
	executeTargetPlans,
	type LifecycleExecutionError,
} from './invitation-lifecycle-execution.ts';
import { lifecycleReleaseBlockFor } from './invitations/lifecycle-gate.ts';
import { getInvitationDefinition } from './invitations/registry.ts';
import { getInvitationAssetSourceDir } from './invitations/invitation-definition.ts';
import { parseAssetPolicy } from './asset-reconciliation.ts';
import type { UpdateScope } from './semantic-delta.ts';
import {
	defaultAssetPolicy,
	parseCliUpdateScope,
	parseReleaseMutationTargets,
	parseTargets,
	checkUnknownFlags,
	requireResolvedUpdateScope,
	resolveCliPruneAssets,
	validateUpdateOptions,
	type InvitationUpdateTarget,
} from './invitation-update-options.ts';
import {
	assessPreviewWriteScope,
	authorizePreviewWriteApply,
	formatPreviewWriteScope,
	type PreviewWriteScopeAssessment,
	verifyPreviewWriteAuthorization,
} from './preview-write-auth.ts';
import { normalizeOperatorArgv } from '../lib/operator-argv.ts';
import {
	formatInvitationGuidance,
	formatPreviewApplyApprovalGuidance,
	translatePreviewNamespaceFailure,
} from './invitation-operator-guidance.ts';
import { LOCAL_DB_URL } from '../db/db-target-config.ts';
import { requirePreviewDbUrl } from '../db/db-workflow-lib.ts';
import { approvePreviewArtifactFromLiveVerification } from './preview-approval-service.ts';
import { getDefaultPreviewApprovalStore } from './preview-approval-store.ts';
import {
	formatPreviewLiveVerificationFailures,
	PREVIEW_LIVE_CHECKLIST_KEYS,
	verifyPreviewArtifactLive,
} from './preview-live-verification.ts';
import {
	assertContentSchemaCurrent,
	planAndApplyLocalContent,
	planAndApplyPreviewContent,
} from './invitation-content-apply.ts';
import {
	formatDryRunPlan,
	formatApplyConfirmation,
	formatApplyResult,
	consolidateTargetFunctionalChanges,
	type OperationalPlanData,
	type TargetPlanData,
	type TargetApplyResultData,
} from './invitation-update-presenter.ts';
import {
	inspectPreviewProvenanceReceipt,
	reconcileStalePreviewProvenance,
	PreviewProvenanceRecoveryError,
} from './preview-provenance-receipt-service.ts';
import type { OperationalPlan } from './invitation-update-plan.ts';
import {
	loadConflictResolutionsFile,
	mergePathPolicies,
	suggestConflictResolutionsFile,
} from './conflict-resolutions.ts';
import { promptFieldSelection } from './invitation-update-field-selection.ts';
import type { ConflictResolutions } from './semantic-delta.ts';
import { formatPreviewReceiptDiagnosis, printStatusReport } from './invitation-release-status.ts';
import { isInteractiveSession, isPromptExit, NonInteractiveError } from '../lib/cli-prompts.ts';
import { isTargetDivergenceConflict } from './promotion-comparison.ts';
import { printHelp } from './invitation-release-help.ts';
import { runProductionReleaseDispatch } from './invitation-release-production.ts';
import {
	assetCounts,
	collectPlanConflicts,
	mergeConflictsFromError,
	sanitizeMessage,
	type StageReport,
} from './invitation-release-support.ts';

async function executeLocalTargetPlan(input: {
	slug: string;
	isTTY: boolean;
	nonInteractive: boolean;
	executionPlans: Map<InvitationUpdateTarget, OperationalPlan>;
	rekeyFrom?: string;
	sourceDir?: string;
	ownerUserId?: string;
	updateScope?: UpdateScope;
	assetPolicy?: ReturnType<typeof parseAssetPolicy>;
	pruneAssets: boolean;
	conflictResolutions?: ReturnType<typeof loadConflictResolutionsFile>;
	acknowledgeDiscardUnpublishedDraft?: boolean;
	reports: StageReport[];
}): Promise<{
	executionPlanId: string;
	receiptPlanId: string;
	result: TargetApplyResultData;
}> {
	if (input.isTTY && !input.nonInteractive) {
		const confirmed = await confirm({
			message: `¿Aplicar la release administrada de "${input.slug}" en Local?`,
			default: false,
		});
		if (!confirmed) {
			throw Object.assign(new Error('OPERATOR_CANCELLED'), {
				mutationStarted: false,
				cancelled: true,
			}) as LifecycleExecutionError;
		}
	}
	const localPlan = input.executionPlans.get('local');
	if (!localPlan) {
		throw Object.assign(new Error('No existe un plan confirmado de Local.'), {
			mutationStarted: false,
		}) as LifecycleExecutionError;
	}
	const executedLocal = await planAndApplyLocalContent({
		slug: input.slug,
		apply: true,
		plan: localPlan,
		rekeyFrom: input.rekeyFrom,
		sourceDir: input.sourceDir,
		ownerUserId: input.ownerUserId,
		updateScope: input.updateScope,
		assetPolicy: input.assetPolicy,
		pruneAssets: input.pruneAssets,
		conflictResolutions: input.conflictResolutions,
		acknowledgeDiscardUnpublishedDraft: input.acknowledgeDiscardUnpublishedDraft,
	});
	input.reports.push({
		stage: 'apply',
		environment: 'local',
		status: executedLocal.isZeroDrift ? 'IN_SYNC' : 'UPDATED',
		plannedOperations: executedLocal.plannedOperations,
		completedOperations: executedLocal.completedOperations,
		databaseInserts: executedLocal.databaseInserts,
		databaseUpdates: executedLocal.databaseUpdates,
		databaseDeletes: executedLocal.databaseDeletes,
		storageUploads: executedLocal.storageUploads,
		storageOverwrites: executedLocal.storageOverwrites,
		storageMoves: executedLocal.storageMoves,
		storageDeletes: executedLocal.storageDeletes,
		assetCounts: assetCounts(executedLocal.actions),
		publishedVersion: executedLocal.publishedVersion,
	});
	return {
		executionPlanId: executedLocal.plan.planId,
		receiptPlanId: executedLocal.receipt?.planId ?? '',
		result: {
			target: 'local',
			planId: executedLocal.plan.planId,
			status: executedLocal.isZeroDrift ? 'SIN CAMBIOS' : 'CAMBIOS APLICADOS',
			completedOperations: executedLocal.completedOperations,
			databaseWrites: {
				inserts: executedLocal.databaseInserts,
				updates: executedLocal.databaseUpdates,
				deletes: executedLocal.databaseDeletes,
			},
			storageMutations: {
				uploads: executedLocal.storageUploads,
				overwrites: executedLocal.storageOverwrites,
				moves: executedLocal.storageMoves,
				deletes: executedLocal.storageDeletes,
			},
			publishedVersion: executedLocal.publishedVersion,
			functionalChanges: executedLocal.functionalChanges,
		},
	};
}

async function executePreviewTargetPlan(input: {
	slug: string;
	isTTY: boolean;
	nonInteractive: boolean;
	confirmationPackage: InvitationPackageData | undefined;
	executionPlans: Map<InvitationUpdateTarget, OperationalPlan>;
	assetPolicy?: ReturnType<typeof parseAssetPolicy>;
	pruneAssets: boolean;
	updateScope?: UpdateScope;
	conflictResolutions?: ReturnType<typeof loadConflictResolutionsFile>;
	acknowledgeDiscardUnpublishedDraft?: boolean;
	rekeyFrom?: string;
	ownerUserId?: string;
	reports: StageReport[];
}): Promise<{
	executionPlanId: string;
	receiptPlanId: string;
	result: TargetApplyResultData;
	confirmationPackage?: InvitationPackageData;
}> {
	try {
		await authorizePreviewWriteApply({
			slug: input.slug,
			operation: 'apply',
			confirmPrompt: `Confirm release invitation "${input.slug}" in Preview? Type YES to proceed: `,
			isInteractive: !input.nonInteractive && input.isTTY,
		});
	} catch (error: unknown) {
		const message = error instanceof Error ? error.message : String(error);
		if (message.includes('PREVIEW_WRITE_CANCELLED')) {
			throw Object.assign(new Error('OPERATOR_CANCELLED'), {
				mutationStarted: false,
				cancelled: true,
			}) as LifecycleExecutionError;
		}
		throw error;
	}
	let currentConfirmationPackage: InvitationPackageData;
	try {
		currentConfirmationPackage = requireConfirmedPreviewPackage(input.confirmationPackage);
	} catch (error) {
		throw Object.assign(error instanceof Error ? error : new Error(String(error)), {
			mutationStarted: false,
		}) as LifecycleExecutionError;
	}
	let dbUrl: string;
	try {
		dbUrl = requirePreviewDbUrl().url;
	} catch {
		throw Object.assign(new Error('PREVIEW_DB_URL no configurada o perímetro inválido.'), {
			mutationStarted: false,
		}) as LifecycleExecutionError;
	}
	const previewPlan = input.executionPlans.get('preview');
	if (!previewPlan) {
		throw Object.assign(new Error('No existe un plan confirmado de Preview.'), {
			mutationStarted: false,
		}) as LifecycleExecutionError;
	}
	const result = await planAndApplyPreviewContent({
		packageData: currentConfirmationPackage,
		targetDbUrl: dbUrl,
		apply: true,
		plan: previewPlan,
		assetPolicy: input.assetPolicy,
		pruneAssets: input.pruneAssets,
		updateScope: input.updateScope,
		conflictResolutions: input.conflictResolutions,
		acknowledgeDiscardUnpublishedDraft: input.acknowledgeDiscardUnpublishedDraft,
		rekeyFrom: input.rekeyFrom,
		ownerUserId: input.ownerUserId,
	});
	const appliedPlan = result.plan;
	if (!appliedPlan) {
		throw Object.assign(new Error('Preview apply returned no plan.'), {
			mutationStarted: true,
		}) as LifecycleExecutionError;
	}
	input.reports.push({
		stage: 'promote',
		environment: 'preview',
		status: result.isZeroDrift ? 'IN_SYNC' : 'UPDATED',
		plannedOperations: result.plannedMutations,
		completedOperations: result.executedMutations,
		databaseInserts: appliedPlan.physicalDatabaseOps.inserts,
		databaseUpdates: appliedPlan.physicalDatabaseOps.updates,
		databaseDeletes: appliedPlan.physicalDatabaseOps.deletes,
		storageUploads: appliedPlan.storageOps.uploads,
		storageOverwrites: appliedPlan.storageOps.overwrites,
		storageMoves: appliedPlan.storageOps.moves,
		storageDeletes: appliedPlan.storageOps.deletes,
		assetCounts: assetCounts(result.actions),
		publishedVersion: result.publishedVersion,
		packageHash: result.packageHash,
		approvalState: result.approvalState ?? 'pending_hosted_validation',
	});
	return {
		executionPlanId: appliedPlan.planId,
		receiptPlanId: result.receipt?.planId ?? '',
		result: {
			target: 'preview',
			planId: appliedPlan.planId,
			status: result.isZeroDrift ? 'SIN CAMBIOS' : 'CAMBIOS APLICADOS',
			completedOperations: result.executedMutations,
			databaseWrites: appliedPlan.physicalDatabaseOps,
			storageMutations: appliedPlan.storageOps,
			publishedVersion: result.publishedVersion,
			functionalChanges: result.functionalChanges,
		},
		confirmationPackage: currentConfirmationPackage,
	};
}

// eslint-disable-next-line complexity -- CLI handles mode dispatch, interactive prompts, and hosted environment flow gates.
export async function main(argv = process.argv.slice(2)): Promise<void> {
	const args = normalizeOperatorArgv(argv);
	checkUnknownFlags(args);
	const json = args.includes('--json');
	const nonInteractive = args.includes('--non-interactive');
	const verbose = args.includes('--verbose');
	const presenterOptions = { verbose };
	// Same gate as the other operator CLIs: all three streams on a terminal and never an agent.
	const isTTY = isInteractiveSession();

	if (args.includes('--help') || args.includes('-h')) {
		printHelp();
		return;
	}

	const previewProvenance = args.includes('--preview-provenance');
	if (
		(args.includes('--diagnose-receipt') || args.includes('--reconcile-stale')) &&
		!previewProvenance
	) {
		throw new Error(
			'--diagnose-receipt y --reconcile-stale solo pueden usarse junto con --preview-provenance.',
		);
	}
	if (previewProvenance) {
		const slug = value(args, '--slug');
		const targets = parseTargets(value(args, '--targets'));
		let packagePath = value(args, '--package');
		const apply = args.includes('--apply');
		const diagnoseReceipt = args.includes('--diagnose-receipt');
		const reconcileStale = args.includes('--reconcile-stale');
		if (diagnoseReceipt || reconcileStale) {
			if (
				!slug ||
				targets.length !== 1 ||
				targets[0] !== 'preview' ||
				(diagnoseReceipt && apply) ||
				(!apply && !args.includes('--dry-run')) ||
				(diagnoseReceipt && reconcileStale)
			) {
				throw new Error(
					'El diagnóstico/recovery de receipts requiere Preview, slug y --dry-run; --reconcile-stale permite --apply y es exclusivo de --diagnose-receipt.',
				);
			}
			if (!packagePath) {
				const definition = getInvitationDefinition(slug);
				const generated = await exportInvitationPackage({
					slug,
					sourceDir: getInvitationAssetSourceDir(definition),
					dryRun: false,
				});
				packagePath = generated.packagePath ?? undefined;
			}
			if (!packagePath)
				throw new Error('No fue posible preparar el paquete local para diagnóstico.');
			const result = diagnoseReceipt
				? await inspectPreviewProvenanceReceipt({ packagePath })
				: await reconcileStalePreviewProvenance({ packagePath, apply: false });
			if (apply) {
				if (!result.recoveryEligible) {
					throw new PreviewProvenanceRecoveryError(
						'PREVIEW_RECONCILE_BLOCKED',
						result.message,
					);
				}
				await authorizePreviewWriteApply({
					slug,
					operation: 'provenance-recovery',
					confirmPrompt: `Confirme la recuperación metadata-only de Preview para "${slug}". Escriba YES para continuar: `,
					isInteractive: !nonInteractive && isTTY,
				});
				const applied = await reconcileStalePreviewProvenance({ packagePath, apply: true });
				if (json) console.log(JSON.stringify(applied, null, 2));
				else console.log(formatPreviewReceiptDiagnosis(applied));
				return;
			}
			if (json) console.log(JSON.stringify(result, null, 2));
			else console.log(formatPreviewReceiptDiagnosis(result));
			if (result.status === 'BLOCKED') process.exitCode = 1;
			return;
		}
		throw new Error(
			'--preview-provenance requiere --diagnose-receipt o --reconcile-stale. El baseline se registra con el apply canónico de Preview; para Production use --package-hash <hash> --approve.',
		);
	}

	const packageHash = value(args, '--package-hash');
	const approve = args.includes('--approve');
	if (packageHash || approve) {
		if (!packageHash || !approve || args.includes('--apply')) {
			throw new Error('Direct Preview approval requires --package-hash <hash> --approve.');
		}
		const pending = getDefaultPreviewApprovalStore().get(packageHash);
		if (!pending) {
			throw new Error(
				`No pending Preview approval exists in the shared store for package ${packageHash}.`,
			);
		}
		if (pending.approvalState === 'approved') {
			const already = {
				approval: pending.approvalState,
				packageHash: pending.packageHash,
				slug: pending.slug,
			};
			if (json) console.log(JSON.stringify(already, null, 2));
			else {
				console.log(
					`Aprobación ya registrada: ${already.approval} · ${already.slug} · ${already.packageHash.slice(0, 16)}`,
				);
				console.log(
					formatPreviewApplyApprovalGuidance({
						slug: pending.slug,
						packageHash: pending.packageHash,
						approvalState: 'approved',
					}),
				);
			}
			return;
		}
		// Fail fast on a missing task scope before the live Preview checks run.
		verifyPreviewWriteAuthorization({
			slug: pending.slug,
			targets: ['preview'],
			apply: true,
			operation: 'approve',
			isInteractive: !nonInteractive && isTTY,
		});
		const live = await verifyPreviewArtifactLive(pending);
		if (!json) {
			console.log(`Verificación Preview en vivo · ${pending.slug}`);
			for (const key of PREVIEW_LIVE_CHECKLIST_KEYS) {
				console.log(`  ${live.checklistResults[key] ? 'OK' : 'FALLO'}  ${key}`);
			}
		}
		if (!live.ok) {
			if (!json) {
				for (const line of formatPreviewLiveVerificationFailures(live)) {
					console.log(line);
				}
			}
			const failed = PREVIEW_LIVE_CHECKLIST_KEYS.filter((key) => !live.checklistResults[key]);
			throw new Error(`LIVE_PREVIEW_VERIFICATION_FAILED: ${failed.join(', ')}.`);
		}
		if (!nonInteractive && isTTY) {
			const decision = await select({
				message: `¿Aprobar la release verificada de Preview para "${pending.slug}"?`,
				default: 'cancel',
				choices: [
					{ name: 'Cancelar', value: 'cancel' as const },
					{ name: 'Aprobar Preview', value: 'approve' as const },
				],
			});
			if (decision !== 'approve') {
				throw new Error(
					'PREVIEW_WRITE_CANCELLED: Operator cancelled the Preview approval.',
				);
			}
		}
		const finalized = approvePreviewArtifactFromLiveVerification({
			packageHash,
			reviewedBy: process.env.USERNAME?.trim() || process.env.USER?.trim() || 'preview-owner',
			live,
		});
		const result = {
			approval: finalized.approvalState,
			packageHash: finalized.packageHash,
			slug: finalized.slug,
		};
		if (json) console.log(JSON.stringify(result, null, 2));
		else
			console.log(
				`Aprobación completada: ${result.approval} · ${result.slug} · ${result.packageHash.slice(0, 16)}`,
			);
		return;
	}

	const statusMode = args.includes('--status');
	const apply = args.includes('--apply');
	const dryRun = args.includes('--dry-run');

	const modeCount = (statusMode ? 1 : 0) + (apply ? 1 : 0) + (dryRun ? 1 : 0);
	if (modeCount > 1) {
		throw new Error(
			'Conflicting mode options specified. Choose exactly one of --status, --dry-run, or --apply.',
		);
	}

	const interactive = isInteractiveSession() && !nonInteractive && !json;
	if (args.length === 0 && !interactive) {
		throw new NonInteractiveError('invitation:release', 'pnpm invitation:release -- --help');
	}

	const slug = value(args, '--slug');
	const rekeyFrom = value(args, '--rekey-from');
	let targets = parseTargets(value(args, '--targets'));
	const sourceDir = value(args, '--source-dir');
	const packagePath = value(args, '--package');

	// This CLI executes one explicit mode. `pnpm dbs` is the interactive entry point: it reads every
	// environment and prints the exact next command, so no second menu lives here.
	if (modeCount === 0) {
		if (!interactive) {
			throw new NonInteractiveError(
				'invitation:release',
				'--non-interactive with --status, --dry-run or --apply',
			);
		}
		throw new Error(
			'Indique un modo: --status, --dry-run o --apply. El menú interactivo es pnpm dbs; imprime el comando exacto para cada invitación y entorno.',
		);
	}

	const parsedScope = parseCliUpdateScope(args);

	const conflictResolutionsPath = value(args, '--conflict-resolutions');
	const fieldSelectionsPath = value(args, '--field-selections');
	let conflictResolutions: ConflictResolutions | undefined;
	const fileConflictResolutions = conflictResolutionsPath
		? loadConflictResolutionsFile(conflictResolutionsPath)
		: undefined;
	const fileFieldSelections = fieldSelectionsPath
		? loadConflictResolutionsFile(fieldSelectionsPath, 'selección de campos')
		: undefined;
	conflictResolutions = mergePathPolicies(fileFieldSelections, fileConflictResolutions);

	let pruneAssets = resolveCliPruneAssets(args, parsedScope);
	const acknowledgeDiscardUnpublishedDraft = args.includes(
		'--acknowledge-discard-unpublished-draft',
	);

	// Default targets to local if interactive or unassigned
	if (targets.length === 0 && (slug || statusMode)) {
		targets = ['local'];
	}

	const requestedTargets = value(args, '--targets') ?? targets.join(',');
	targets = statusMode
		? parseTargets(requestedTargets)
		: parseReleaseMutationTargets(requestedTargets);
	if (targets.length === 0 && (slug || statusMode)) {
		targets = ['local'];
	}
	validateUpdateOptions({
		slug,
		targets,
		rekeyFrom,
		isMutation: !statusMode,
		allowProductionMutation: true,
	});

	if (statusMode) {
		await printStatusReport({
			slug,
			targets,
			includeUnmanaged: args.includes('--include-unmanaged'),
			includeExpired: args.includes('--include-expired'),
			includeDemos: args.includes('--include-demos'),
			json,
		});
		return;
	}

	if ((apply ? 1 : 0) + (dryRun ? 1 : 0) !== 1) {
		throw new Error('Specify exactly one of --dry-run or --apply.');
	}

	if (!slug || targets.length === 0) {
		throw new Error(
			'Non-interactive mode requires --slug, --targets, and --dry-run or --apply.',
		);
	}

	const definition = getInvitationDefinition(slug);
	const updateScope = requireResolvedUpdateScope({
		updateScope: parsedScope,
		deliveryScope: definition.deliveryScope,
	});
	pruneAssets = resolveCliPruneAssets(args, updateScope);
	const assetPolicy = parseAssetPolicy(
		value(args, '--asset-policy') ?? defaultAssetPolicy(updateScope),
	);
	if (assetPolicy === 'preserve' && updateScope === 'content-and-assets') {
		throw new Error(
			'Asset policy "preserve" conflicts with update scope "content-and-assets". Choose verify, missing, or sync.',
		);
	}

	// ── Production promote (approved Preview → Production) ───────────────────
	if (targets.length === 1 && targets[0] === 'production') {
		await runProductionReleaseDispatch({
			slug,
			definition,
			sourceDir,
			packagePath,
			allowStalePackage: args.includes('--allow-stale-package'),
			ownerUserId: value(args, '--owner-user-id'),
			assetPolicyRaw: value(args, '--asset-policy'),
			pruneAssets,
			updateScope: parsedScope,
			conflictResolutionsPath: value(args, '--conflict-resolutions'),
			acknowledgeDiscardUnpublishedDraft,
			apply: Boolean(apply),
			json,
			verbose,
		});
		return;
	}

	// Preview write scope preflight, before any package resolution, planning or remote work:
	// a non-interactive apply fails fast with the same error the write gate would raise later,
	// and a dry-run reports what a non-interactive apply would need.
	let previewWriteScope: PreviewWriteScopeAssessment | undefined;
	if (targets.includes('preview')) {
		// Hosted targets only receive published definitions; Local stays open for authoring.
		const lifecycleBlock = slug ? lifecycleReleaseBlockFor(slug, 'preview') : null;
		if (lifecycleBlock) throw new Error(lifecycleBlock);
		if (apply) {
			verifyPreviewWriteAuthorization({
				slug,
				targets: ['preview'],
				apply: true,
				operation: 'apply',
				isInteractive: !nonInteractive && isTTY,
			});
		} else {
			previewWriteScope = assessPreviewWriteScope({
				slug,
				operation: 'apply',
				isInteractive: false,
			});
			if (!json) console.log(formatPreviewWriteScope(previewWriteScope));
		}
	}

	const ownerUserId = value(args, '--owner-user-id');
	const reports: StageReport[] = [];
	let targetPlans: TargetPlanData[] = [];
	// Used by apply presentation and exit-code derivation after executeTargetPlans.
	const targetResults: TargetApplyResultData[] = [];
	const executionPlans = new Map<InvitationUpdateTarget, OperationalPlan>();
	let packageInput;
	try {
		packageInput = await resolveInvitationPackageInput({
			slug,
			sourceDir,
			packagePath,
			allowStalePackage: args.includes('--allow-stale-package'),
		});
	} catch (error) {
		const inputError =
			error instanceof PackageInputError
				? error
				: new PackageInputError(
						'PACKAGE_INVALID',
						'No fue posible resolver un paquete válido. Corrija el origen y vuelva a ejecutar el preflight.',
						error,
					);
		const technicalDetail = sanitizeMessage(inputError.technicalCause ?? inputError.code);
		const blockedPlans: TargetPlanData[] = targets.map((target) => ({
			target,
			status: 'BLOQUEADO',
			reason: inputError.safeReason,
			plannedOperations: 0,
			expectedDatabaseWrites: { inserts: 0, updates: 0, deletes: 0 },
			expectedStorageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
			actions: [],
		}));
		const inputReports: StageReport[] = targets.map((target) => ({
			stage: 'package',
			environment: target,
			status: 'BLOCKED',
			reasonCode: inputError.code,
			reason: inputError.safeReason,
			remainingAction: `Detalle técnico sanitizado: ${technicalDetail}`,
		}));
		if (apply) {
			const blockedResults = buildPreflightBlockedResults(targets, blockedPlans) ?? [];
			if (json) {
				console.log(
					JSON.stringify(
						{
							invitation: slug,
							status: 'BLOQUEADO',
							reasonCode: inputError.code,
							reason: inputError.safeReason,
							targetPlans: blockedPlans,
							targetResults: blockedResults,
							reports: inputReports,
						},
						null,
						2,
					),
				);
			} else {
				console.error(
					formatApplyResult({
						invitation: slug,
						status: 'BLOQUEADO',
						environment: targets.join(', '),
						completedOperations: 0,
						databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
						reason: inputError.safeReason,
						targetResults: blockedResults,
					}),
				);
			}
		} else {
			const blockedPlan: OperationalPlanData = {
				invitation: slug,
				targets,
				isZeroDrift: false,
				plannedOperations: 0,
				expectedDatabaseWrites: { inserts: 0, updates: 0, deletes: 0 },
				expectedStorageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
				actions: [],
				targetPlans: blockedPlans,
			};
			if (json) {
				console.log(
					JSON.stringify(
						{
							invitation: slug,
							status: 'BLOCKED',
							reasonCode: inputError.code,
							reason: inputError.safeReason,
							reports: inputReports,
							plan: blockedPlan,
						},
						null,
						2,
					),
				);
			} else {
				console.error(formatDryRunPlan(blockedPlan, presenterOptions));
			}
		}
		process.exitCode = 1;
		return;
	}
	const resolvedPackage = packageInput.packagePath;
	let confirmationPackage: InvitationPackageData = packageInput.packageData;

	let localResult: LocalApplyResult | undefined;
	let isZeroDrift = false;
	let plannedOperations = 0;
	let planData: OperationalPlanData | undefined;
	let selectionPassDone = Boolean(fileFieldSelections);

	// ── PREFLIGHT INSPECTION PHASE FOR ALL SELECTED TARGETS ─────────────────────
	while (true) {
		reports.length = 0;
		targetPlans = [];
		executionPlans.clear();
		localResult = undefined;

		for (const target of targets) {
			if (target === 'local') {
				try {
					assertContentSchemaCurrent({ target: 'local', dbUrl: LOCAL_DB_URL });
					localResult = await planAndApplyLocalContent({
						slug,
						apply: false,
						rekeyFrom,
						sourceDir,
						ownerUserId,
						updateScope,
						assetPolicy,
						pruneAssets,
						conflictResolutions,
						acknowledgeDiscardUnpublishedDraft,
					});
					executionPlans.set('local', localResult.plan);
					targetPlans.push({
						target: 'local',
						planId: localResult.plan?.planId,
						status: localResult.isZeroDrift ? 'SIN CAMBIOS' : 'CAMBIOS PENDIENTES',
						plannedOperations: localResult.plannedOperations,
						expectedDatabaseWrites: {
							inserts: localResult.databaseInserts,
							updates: localResult.databaseUpdates,
							deletes: localResult.databaseDeletes,
						},
						expectedStorageMutations: {
							uploads: localResult.storageUploads,
							overwrites: localResult.storageOverwrites,
							moves: localResult.storageMoves,
							deletes: localResult.storageDeletes,
						},
						actions: localResult.actions,
						functionalChanges: localResult.functionalChanges,
						publishedVersion: localResult.publishedVersion,
					});
					reports.push({
						stage: 'plan',
						environment: 'local',
						status: localResult.isZeroDrift ? 'IN_SYNC' : 'SKIPPED',
						plannedOperations: localResult.plannedOperations,
						completedOperations: 0,
						databaseInserts: localResult.databaseInserts,
						databaseUpdates: localResult.databaseUpdates,
						databaseDeletes: localResult.databaseDeletes,
						storageUploads: localResult.storageUploads,
						storageOverwrites: localResult.storageOverwrites,
						storageMoves: localResult.storageMoves,
						storageDeletes: localResult.storageDeletes,
						assetCounts: assetCounts(localResult.actions),
						publishedVersion: localResult.publishedVersion,
					});
				} catch (error) {
					const errMsg = sanitizeMessage(error);
					targetPlans.push({
						target: 'local',
						status: 'BLOQUEADO',
						reason: errMsg,
						mergeConflicts: mergeConflictsFromError(error),
						plannedOperations: 0,
						expectedDatabaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						expectedStorageMutations: {
							uploads: 0,
							overwrites: 0,
							moves: 0,
							deletes: 0,
						},
						actions: [],
					});
					reports.push({
						stage: 'plan',
						environment: 'local',
						status: 'BLOCKED',
						reasonCode: 'LOCAL_PLAN_BLOCKED',
						reason: errMsg,
					});
				}
			} else if (target === 'preview') {
				let targetDbUrl: string | undefined;
				try {
					targetDbUrl = requirePreviewDbUrl().url;
				} catch {
					targetDbUrl = undefined;
				}

				if (!targetDbUrl) {
					reports.push({
						stage: 'plan',
						environment: 'preview',
						status: 'BLOCKED',
						reasonCode: 'PREVIEW_CREDENTIALS_UNAVAILABLE',
						reason: 'Credenciales de preview no configuradas o perímetro inválido.',
						remainingAction:
							'Configurar PREVIEW_DB_URL del proyecto Preview canónico y reejecutar el comando.',
					});
					targetPlans.push({
						target: 'preview',
						status: 'BLOQUEADO',
						reason: 'No se realizó una inspección remota (credenciales de preview no configuradas o perímetro inválido).',
						plannedOperations: 0,
						expectedDatabaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						expectedStorageMutations: {
							uploads: 0,
							overwrites: 0,
							moves: 0,
							deletes: 0,
						},
						actions: [],
					});
				} else {
					try {
						assertContentSchemaCurrent({ target: 'preview', dbUrl: targetDbUrl });
						const engineOptions = resolvedPackage
							? {
									packagePath: resolvedPackage,
									target: 'preview' as const,
									targetDbUrl,
									dryRun: true,
									assetPolicy,
									pruneAssets,
									updateScope,
									conflictResolutions,
									acknowledgeDiscardUnpublishedDraft,
									rekeyFrom,
									ownerUserId,
								}
							: {
									packageData: confirmationPackage,
									target: 'preview' as const,
									targetDbUrl,
									dryRun: true,
									assetPolicy,
									pruneAssets,
									updateScope,
									conflictResolutions,
									acknowledgeDiscardUnpublishedDraft,
									rekeyFrom,
									ownerUserId,
								};
						const result = await runImportEngine(engineOptions);
						assertEngineResult(result, undefined, 'Preview', false);
						executionPlans.set('preview', result.plan);
						reports.push({
							stage: 'plan',
							environment: 'preview',
							status: result.isZeroDrift ? 'IN_SYNC' : 'SKIPPED',
							plannedOperations: result.plannedMutations,
							completedOperations: 0,
							assetCounts: assetCounts(result.actions),
							publishedVersion: result.publishedVersion,
							packageHash: result.packageHash,
						});
						targetPlans.push({
							target: 'preview',
							planId: result.plan.planId,
							status: result.isZeroDrift ? 'SIN CAMBIOS' : 'CAMBIOS PENDIENTES',
							plannedOperations: result.plannedMutations,
							expectedDatabaseWrites: result.plan.physicalDatabaseOps,
							expectedStorageMutations: result.plan.storageOps,
							actions: result.actions,
							functionalChanges: result.functionalChanges,
							publishedVersion: result.publishedVersion,
						});
					} catch (error) {
						const errMsg = sanitizeMessage(error);
						const namespaceReason = translatePreviewNamespaceFailure(errMsg);
						const draftDivergence = isTargetDivergenceConflict(error);
						const previewReason =
							namespaceReason ??
							(draftDivergence
								? errMsg
								: 'No fue posible inspeccionar Preview de forma segura. Revise credenciales, identidad del proyecto, conectividad y estado remoto antes de volver a planificar.');
						reports.push({
							stage: 'plan',
							environment: 'preview',
							status: 'BLOCKED',
							reasonCode: namespaceReason
								? 'PREVIEW_ASSET_NAMESPACE_MISMATCH'
								: draftDivergence
									? 'TARGET_DIVERGENCE_CONFLICT'
									: 'PREVIEW_PLAN_BLOCKED',
							reason: previewReason,
							remainingAction:
								namespaceReason ??
								(draftDivergence
									? errMsg
									: `Detalle técnico sanitizado: ${errMsg}`),
						});
						targetPlans.push({
							target: 'preview',
							status: 'BLOQUEADO',
							reason: previewReason,
							mergeConflicts: mergeConflictsFromError(error),
							plannedOperations: 0,
							expectedDatabaseWrites: { inserts: 0, updates: 0, deletes: 0 },
							expectedStorageMutations: {
								uploads: 0,
								overwrites: 0,
								moves: 0,
								deletes: 0,
							},
							actions: [],
						});
					}
				}
			}
		}

		isZeroDrift = targetPlans.every((tp) => tp.status === 'SIN CAMBIOS');
		plannedOperations = targetPlans.reduce((sum, tp) => sum + tp.plannedOperations, 0);

		// Operational plan for presentation
		planData = {
			planId: localResult?.plan?.planId,
			invitation: slug,
			targets,
			updateScope,
			assetPolicy,
			isZeroDrift,
			plannedOperations,
			expectedDatabaseWrites: {
				inserts: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedDatabaseWrites.inserts,
					0,
				),
				updates: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedDatabaseWrites.updates,
					0,
				),
				deletes: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedDatabaseWrites.deletes,
					0,
				),
			},
			expectedStorageMutations: {
				uploads: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedStorageMutations.uploads,
					0,
				),
				overwrites: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedStorageMutations.overwrites,
					0,
				),
				moves: targetPlans.reduce(
					(sum, tp) => sum + (tp.expectedStorageMutations.moves ?? 0),
					0,
				),
				deletes: targetPlans.reduce(
					(sum, tp) => sum + tp.expectedStorageMutations.deletes,
					0,
				),
			},
			actions: localResult ? localResult.actions : [],
			functionalChanges: consolidateTargetFunctionalChanges(targetPlans),
			publishedVersion: localResult?.publishedVersion,
			targetPlans,
		};

		const hasBlockedTarget = targetPlans.some(
			(tp) => tp.status === 'BLOQUEADO' || tp.status === 'NO EVALUADO',
		);
		if (
			!selectionPassDone &&
			isTTY &&
			!nonInteractive &&
			!json &&
			!isZeroDrift &&
			!hasBlockedTarget &&
			(planData.functionalChanges?.length ?? 0) > 0
		) {
			selectionPassDone = true;
			const selectedPolicy = await promptFieldSelection({ plan: planData });
			if (selectedPolicy) {
				conflictResolutions = mergePathPolicies(selectedPolicy, conflictResolutions);
				continue;
			}
		}
		break;
	}

	// ── HANDLE DRY-RUN MODE ──────────────────────────────────────────────────
	if (dryRun) {
		const allConflicts = collectPlanConflicts(targetPlans);
		const suggestedResolutions =
			allConflicts.length > 0 ? suggestConflictResolutionsFile(allConflicts) : undefined;
		if (json) {
			const status = reports.some((report) => report.status === 'BLOCKED')
				? 'BLOCKED'
				: reports.length > 0 && reports.every((report) => report.status === 'IN_SYNC')
					? 'IN_SYNC'
					: 'SKIPPED';
			console.log(
				JSON.stringify(
					{
						invitation: slug,
						reports,
						plan: planData,
						status,
						suggestedConflictResolutions: suggestedResolutions,
						previewWriteScope,
					},
					null,
					2,
				),
			);
		} else {
			console.log(formatDryRunPlan(planData, presenterOptions));
			if (suggestedResolutions) {
				console.log('');
				console.log(
					'Resoluciones sugeridas (guarde en un archivo y use --conflict-resolutions):',
				);
				console.log(JSON.stringify(suggestedResolutions, null, 2));
			}
		}
		if (targetPlans.some((tp) => tp.status === 'BLOQUEADO' || tp.status === 'NO EVALUADO')) {
			process.exitCode = 1;
		}
		return;
	}

	// ── HANDLE APPLY MODE ────────────────────────────────────────────────────
	if (apply) {
		// Merge conflicts require an explicit --conflict-resolutions file before apply
		const planConflicts = collectPlanConflicts(targetPlans);
		const onlyMergeBlocks =
			planConflicts.length > 0 &&
			targetPlans
				.filter((tp) => tp.status === 'BLOQUEADO' || tp.status === 'NO EVALUADO')
				.every((tp) => (tp.mergeConflicts?.length ?? 0) > 0);
		if (onlyMergeBlocks && !conflictResolutions) {
			console.error(
				'Hay conflictos de merge. Proporcione --conflict-resolutions <archivo.json> con elecciones "package" o "target" por path.',
			);
			console.log(JSON.stringify(suggestConflictResolutionsFile(planConflicts), null, 2));
			process.exitCode = 1;
			return;
		}

		// Mandatory Preflight Block Check BEFORE any mutation or confirmation prompt
		const blockedTarget = targetPlans.find(
			(tp) => tp.status === 'BLOQUEADO' || tp.status === 'NO EVALUADO',
		);
		const blockedResults = buildPreflightBlockedResults(targets, targetPlans);
		if (blockedResults) {
			const blockingReason =
				blockedTarget?.reason ??
				blockedResults.find((result) => result.reason)?.reason ??
				'El preflight obligatorio no concluyó correctamente.';
			const shortHash = confirmationPackage.packageHash
				? confirmationPackage.packageHash.slice(0, 8)
				: undefined;
			if (json) {
				console.log(
					JSON.stringify(
						{
							invitation: slug,
							status: 'BLOQUEADO',
							reasonCode: 'PREFLIGHT_BLOCKED',
							reason: blockingReason,
							packageHashShort: shortHash,
							targetPlans,
							targetResults: blockedResults,
							reports,
						},
						null,
						2,
					),
				);
			} else {
				console.error(
					formatApplyResult({
						invitation: slug,
						status: 'BLOQUEADO',
						environment: targets.join(', '),
						completedOperations: 0,
						databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
						reason: blockingReason,
						targetResults: blockedResults,
					}),
				);
			}
			process.exitCode = 1;
			return;
		}

		// Content already in sync: skip apply only when Preview is not selected.
		// Preview still needs runPreviewApply so the shared pending approval artifact exists
		// (promote requires it even when content mutations are zero).
		if (isZeroDrift && !targets.includes('preview')) {
			for (const tp of targetPlans) {
				targetResults.push({
					target: tp.target,
					planId: tp.planId,
					status: 'SIN CAMBIOS',
					completedOperations: 0,
					databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
					storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
					publishedVersion: tp.publishedVersion,
					functionalChanges: tp.functionalChanges,
				});
			}
			if (json) {
				console.log(
					JSON.stringify(
						{
							invitation: slug,
							reports,
							plan: planData,
							targetResults,
							status: 'SIN CAMBIOS',
							reason: 'La invitación ya está sincronizada. No hay cambios por aplicar.',
						},
						null,
						2,
					),
				);
			} else {
				console.log(
					formatApplyResult({
						invitation: slug,
						status: 'SIN CAMBIOS',
						environment: targets.join(', '),
						completedOperations: 0,
						databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
						reason: 'La invitación ya está sincronizada. No hay cambios por aplicar.',
						targetResults,
					}),
				);
			}
			return;
		}

		const destInfo = {
			hasDestructive: targetPlans.some(
				(tp) =>
					tp.expectedDatabaseWrites.deletes > 0 ||
					tp.expectedStorageMutations.deletes > 0 ||
					tp.expectedStorageMutations.overwrites > 0,
			),
			databaseDeletes: targetPlans.reduce(
				(s, tp) => s + tp.expectedDatabaseWrites.deletes,
				0,
			),
			storageDeletes: targetPlans.reduce(
				(s, tp) => s + tp.expectedStorageMutations.deletes,
				0,
			),
			storageOverwrites: targetPlans.reduce(
				(s, tp) => s + tp.expectedStorageMutations.overwrites,
				0,
			),
		};

		// ── PLAN REVIEW (authorization happens once per target write below) ──────
		console.log(formatApplyConfirmation(planData, presenterOptions));
		if (nonInteractive && destInfo.hasDestructive && !args.includes('--confirm-destructive')) {
			throw new Error(
				`El plan contiene operaciones destructivas (${destInfo.databaseDeletes} eliminaciones DB, ${destInfo.storageDeletes} eliminaciones Storage, ${destInfo.storageOverwrites} sobrescrituras Storage). La ejecución no interactiva requiere --confirm-destructive.`,
			);
		}

		const emitCancellation = (): void => {
			targetResults.push(...buildCancellationResults(targets, targetPlans));
			const cancelResult = {
				invitation: slug,
				reports,
				targetResults,
				status: 'CANCELLED' as const,
				reason: 'OPERATOR_CANCELLED',
			};
			if (json) console.log(JSON.stringify(cancelResult, null, 2));
			else
				console.log(
					formatApplyResult({
						planId: localResult?.plan?.planId,
						invitation: slug,
						status: 'CANCELLED',
						environment: targets.join(', '),
						completedOperations: 0,
						databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
						reason: 'Cancelado por el operador.',
						functionalChanges: planData.functionalChanges,
						targetResults,
					}),
				);
		};

		// Execute retained target plans in deterministic order through the shared lifecycle core.
		// Exactly one environment-appropriate authorization immediately before each write.
		const executionSummary = await executeTargetPlans({
			targets,
			targetPlans,
			sanitizeError: (error) => sanitizeMessage(error),
			executeTarget: async (target) => {
				if (target === 'local') {
					return executeLocalTargetPlan({
						slug,
						isTTY,
						nonInteractive,
						executionPlans,
						rekeyFrom,
						sourceDir,
						ownerUserId,
						updateScope,
						assetPolicy,
						pruneAssets,
						conflictResolutions,
						acknowledgeDiscardUnpublishedDraft,
						reports,
					});
				}

				if (target === 'preview') {
					const previewRes = await executePreviewTargetPlan({
						slug,
						isTTY,
						nonInteractive,
						confirmationPackage,
						executionPlans,
						assetPolicy,
						pruneAssets,
						updateScope,
						conflictResolutions,
						acknowledgeDiscardUnpublishedDraft,
						rekeyFrom,
						ownerUserId,
						reports,
					});
					if (previewRes.confirmationPackage) {
						confirmationPackage = previewRes.confirmationPackage;
					}
					return {
						executionPlanId: previewRes.executionPlanId,
						receiptPlanId: previewRes.receiptPlanId,
						result: previewRes.result,
					};
				}

				throw new Error(
					'PRODUCTION_PROMOTION_REQUIRED: Use pnpm prod:apply -- --slug <slug> --apply for owner-only Production promote.',
				);
			},
		});
		if (
			executionSummary.targetResults.some((result) =>
				(result.reason ?? '').includes('OPERATOR_CANCELLED'),
			)
		) {
			emitCancellation();
			return;
		}
		targetResults.push(...executionSummary.targetResults);
		const executionFailed = executionSummary.executionFailed;

		if (executionFailed || deriveLifecycleExitCode(targetResults) !== 0) process.exitCode = 1;

		// PRESENTATION FOR APPLY RESULT (HUMAN AND JSON)
		if (json) {
			console.log(
				JSON.stringify({ invitation: slug, reports, targetResults, targetPlans }, null, 2),
			);
		} else {
			console.log(
				formatApplyResult({
					invitation: slug,
					status: deriveLifecycleFinalStatus(targetResults),
					environment: targets.join(', '),
					updateScope,
					assetPolicy,
					completedOperations: targetResults.reduce(
						(sum, tr) => sum + tr.completedOperations,
						0,
					),
					databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
					storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
					targetResults,
				}),
			);
			const previewReport = reports.find(
				(report) =>
					report.environment === 'preview' && typeof report.packageHash === 'string',
			);
			const guidance = previewReport?.packageHash
				? formatPreviewApplyApprovalGuidance({
						slug,
						packageHash: previewReport.packageHash,
						approvalState: previewReport.approvalState,
					})
				: null;
			if (guidance) {
				console.log('');
				console.log(guidance);
			}
		}
	}
}

if (
	typeof process.argv[1] === 'string' &&
	/invitation-release-cli\.(ts|js|mjs|cjs)$/.test(process.argv[1])
) {
	main().catch((error: unknown) => {
		if (isPromptExit(error)) {
			process.exitCode = 130;
			return;
		}
		const message = sanitizeMessage(error);
		const reasonCode =
			error instanceof PreviewProvenanceRecoveryError
				? error.code
				: 'PREFLIGHT_OR_EXECUTION_FAILED';
		const argv = process.argv.slice(2);
		const slug = value(argv, '--slug') ?? 'no especificada';
		if (argv.includes('--apply')) {
			let failedTargets: InvitationUpdateTarget[] = [];
			try {
				failedTargets = parseTargets(value(argv, '--targets'));
			} catch {
				// The invalid target selection itself is the preflight failure.
			}
			const targetResults: TargetApplyResultData[] = failedTargets.map((target) => ({
				target,
				status: 'BLOQUEADO',
				reason: message,
				completedOperations: 0,
				databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
				storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
			}));
			if (argv.includes('--json')) {
				console.log(
					JSON.stringify(
						{
							invitation: slug,
							status: 'BLOQUEADO',
							reasonCode,
							reason: message,
							targetResults,
						},
						null,
						2,
					),
				);
			} else {
				console.error(
					formatApplyResult({
						invitation: slug,
						status: 'BLOQUEADO',
						environment: failedTargets.join(', ') || 'no especificado',
						completedOperations: 0,
						databaseWrites: { inserts: 0, updates: 0, deletes: 0 },
						storageMutations: { uploads: 0, overwrites: 0, moves: 0, deletes: 0 },
						reason: message,
						targetResults,
					}),
				);
			}
		} else {
			console.error(formatInvitationGuidance(message, slug) ?? message);
		}
		process.exitCode = 1;
	});
}

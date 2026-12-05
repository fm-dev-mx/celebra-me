import type { ProductionApplyTimings, ProductionApplyTiming } from './production-apply-timings.ts';
import {
	assertReleaseReadinessFailFast,
	type ReleaseReadiness,
} from './production-release-readiness.ts';
import type { OrchestrateMigrateResult } from './migrate-orchestrator.ts';
import type { MigrationPlan } from './migration-plan.ts';
import type { OwnerProductionApplyInput } from './owner-production-apply.ts';
import type {
	ensureCriticalProductionBackup,
	CriticalProductionBackupPreparation,
} from './critical-production-backup.ts';
import type {
	applyPreparedProductionPatch,
	prepareProductionPatchFile,
	PreparedProductionPatch,
} from './run-prod-patch.ts';
import type { ProductionPatchPreviewAssessment } from './production-patch-preview.ts';
import type { InvitationPackageData } from '../provision/invitation-package.ts';
import type {
	PromotionApplyReport,
	PromotionPreflightReport,
} from '../provision/invitation-promote.ts';
import type { UpdateScope } from '../provision/semantic-delta.ts';
import type { ProductionApplyItemOutcome, ProductionApplyPlan } from './production-apply-plan.ts';

export interface ProductionApplyAssemblerDeps {
	/** Run-local instrumentation, excluded from plan fingerprints and owner permissions. */
	timings?: ProductionApplyTimings;
	preflightSchema?: () => MigrationPlan;
	listSlugs?: () => string[];
	/** Expired slugs (event date + 1 year) reported apart from --all-ready / inspection plans. */
	listExpiredSlugs?: () => string[];
	/** Definitions still in authoring (lifecycle in_progress); Local only. */
	listAuthoringSlugs?: () => string[];
	/** Block reason when a definition's lifecycle keeps it off a hosted target. */
	lifecycleReleaseBlock?: (slug: string, target: 'preview' | 'production') => string | null;
	resolvePackage?: (slug: string) => Promise<InvitationPackageData>;
	resolveInvitationUpdateScope?: (slug: string) => UpdateScope | undefined;
	getProductionDbUrl?: () => { url: string };
	inspectPatchPreview?: (prepared: PreparedProductionPatch) => ProductionPatchPreviewAssessment;
	runInvitationPreflight?: (
		packageData: InvitationPackageData,
		updateScope?: UpdateScope,
		acknowledgeDiscardUnpublishedDraft?: boolean,
	) => Promise<PromotionPreflightReport>;
	preparePatch?: typeof prepareProductionPatchFile;
}

export interface ProductionApplyExecuteDeps extends ProductionApplyAssemblerDeps {
	requireOwnerApply?: (input: OwnerProductionApplyInput) => Promise<void>;
	applySchema?: (input: {
		authorizedPlanBindingHex: string;
	}) => Promise<
		Omit<OrchestrateMigrateResult, 'state'> & Partial<Pick<OrchestrateMigrateResult, 'state'>>
	>;
	applyInvitation?: (input: {
		packageData: InvitationPackageData;
		authorizedPlanBindingHex: string;
		updateScope?: UpdateScope;
		reviewedPreflight?: PromotionPreflightReport;
		acknowledgeDiscardUnpublishedDraft?: boolean;
	}) => Promise<PromotionApplyReport>;
	revalidateInvitationPlan?: (reviewed: ProductionApplyPlan) => Promise<void>;
	verifyInvitationMedia?: (slug: string) => Promise<void>;
	verifyInvitationMediaBefore?: (slug: string) => Promise<void>;
	applyPatch?: typeof applyPreparedProductionPatch;
	ensurePatchBackup?: (input: {
		prodDbUrl: string;
		purpose: 'standalone';
		planId: string;
		retryCommand: string;
		operationLabel: string;
	}) => Pick<CriticalProductionBackupPreparation, 'manifestPath'>;
	revalidatePatchBackup?: (input: {
		prodDbUrl: string;
		manifestPath: string;
		retryCommand: string;
	}) => unknown;
	ensureSharedBackup?: typeof ensureCriticalProductionBackup;
	preparedCriticalBackupManifestPath?: string;
	/** Release evidence gate; runs before any backup or owner prompt. */
	assertReleaseReadiness?: (options: { remote: boolean }) => ReleaseReadiness;
	/** Worker-first gate for invitation content and owner patches; runs before any backup or owner prompt. */
	assertWorkerServesRelease?: (input: { releaseSha: string }) => Promise<unknown>;
	/** Internal: release evidence already verified for this apply; never a CLI flag. */
	verifiedReleaseSha?: string;
}

export function defaultAssertReleaseReadiness(options: { remote: boolean }): ReleaseReadiness {
	return assertReleaseReadinessFailFast(options);
}

export interface ProductionApplyOutcomeRow {
	id: string;
	outcome: ProductionApplyItemOutcome;
	detail?: string;
}

export interface ProductionApplyExecution {
	timings?: ProductionApplyTiming[];
	plan: ProductionApplyPlan;
	wrote: boolean;
	outcomes: ProductionApplyOutcomeRow[];
}

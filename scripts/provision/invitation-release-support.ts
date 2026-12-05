/** Shared helpers and stage-report types for the managed invitation release CLI. */
import { redactCredentials } from '../db/db-target-config.ts';
import { FinalTargetVerificationError, InvalidEngineResultError } from './release-errors.ts';
import { translatePreconditionFailure } from './invitation-operator-guidance.ts';
import type { InvitationUpdateTarget } from './invitation-update-options.ts';
import type { TargetPlanData } from './invitation-update-presenter.ts';
import { MergeConflictError, listDriftConflicts } from './semantic-delta.ts';

export function mergeConflictsFromError(error: unknown): TargetPlanData['mergeConflicts'] {
	let current: unknown = error;
	while (current) {
		if (current instanceof MergeConflictError) {
			return listDriftConflicts(current.deltas).map((delta) => ({
				path: delta.path,
				previousCanonicalValue: delta.previousCanonicalValue,
				packageValue: delta.currentCanonicalValue,
				targetValue: delta.currentTargetValue,
			}));
		}
		if (current instanceof Error && 'cause' in current && current.cause) {
			current = current.cause;
			continue;
		}
		break;
	}
	return undefined;
}

export function collectPlanConflicts(
	targetPlans: TargetPlanData[],
): NonNullable<TargetPlanData['mergeConflicts']> {
	const byPath = new Map<string, NonNullable<TargetPlanData['mergeConflicts']>[number]>();
	for (const plan of targetPlans) {
		for (const conflict of plan.mergeConflicts ?? []) {
			byPath.set(conflict.path, conflict);
		}
	}
	return Array.from(byPath.values());
}

type StageStatus =
	| 'UPDATED'
	| 'IN_SYNC'
	| 'SKIPPED'
	| 'BLOCKED'
	| 'FAILED'
	| 'NOT_RUN'
	| 'UNVERIFIED'
	| 'CANCELLED';

export interface StageReport {
	stage: string;
	environment: InvitationUpdateTarget;
	status: StageStatus;
	reason?: string;
	reasonCode?: string;
	remainingAction?: string;
	plannedOperations?: number;
	completedOperations?: number;
	databaseInserts?: number;
	databaseUpdates?: number;
	databaseDeletes?: number;
	storageUploads?: number;
	storageOverwrites?: number;
	storageMoves?: number;
	storageDeletes?: number;
	assetCounts?: { created: number; replaced: number; reused: number };
	publishedVersion?: number;
	packageHash?: string;
	approvalState?: string;
}

export function assetCounts(actions: Array<{ resource: string; action: string }>): {
	created: number;
	replaced: number;
	reused: number;
} {
	const assets = actions.filter((action) => action.resource === 'invitation_assets');
	return {
		created: assets.filter((action) => action.action === 'create').length,
		replaced: assets.filter((action) => action.action === 'replace').length,
		reused: assets.filter((action) => action.action === 'reuse').length,
	};
}

export function sanitizeMessage(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	const translated =
		translatePreconditionFailure(error) ??
		(error instanceof InvalidEngineResultError
			? 'El motor no devolvió el plan y recibo confirmados. No se puede acreditar la ejecución; revise el resultado antes de reintentar.'
			: error instanceof FinalTargetVerificationError
				? 'La verificación final del destino no coincidió con el plan. Revise el estado antes de reintentar.'
				: message);
	return redactCredentials(translated)
		.replace(/\b[a-f0-9]{64}\b/gi, (hash) => `${hash.slice(0, 8)}…`)
		.replace(/[A-Za-z]:\\[^\s"']+/g, '[ruta interna]');
}

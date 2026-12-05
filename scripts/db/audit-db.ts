/**
 * audit-db.ts — Read-only Database Audit & Drift Detection
 *
 * Compares a target database against the local repository state.
 * Reports:
 *   - Sanitized target connection identity (redacting credentials)
 *   - Local vs remote migration histories (pending/missing/reordered)
 *   - Canonical disposable reference validity before any target comparison
 *   - Deterministic schema fingerprint SHA-256
 *   - Hard mismatches (errors) and warnings
 *
 * Supported targets:
 *   - production       (PROD_DB_URL or PROD_SECRET_FILES)
 *   - preview          (PREVIEW_DB_URL or PREVIEW_SECRET_FILES)
 *   - persistent-local (port 54322)
 *   - disposable-test  (port 54332)
 *
 * Usage:
 *   tsx scripts/db/audit-db.ts --target <production|preview|persistent-local|disposable-test> [--db-url <url>]
 *
 * Implementation is split by responsibility; this module keeps the CLI orchestration and
 * re-exports the public surface:
 *   - audit-schema-queries: public-schema introspection and fingerprint
 *   - audit-migration-sql: local migration files and dropped-object extraction
 *   - audit-migration-history: local vs remote history parity
 *   - audit-verdict: shared verdict shape and parser
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT } from './db-workflow-lib.ts';
import { fetchRemoteMigrationVersions } from '../status-core/migration-history-reader.ts';
import { ensureDisposableDbAvailable } from './disposable-availability.ts';
import { assertCurrentDisposableMigrationProof } from './disposable-migration-proof.ts';
import {
	REFERENCE_INVALID_LIFECYCLE,
	type DisposableReferenceVerdict,
} from './disposable-reference.ts';
import {
	runCanonicalObjectAudit,
	type SchemaComparisonResult,
	type SchemaMetadata,
} from './audit-object-compare.ts';
import { classifySchemaLifecycle } from './schema-lifecycle-state.ts';
import { formatStructuralFinding, type StructuralFinding } from './schema-object-contract.ts';
import {
	DISPOSABLE_DB_URL,
	redactDbUrl,
	resolveDbUrl,
	classifyDbTarget,
} from './db-target-config.ts';
import {
	fetchLocalSchemaMetadata,
	fetchSchemaMetadata,
	schemaFingerprint,
} from './audit-schema-queries.ts';
import { listLocalMigrations, loadPendingDroppedObjects } from './audit-migration-sql.ts';
import { runMigrationsAudit } from './audit-migration-history.ts';
import { buildSchemaAuditVerdict } from './audit-verdict.ts';

export type { SchemaMetadata } from './audit-object-compare.ts';
export {
	compareTargetToCanonicalReference,
	runCanonicalObjectAudit,
} from './audit-object-compare.ts';
export {
	extractDroppedColumnsFromSql,
	extractDroppedPoliciesFromSql,
	extractDroppedRelationsFromSql,
	loadPendingDroppedObjects,
	type PendingDroppedObjects,
} from './audit-migration-sql.ts';
export {
	evaluateMigrationHistoryParity,
	type MigrationParityResult,
} from './audit-migration-history.ts';
export {
	buildSchemaAuditVerdict,
	parseSchemaAuditVerdictFromOutput,
	type SchemaAuditVerdict,
} from './audit-verdict.ts';

function reportStructuralFindings(findings: readonly StructuralFinding[], blocking: boolean): void {
	if (findings.length === 0) {
		console.log(
			'✅ Named public indexes, constraints, and routines match the disposable contract.',
		);
		return;
	}
	for (const finding of findings) {
		const line = formatStructuralFinding(finding);
		if (blocking) {
			console.error(`❌ ERROR: ${line}`);
		} else {
			console.log(
				`   WARN: ${line} (reported while history is BEHIND; does not block migrate)`,
			);
		}
	}
}

function logReferenceFailure(reference: DisposableReferenceVerdict): void {
	console.error(`❌ ${REFERENCE_INVALID_LIFECYCLE}: ${reference.reason}`);
	console.error(`   Cause: ${reference.cause}`);
	if (reference.missingTables.length > 0) {
		console.error(`   Missing required tables: ${reference.missingTables.join(', ')}`);
	}
	console.error(`   Remediation: ${reference.remediation}`);
}

function logComparison(comparison: SchemaComparisonResult, historyLifecycle: string): void {
	for (const info of comparison.infos) {
		console.log(`   INFO: ${info}`);
	}
	for (const error of comparison.errors) {
		console.error(`❌ ERROR: ${error}`);
	}
	console.log(`Structural findings: ${comparison.structuralFindings.length}`);
	reportStructuralFindings(
		comparison.structuralFindings,
		historyLifecycle === 'CURRENT' || historyLifecycle === 'SCHEMA_DRIFT',
	);
}

function logAuditVerdictBanner(target: string, errorCount: number): void {
	console.log(`\n============================================================`);
	console.log(`Audit Verdict for ${target.toUpperCase()}:`);
	console.log(`Errors:   ${errorCount}`);
	console.log(`============================================================\n`);
}

function loadDisposableReferenceEvidence(expectedVersions: readonly string[]): {
	reachable: boolean;
	classificationTarget: string;
	liveVersions: string[] | null;
	liveTableNames: string[] | null;
	referenceSchema: SchemaMetadata | null;
	proofOk: boolean;
	proofAppliedVersions: string[] | null;
	introspectionError?: string;
} {
	const classification = classifyDbTarget(DISPOSABLE_DB_URL);
	const { reachable, error: startError } = ensureDisposableDbAvailable();

	const proof = assertCurrentDisposableMigrationProof();
	const base = {
		classificationTarget: classification.target,
		proofOk: proof.ok,
		proofAppliedVersions: proof.proof?.appliedVersions ?? null,
	};
	const unavailable = {
		liveVersions: null,
		liveTableNames: null,
		referenceSchema: null,
	};

	if (!reachable) {
		return { ...base, ...unavailable, reachable: false, introspectionError: startError };
	}

	try {
		const history = fetchRemoteMigrationVersions(DISPOSABLE_DB_URL);
		const local = fetchLocalSchemaMetadata();
		console.log(`Local Schema Fingerprint:  ${schemaFingerprint(local)}`);
		console.log(
			`Disposable reference migrations: ${history.remoteVersions.length}/${expectedVersions.length}`,
		);
		return {
			...base,
			reachable: true,
			liveVersions: history.remoteVersions,
			liveTableNames: local.tables.map((table) => table.tableName),
			referenceSchema: local,
		};
	} catch (err) {
		return {
			...base,
			...unavailable,
			reachable: true,
			introspectionError: err instanceof Error ? err.message : String(err),
		};
	}
}

interface SchemaAuditRun {
	errors: number;
	lifecycleOverride?: string;
}

function runSchemaAudit(
	target: string,
	dbUrl: string,
	initialErrors: number,
	historyLifecycle: string,
	expectedVersions: readonly string[],
	pendingVersions?: readonly string[],
): SchemaAuditRun {
	if (!existsSync(resolve(PROJECT_ROOT, 'supabase', 'test', 'seed-test-data.sql'))) {
		console.error('ERROR: Seed data file missing. Pipeline validation cannot run.');
		process.exit(1);
	}

	const prod = fetchSchemaMetadata(dbUrl);
	console.log(`Target Schema Fingerprint: ${schemaFingerprint(prod)}`);

	const evidence = loadDisposableReferenceEvidence(expectedVersions);
	const pendingDrops =
		historyLifecycle === 'BEHIND' && pendingVersions && pendingVersions.length > 0
			? loadPendingDroppedObjects(pendingVersions)
			: undefined;

	const audit = runCanonicalObjectAudit({
		target,
		historyLifecycle,
		extraRemoteCount: initialErrors,
		reference: {
			reachable: evidence.reachable,
			classificationTarget: evidence.classificationTarget,
			expectedVersions,
			liveVersions: evidence.liveVersions,
			liveTableNames: evidence.liveTableNames,
			proofOk: evidence.proofOk,
			proofAppliedVersions: evidence.proofAppliedVersions,
			introspectionError: evidence.introspectionError,
		},
		targetSchema: prod,
		referenceSchema: evidence.referenceSchema,
		allowedDroppedPolicies: pendingDrops?.policies,
		allowedDroppedRelations: pendingDrops?.relations,
		allowedDroppedColumns: pendingDrops?.columns,
	});

	if (!audit.reference.ok || !audit.comparison) {
		logReferenceFailure(audit.reference);
		logAuditVerdictBanner(target, audit.errorCount);
		return { errors: audit.errorCount, lifecycleOverride: REFERENCE_INVALID_LIFECYCLE };
	}

	console.log('Comparing schema against validated canonical disposable reference...');
	logComparison(audit.comparison, historyLifecycle);
	logAuditVerdictBanner(target, audit.errorCount);

	return { errors: audit.errorCount };
}

function main(): void {
	const targetIdx = process.argv.indexOf('--target');
	const target = targetIdx !== -1 ? process.argv[targetIdx + 1] : undefined;
	const dbUrlIdx = process.argv.indexOf('--db-url');
	let dbUrl = dbUrlIdx !== -1 ? process.argv[dbUrlIdx + 1] : undefined;

	if (!target) {
		console.error(
			'Usage: tsx scripts/db/audit-db.ts --target <production|preview|persistent-local|disposable-test> [--db-url <url>]',
		);
		process.exit(1);
	}

	// Resolve connection URL
	dbUrl = resolveDbUrl(target, dbUrl);
	if (!dbUrl) {
		console.error(`ERROR: Database URL could not be resolved for target "${target}".`);
		process.exit(1);
	}

	// Validate target classification
	const classification = classifyDbTarget(dbUrl);
	if (classification.target !== target) {
		console.warn(
			`Target classification warning: expected "${target}", classified as "${classification.target}" (${classification.reason})`,
		);
	}

	const sanitizedUrl = redactDbUrl(dbUrl);
	console.log(`============================================================`);
	console.log(`Database Audit Target: ${target.toUpperCase()}`);
	console.log(`Connection URL:        ${sanitizedUrl}`);
	console.log(`============================================================\n`);

	// --- 1. MIGRATIONS AUDIT ---
	console.log('--- 1. Migrations Audit ---');
	const migrationAudit = runMigrationsAudit(target, dbUrl);
	const historyLifecycle = classifySchemaLifecycle({
		pendingMigrations: migrationAudit.pendingLocal,
		extraMigrations: migrationAudit.extraRemote,
		mismatchedMigrations:
			migrationAudit.isReordered || migrationAudit.hasDivergentHistory
				? migrationAudit.extraRemote.length > 0
					? migrationAudit.extraRemote
					: ['divergent-history']
				: [],
		auditErrors: migrationAudit.parityErrors.filter(
			(e) => !e.startsWith('Pending local migrations'),
		),
		verified: true,
	});

	// --- 2. SCHEMA DRIFT COMPARISON & FINGERPRINT ---
	console.log('\n--- 2. Schema Comparison & Fingerprint ---');
	const { versions: expectedVersions } = listLocalMigrations();
	const schemaAudit = runSchemaAudit(
		target,
		dbUrl,
		migrationAudit.extraRemoteCount,
		historyLifecycle,
		expectedVersions,
		migrationAudit.pendingLocal,
	);

	const finalLifecycle = schemaAudit.lifecycleOverride ?? historyLifecycle;
	console.log(`Final schema lifecycle state: ${finalLifecycle}`);
	console.log(
		'Evidence class: object_audit_readiness (history parity + named public object contract). Not equivalent to pnpm dbs migration_history_parity.',
	);

	const verdict = buildSchemaAuditVerdict(finalLifecycle, schemaAudit.errors);
	if (!verdict.passedStandalone) {
		if (verdict.lifecycle === REFERENCE_INVALID_LIFECYCLE) {
			console.error(
				`❌ AUDIT FAILED: Canonical disposable reference is invalid (${REFERENCE_INVALID_LIFECYCLE}). Production differences were not classified as schema drift.`,
			);
		} else if (verdict.lifecycle === 'BEHIND') {
			console.error(`❌ AUDIT FAILED: Target schema is BEHIND expected migrations.`);
		} else {
			console.error(
				`❌ AUDIT FAILED: Unexplained schema drift or history divergence detected (${verdict.lifecycle}).`,
			);
		}
		process.exit(1);
	}
	console.log(`✅ AUDIT PASSED: Schema state is verified and clean (${verdict.lifecycle}).`);
	process.exit(0);
}

if (process.argv[1]?.endsWith('audit-db.ts')) {
	try {
		main();
	} catch (err: unknown) {
		console.error('Fatal audit error:', err instanceof Error ? err.message : String(err));
		process.exit(1);
	}
}

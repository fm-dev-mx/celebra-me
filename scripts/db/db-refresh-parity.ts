import { resolve } from 'node:path';
import { runCommand } from './db-command-runner.ts';
import { runPsql } from './db-psql.ts';
import { PROJECT_ROOT, ensureDir, fail, sqlLiteral, timestamp } from './db-workflow-core.ts';

export function createProdBackup(
	prodUrl: string,
	backupPath?: string,
	schemaOnly?: boolean,
): string {
	const defaultDir = resolve(PROJECT_ROOT, '.backups', 'prod');
	ensureDir(defaultDir);
	const outputFile = backupPath || resolve(defaultDir, `prod-backup-${timestamp()}.sql`);
	const dumpArgs = ['--schema', 'public', '-f', outputFile];
	if (schemaOnly) {
		dumpArgs.push('--schema-only');
	} else {
		dumpArgs.push('--data-only');
	}
	dumpArgs.push('--dbname', prodUrl);

	const res = runCommand('pg_dump', dumpArgs, { redact: [prodUrl] });
	if (res.status !== 0) {
		fail('Production pre-migration backup failed.');
	}
	return outputFile;
}

export function getMissingTables(
	expectedTables: readonly string[],
	existingTables: string[],
): string[] {
	const existingSet = new Set(existingTables);
	return expectedTables.filter((t) => !existingSet.has(t));
}

export function ensureTablesExist(
	expectedTables: readonly string[],
	schema: string,
	dbUrl: string,
	label = 'target',
): void {
	const tableListSql = expectedTables.map((t) => sqlLiteral(t)).join(', ');
	const res = runPsql(
		`select table_name from information_schema.tables where table_schema = '${schema}' and table_name = any(array[${tableListSql}]);`,
		dbUrl,
	);
	const existing = res.stdout.trim().split(/\r?\n/).filter(Boolean);
	const missing = getMissingTables(expectedTables, existing);
	if (missing.length > 0) {
		fail(
			`Refresh parity table(s) ${missing.map((t) => `"${t}"`).join(', ')} not found in schema "${schema}" for ${label}.`,
		);
	}
}

export function transformDumpForStaging(dumpContent: string, stagingSchemaName: string): string {
	if (!dumpContent) return '';
	const lines = dumpContent.split('\n');
	let insideCopy = false;
	const result: string[] = [];

	for (const line of lines) {
		if (insideCopy) {
			result.push(line);
			if (line.trim() === '\\.') {
				insideCopy = false;
			}
			continue;
		}

		if (line.startsWith('COPY ')) {
			insideCopy = true;
			const transformed = line
				.replace(/^COPY public\./, `COPY ${stagingSchemaName}.`)
				.replace(/^COPY "public"\./, `COPY "${stagingSchemaName}".`);
			result.push(transformed);
			continue;
		}

		if (line.startsWith('SET search_path =')) {
			const transformed = line
				.replace(/search_path = "public"/, `search_path = ${stagingSchemaName}`)
				.replace(/search_path = public/, `search_path = ${stagingSchemaName}`);
			result.push(transformed);
			continue;
		}

		result.push(line);
	}

	return result.join('\n');
}

export interface ParityValidationOptions {
	sourceCounts: Record<string, number>;
	targetCounts: Record<string, number>;
	maxDeltas?: Record<string, number>;
}

export interface ParityFailure {
	table: string;
	sourceCount: number;
	targetCount: number;
	reason: 'count_mismatch';
}

export function validateRefreshParity(opts: ParityValidationOptions): {
	ok: boolean;
	failures: ParityFailure[];
} {
	const failures: ParityFailure[] = [];
	const maxDeltas = opts.maxDeltas ?? {};

	for (const [table, sourceCount] of Object.entries(opts.sourceCounts)) {
		const targetCount = opts.targetCounts[table] ?? 0;
		const maxDelta = maxDeltas[table] ?? 0;
		const delta = targetCount - sourceCount;

		if (delta < 0 || delta > maxDelta) {
			failures.push({
				table,
				sourceCount,
				targetCount,
				reason: 'count_mismatch',
			});
		}
	}

	return {
		ok: failures.length === 0,
		failures,
	};
}

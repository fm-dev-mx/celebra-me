/** Shared psql helpers for the disposable-test concurrency scripts. */
import { DISPOSABLE_DB_URL } from './db-target-config.ts';
import { runPsql as psql } from './db-workflow-lib.ts';

export const PSQL_OPTIONS = { asCommand: true, throwOnError: false } as const;

/** Runs SQL on disposable-test and returns trimmed stdout; throws on a non-zero exit. */
export function runPsql(sql: string): string {
	const result = psql(sql, DISPOSABLE_DB_URL, PSQL_OPTIONS);
	if (result.status !== 0) throw new Error(result.stderr || result.stdout);
	return result.stdout.trim();
}

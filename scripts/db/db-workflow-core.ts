import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const PROJECT_ROOT = process.cwd();
export const BASELINE_CUTOFF_VERSION = '20260715210600';
export const PSQL_REQUIRED_MESSAGE =
	'psql is required for local DB workflow scripts. Install PostgreSQL client tools and make sure `psql` is available on PATH. Verify with `psql --version`.';

export const REFRESH_PARITY_TABLES = [
	'invitations',
	'events',
	'published_invitation_content',
	'guest_invitations',
	'invitation_content_drafts',
	'app_user_roles',
	'event_memberships',
] as const;

export function quoteIdentifier(identifier: string): string {
	return `"${identifier.replaceAll('"', '""')}"`;
}

export function sqlLiteral(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

export function fail(message: string): never {
	console.error(`ERROR: ${message}`);
	process.exit(1);
}

export function ensureDir(path: string): void {
	mkdirSync(path, { recursive: true });
}

export function writeTextFile(filePath: string, content: string): void {
	ensureDir(dirname(filePath));
	writeFileSync(filePath, content, 'utf8');
}

export function parseTsv(output: string): string[][] {
	return output
		.trim()
		.split(/\r?\n/)
		.filter(Boolean)
		.map((line) => line.split(/[|\t]/));
}

export function timestamp(): string {
	return new Date().toISOString().replace(/[:.]/g, '-');
}

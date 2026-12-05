import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	PROD_SECRET_FILES,
	PREVIEW_SECRET_FILES,
	LOCAL_DB_URL,
	redactDbUrl,
	parseDbUrl,
	getSecretFromEnvOrFiles,
	extractSupabaseProjectRef,
	validateEnvironmentUrlsPreflight,
} from './db-target-config.ts';
import { SUPABASE_PROJECT_REFS } from '../../src/lib/intake/mutations/environment-identity.ts';
import { LOCAL_HOSTS, LOCAL_SUPABASE_URL, parseEnvContent } from '../shared/celebra-runtime-env.ts';
import { runCommand } from './db-command-runner.ts';
import { PROJECT_ROOT, PSQL_REQUIRED_MESSAGE, fail } from './db-workflow-core.ts';

export function loadAppEnv(): Record<string, string> {
	const merged: Record<string, string> = {};
	for (const fileName of ['.env.local', '.env']) {
		const path = resolve(PROJECT_ROOT, fileName);
		if (!existsSync(path)) continue;
		const parsed = parseEnvContent(readFileSync(path, 'utf8'));
		for (const [key, value] of Object.entries(parsed)) {
			if (merged[key] === undefined) merged[key] = value;
		}
	}
	for (const [key, value] of Object.entries(process.env)) {
		if (value !== undefined) merged[key] = value;
	}
	return merged;
}

function resolveDbUrlSecret(
	name: 'PROD_DB_URL' | 'PREVIEW_DB_URL',
	files: readonly string[],
): { url: string; source: string } {
	const url = getSecretFromEnvOrFiles(name, files);
	if (url) {
		const source = process.env[name]?.trim() ? `environment variable ${name}` : 'secret file';
		return { url, source };
	}

	fail(
		`${name} is required. Set it in the shell or one of these gitignored files: ${files.join(', ')}.`,
	);
}

export function getProdDbUrl(): { url: string; source: string } {
	return resolveDbUrlSecret('PROD_DB_URL', PROD_SECRET_FILES);
}

export function getPreviewDbUrl(): { url: string; source: string } {
	return resolveDbUrlSecret('PREVIEW_DB_URL', PREVIEW_SECRET_FILES);
}

/**
 * Fail closed unless the URL is the canonical hosted Preview project.
 * Prefer this over classifyDbTarget alone — PREVIEW_DB_URL self-matching can
 * misclassify a Production URL stored under that env name.
 */
export function assertPreviewDbUrl(rawUrl: string): URL {
	try {
		validateEnvironmentUrlsPreflight({ target: 'preview', targetDbUrl: rawUrl });
	} catch (error: unknown) {
		fail(
			`Refusing PREVIEW_DB_URL: ${
				error instanceof Error ? error.message : String(error)
			}. Redacted target: ${redactDbUrl(rawUrl)}`,
		);
	}
	return new URL(rawUrl);
}

/** Resolve PREVIEW_DB_URL and fail closed unless it is the canonical hosted Preview project. */
export function requirePreviewDbUrl(): { url: string; source: string } {
	const resolved = getPreviewDbUrl();
	assertPreviewDbUrl(resolved.url);
	return resolved;
}

function isSupabaseProductionHostname(hostname: string): boolean {
	const host = hostname.toLowerCase();
	return (
		host === 'supabase.co' ||
		host.endsWith('.supabase.co') ||
		host === 'supabase.com' ||
		host.endsWith('.supabase.com')
	);
}

export function assertProductionDbUrl(rawUrl: string): URL {
	const parsed = parseDbUrl(rawUrl);
	if (!parsed) {
		fail('PROD_DB_URL is not a valid postgres/postgresql URL.');
	}
	const host = parsed.hostname;
	const isLocal = LOCAL_HOSTS.includes(host);

	if (isLocal || !isSupabaseProductionHostname(host)) {
		fail(
			`Refusing PROD_DB_URL because host is not a Supabase production host. Redacted target: ${redactDbUrl(
				rawUrl,
			)}`,
		);
	}
	let projectRef: string;
	try {
		projectRef = extractSupabaseProjectRef(rawUrl);
	} catch (error: unknown) {
		fail(
			`Refusing PROD_DB_URL because the Supabase project ref could not be extracted (${
				error instanceof Error ? error.message : String(error)
			}). Redacted target: ${redactDbUrl(rawUrl)}`,
		);
	}
	if (projectRef !== SUPABASE_PROJECT_REFS.production) {
		fail(
			`Refusing PROD_DB_URL because project ref does not match configured Production. Redacted target: ${redactDbUrl(
				rawUrl,
			)}`,
		);
	}
	return new URL(rawUrl);
}

export function assertAppEnvIsLocal(appEnv = loadAppEnv()): void {
	const supabaseUrl = appEnv.SUPABASE_URL;
	const publicSupabaseUrl = appEnv.PUBLIC_SUPABASE_URL;
	if (supabaseUrl !== LOCAL_SUPABASE_URL || publicSupabaseUrl !== LOCAL_SUPABASE_URL) {
		fail(
			`Local DB workflow requires SUPABASE_URL and PUBLIC_SUPABASE_URL to be ${LOCAL_SUPABASE_URL}.`,
		);
	}
}

export function assertLocalApiReachable(apiUrl = LOCAL_SUPABASE_URL): void {
	const res = runCommand('curl.exe', ['--silent', '--fail', `${apiUrl}/rest/v1/`], {
		throwOnError: false,
	});
	if (res.status !== 0) {
		fail(
			`Local Supabase API is not reachable on ${apiUrl}. Run supabase status or supabase start.`,
		);
	}
}

export function assertLocalDbReachable(dbUrl = LOCAL_DB_URL): void {
	const versionCheck = runCommand('psql', ['--version'], { throwOnError: false });
	if (versionCheck.status !== 0) {
		fail(PSQL_REQUIRED_MESSAGE);
	}
	const res = runCommand(
		'psql',
		['--set', 'ON_ERROR_STOP=1', '--dbname', dbUrl, '--command', 'select 1;'],
		{
			throwOnError: false,
			redact: [dbUrl],
		},
	);
	if (res.status !== 0) {
		fail(
			`Local Supabase DB is not reachable on ${redactDbUrl(dbUrl)}. Run supabase status or supabase start.`,
		);
	}
}

export function getFirstSuperAdminEmail(appEnv = loadAppEnv()): string {
	return (appEnv.SUPER_ADMIN_EMAILS ?? '').split(',')[0]?.trim().toLowerCase() ?? '';
}

export function getLocalSuperAdminPassword(appEnv = loadAppEnv()): string {
	return appEnv.LOCAL_SUPER_ADMIN_PASSWORD || appEnv.RSVP_ADMIN_PASSWORD || '';
}

export function requireLocalSuperAdminConfig(appEnv = loadAppEnv()): {
	email: string;
	password: string;
} {
	const email = getFirstSuperAdminEmail(appEnv);
	if (!email) {
		fail('Local admin bootstrap requires SUPER_ADMIN_EMAILS to be configured.');
	}

	const password = getLocalSuperAdminPassword(appEnv);
	if (!password) {
		fail(
			'Local admin bootstrap requires LOCAL_SUPER_ADMIN_PASSWORD or RSVP_ADMIN_PASSWORD to be configured.',
		);
	}

	return { email, password };
}

export function assertNoProdCredentialsInLocalEnv(): void {
	const localEnvPath = resolve(PROJECT_ROOT, '.env.local');
	if (!existsSync(localEnvPath)) return;
	const parsed = parseEnvContent(readFileSync(localEnvPath, 'utf8'));
	const values = [parsed.PROD_DB_URL, parsed.SUPABASE_URL, parsed.PUBLIC_SUPABASE_URL].filter(
		Boolean,
	);
	const unsafe = values.some((value) => {
		try {
			const host = new URL(value as string).hostname.toLowerCase();
			return host.endsWith('.supabase.co') || host.endsWith('.supabase.com');
		} catch {
			return false;
		}
	});
	if (unsafe) {
		fail(
			'Refusing to run because .env.local contains remote Supabase credentials. Local DB workflows require Local Supabase URLs. Preview runtime credentials belong in .env.preview.local; Production credentials belong in shell or approved secret files — never in ordinary development-lane .env.local.',
		);
	}
}

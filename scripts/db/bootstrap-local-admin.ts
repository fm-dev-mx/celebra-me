import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	assertAppEnvIsLocal,
	assertLocalApiReachable,
	assertLocalDbReachable,
	assertNoProdCredentialsInLocalEnv,
	fail,
	loadAppEnv,
	requireLocalSuperAdminConfig,
	runPsql,
	sqlLiteral,
} from './db-workflow-lib.ts';

function loadBootstrapSql(email: string, password: string): string {
	const scriptDir = fileURLToPath(new URL('.', import.meta.url));
	const sqlPath = resolve(scriptDir, 'sql', 'bootstrap-admin.sql');
	return readFileSync(sqlPath, 'utf8')
		.replaceAll('__ADMIN_EMAIL__', sqlLiteral(email))
		.replaceAll('__ADMIN_PASSWORD__', sqlLiteral(password));
}

function bootstrapLocalAdmin(email: string, password: string): void {
	runPsql(loadBootstrapSql(email, password), undefined, [password]);
}

/** Password grant against the local Supabase API; `assertAppEnvIsLocal` already pinned the URL. */
async function assertLoginWorks(
	appEnv: Record<string, string>,
	email: string,
	password: string,
): Promise<void> {
	const { SUPABASE_URL: supabaseUrl, SUPABASE_ANON_KEY: anonKey } = appEnv;
	if (!supabaseUrl || !anonKey) {
		throw new Error('Local admin login check requires SUPABASE_URL and SUPABASE_ANON_KEY.');
	}
	const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: { apikey: anonKey, 'Content-Type': 'application/json' },
		body: JSON.stringify({ email, password }),
	});
	if (!response.ok) {
		throw new Error(`Local admin login failed (status=${response.status}).`);
	}
	const body = (await response.json()) as { access_token?: string };
	if (!body.access_token) {
		throw new Error('Local admin login returned no access token.');
	}
}

async function main(): Promise<void> {
	const appEnv = loadAppEnv();
	assertNoProdCredentialsInLocalEnv();
	assertAppEnvIsLocal(appEnv);
	assertLocalApiReachable();
	assertLocalDbReachable();

	const { email, password } = requireLocalSuperAdminConfig(appEnv);

	console.info('Bootstrap local super admin');
	console.info('- Target: local Supabase only');
	console.info(`- Email: ${email}`);

	bootstrapLocalAdmin(email, password);
	await assertLoginWorks(appEnv, email, password);

	console.info('Local super admin bootstrap complete');
	console.info('- User exists in local auth.users');
	console.info('- raw_app_meta_data.role is super_admin');
	console.info('- public.app_user_roles has role = super_admin');
	console.info('- Password login succeeded');
}

try {
	await main();
} catch (error: unknown) {
	fail(error instanceof Error ? error.message : String(error));
}

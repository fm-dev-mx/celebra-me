/**
 * prueba-celebra-preview-host.ts: gives the QA invitation its managed host in Preview.
 *
 *   pnpm qa:prueba-celebra:preview-host -- --dry-run|--apply
 *
 * Preview only. The QA invitation was first released in Preview under `preview@preview.com`, and
 * `invitation:release` preserves an existing owner (`OWNER_PRESERVE`), so a re-release cannot move
 * it. This script:
 *  1. ensures the managed host Auth user from the definition's `hostLoginAlias`
 *     (`resolveAndEnsureInvitationHostOwner`, the same path `invitation:release` uses for new
 *     invitations: role `host_client`, `login_alias` metadata);
 *  2. in one transaction, makes that host the owner of the QA invitation and event (invitation
 *     `created_by`, event `owner_user_id`, owner membership) and removes other owner memberships of
 *     that event only;
 *  3. sets a fresh random password through the GoTrue Admin API and writes the login alias and
 *     password to the gitignored `.env.e2e.local` (`PLAYWRIGHT_QA_HOST_LOGIN`,
 *     `PLAYWRIGHT_QA_HOST_PASSWORD`). The password is never printed.
 * After it, later `invitation:release` runs preserve the managed host, and «Entregar credenciales
 * nuevas» on the QA invitation can be tested in Preview. Run it again to rotate the password.
 *
 * `--apply` sits behind the Preview write gate (CELEBRA_TASK_SCOPE=preview:prueba-celebra:qa-host
 * or an interactive YES).
 */

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { runPsql } from '../db/db-psql.ts';
import {
	PREVIEW_SECRET_FILES,
	getSecretFromEnvOrFiles,
	validateEnvironmentUrlsPreflight,
} from '../db/db-target-config.ts';
import { CLIENT_INVITATION_DEFINITIONS } from '../provision/invitations/client-registry.generated.ts';
import {
	buildInvitationHostEmail,
	resolveAndEnsureInvitationHostOwner,
} from '../provision/invitation-host-owner.ts';
import { resolvePreviewOnlyDbUrl } from '../provision/preview-db-target.ts';
import { authorizePreviewWriteApply } from '../provision/preview-write-auth.ts';
import { PRUEBA_CELEBRA } from '../../src/lib/invitation/qa-invitations.ts';
import { TEMP_PASSWORD_EXPIRES_KEY } from '../../src/lib/rsvp/auth/temporary-password.ts';
import { upsertEnvKeys } from './prueba-celebra-reset-plan.ts';

export const QA_HOST_OPERATION = 'qa-host';
export const QA_HOST_ENV_FILE = '.env.e2e.local';
export const QA_HOST_LOGIN_ENV_KEY = 'PLAYWRIGHT_QA_HOST_LOGIN';
export const QA_HOST_PASSWORD_ENV_KEY = 'PLAYWRIGHT_QA_HOST_PASSWORD';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type QaHostMode = 'dry-run' | 'apply';

export interface QaHostDeps {
	env: NodeJS.ProcessEnv;
	isInteractive: boolean;
	readLine: (prompt: string) => Promise<string>;
	log: (line: string) => void;
	resolveDbUrl: () => string;
	resolveSupabaseUrl: (dbUrl: string) => string;
	resolveServiceRoleKey: () => string | undefined;
	runSql: (dbUrl: string, sql: string) => { status: number; stdout: string; stderr: string };
	ensureHost: (input: {
		slug: string;
		hostLoginAlias: string;
		dbUrl: string;
		supabaseUrl: string;
		serviceRoleKey: string | undefined;
		dryRun: boolean;
	}) => Promise<{ action: string; ownerUserId: string; hostEmail: string }>;
	setPassword: (input: {
		supabaseUrl: string;
		serviceRoleKey: string;
		userId: string;
		password: string;
	}) => Promise<void>;
	generatePassword: () => string;
	writeEnvFile: (entries: Record<string, string>) => void;
}

export function parseQaHostArgs(argv: readonly string[]): QaHostMode {
	const args = argv.filter((arg) => arg !== '--');
	const dryRun = args.includes('--dry-run');
	const apply = args.includes('--apply');
	const unknown = args.filter((arg) => arg !== '--dry-run' && arg !== '--apply');
	if (unknown.length > 0 || dryRun === apply) {
		throw new Error('Usage: qa:prueba-celebra:preview-host -- --dry-run|--apply');
	}
	return apply ? 'apply' : 'dry-run';
}

export function resolveQaHostLoginAlias(): string {
	const definition = CLIENT_INVITATION_DEFINITIONS.find(
		(entry) => entry.slug === PRUEBA_CELEBRA.slug,
	);
	const alias = definition?.hostLoginAlias?.trim();
	if (!alias) {
		throw new Error(`QA_HOST_ALIAS_MISSING: the QA definition has no hostLoginAlias.`);
	}
	return alias;
}

function sqlString(value: string): string {
	return `'${value.replace(/'/g, "''")}'`;
}

/** Owner swap for the QA event only; every statement is scoped by the QA slug. */
export function buildOwnerSwapSql(slug: string, hostUserId: string): string {
	if (!UUID.test(hostUserId)) throw new Error('QA_HOST_OWNER_INVALID: owner id is not a UUID.');
	const s = sqlString(slug);
	const u = `${sqlString(hostUserId)}::uuid`;
	return [
		'begin;',
		`update public.invitations set created_by = ${u}, updated_at = now() where slug = ${s} and created_by is distinct from ${u};`,
		`update public.events set owner_user_id = ${u}, updated_at = now() where slug = ${s} and deleted_at is null and owner_user_id is distinct from ${u};`,
		`insert into public.event_memberships (event_id, user_id, membership_role) select e.id, ${u}, 'owner' from public.events e where e.slug = ${s} and e.deleted_at is null on conflict (event_id, user_id) do update set membership_role = 'owner', deleted_at = null;`,
		`update public.event_memberships m set deleted_at = now() from public.events e where m.event_id = e.id and e.slug = ${s} and m.membership_role = 'owner' and m.user_id <> ${u} and m.deleted_at is null;`,
		'commit;',
	].join('\n');
}

export async function runQaHost(argv: readonly string[], deps: QaHostDeps): Promise<void> {
	const mode = parseQaHostArgs(argv);
	const slug = PRUEBA_CELEBRA.slug;
	const hostLoginAlias = resolveQaHostLoginAlias();
	const dbUrl = deps.resolveDbUrl();

	const present = deps.runSql(
		dbUrl,
		`select count(*) from public.events where slug = ${sqlString(slug)} and deleted_at is null;`,
	);
	if (present.status !== 0 || present.stdout.trim() !== '1') {
		throw new Error(
			`QA_HOST_EVENT_MISSING: no event "${slug}" in Preview; release the QA invitation first. Nothing was written.`,
		);
	}

	deps.log(`QA host for "${slug}" in Preview: ${buildInvitationHostEmail(hostLoginAlias)}`);
	if (mode === 'dry-run') {
		deps.log(
			'Plan: ensure the managed host, move invitation/event/owner membership to it, set a new password into ' +
				`${QA_HOST_ENV_FILE}. Dry-run: nothing was written.`,
		);
		return;
	}

	const confirmPrompt = `Give "${slug}" its managed host in Preview and set a new password? Type YES: `;
	await authorizePreviewWriteApply({
		slug,
		operation: QA_HOST_OPERATION,
		confirmPrompt,
		isInteractive: deps.isInteractive,
		readConfirmationLine: deps.isInteractive ? () => deps.readLine(confirmPrompt) : undefined,
	});

	const supabaseUrl = deps.resolveSupabaseUrl(dbUrl);
	const serviceRoleKey = deps.resolveServiceRoleKey();
	if (!serviceRoleKey) {
		throw new Error(
			'QA_HOST_CREDENTIALS: the Preview service role key is required. Nothing was written.',
		);
	}
	const host = await deps.ensureHost({
		slug,
		hostLoginAlias,
		dbUrl,
		supabaseUrl,
		serviceRoleKey,
		dryRun: false,
	});

	const swap = deps.runSql(dbUrl, buildOwnerSwapSql(slug, host.ownerUserId));
	if (swap.status !== 0) {
		throw new Error(`QA_HOST_SWAP_FAILED: the transaction rolled back. ${swap.stderr.trim()}`);
	}

	const password = deps.generatePassword();
	await deps.setPassword({ supabaseUrl, serviceRoleKey, userId: host.ownerUserId, password });
	deps.writeEnvFile({
		[QA_HOST_LOGIN_ENV_KEY]: hostLoginAlias,
		[QA_HOST_PASSWORD_ENV_KEY]: password,
	});
	deps.log(
		`Host ${host.action}; owner moved to the managed host. Updated ${QA_HOST_ENV_FILE}: ${QA_HOST_LOGIN_ENV_KEY}, ${QA_HOST_PASSWORD_ENV_KEY}.`,
	);
}

/**
 * Also clears the temporary-password marks (GoTrue merges `app_metadata` and drops null keys):
 * with them, the login keeps answering `temporary_password_expired` to the new password.
 */
export async function setHostPassword(input: {
	supabaseUrl: string;
	serviceRoleKey: string;
	userId: string;
	password: string;
}): Promise<void> {
	const url = `${input.supabaseUrl.replace(/\/+$/, '')}/auth/v1/admin/users/${encodeURIComponent(input.userId)}`;
	const response = await fetch(url, {
		method: 'PUT',
		headers: {
			apikey: input.serviceRoleKey,
			Authorization: `Bearer ${input.serviceRoleKey}`,
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({
			password: input.password,
			app_metadata: { must_change_password: false, [TEMP_PASSWORD_EXPIRES_KEY]: null },
		}),
	});
	if (!response.ok) {
		throw new Error(`QA_HOST_PASSWORD_FAILED: GoTrue answered HTTP ${response.status}.`);
	}
}

function defaultDeps(): QaHostDeps {
	const env = process.env;
	return {
		env,
		isInteractive: Boolean(process.stdin.isTTY && process.stdout.isTTY) && !env.CI,
		readLine: async (prompt) => {
			const rl = createInterface({ input: process.stdin, output: process.stderr });
			try {
				return await rl.question(prompt);
			} finally {
				rl.close();
			}
		},
		log: (line) => console.log(line),
		resolveDbUrl: () =>
			resolvePreviewOnlyDbUrl(
				{ errorPrefix: 'QA_HOST', purpose: 'move the prueba-celebra QA host' },
				env,
			),
		resolveSupabaseUrl: (dbUrl) =>
			validateEnvironmentUrlsPreflight({ target: 'preview', targetDbUrl: dbUrl }).supabaseUrl,
		resolveServiceRoleKey: () =>
			getSecretFromEnvOrFiles('PREVIEW_SUPABASE_SERVICE_ROLE_KEY', PREVIEW_SECRET_FILES) ||
			getSecretFromEnvOrFiles('SUPABASE_SERVICE_ROLE_KEY', PREVIEW_SECRET_FILES) ||
			undefined,
		runSql: (dbUrl, sql) => {
			const result = runPsql(sql, dbUrl, {
				tuplesOnly: true,
				throwOnError: false,
				redact: [dbUrl],
			});
			return {
				status: result.status ?? 1,
				stdout: result.stdout ?? '',
				stderr: result.stderr ?? '',
			};
		},
		ensureHost: (input) =>
			resolveAndEnsureInvitationHostOwner({
				slug: input.slug,
				hostLoginAlias: input.hostLoginAlias,
				targetDbUrl: input.dbUrl,
				supabaseUrl: input.supabaseUrl,
				serviceRoleKey: input.serviceRoleKey,
				existingOwnerUserId: null,
				dryRun: input.dryRun,
			}),
		setPassword: setHostPassword,
		generatePassword: () => randomBytes(18).toString('base64url'),
		writeEnvFile: (entries) => {
			const path = join(process.cwd(), QA_HOST_ENV_FILE);
			const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
			writeFileSync(path, upsertEnvKeys(current, entries), 'utf8');
		},
	};
}

if (process.argv[1]?.endsWith('prueba-celebra-preview-host.ts')) {
	runQaHost(process.argv.slice(2), defaultDeps()).catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}

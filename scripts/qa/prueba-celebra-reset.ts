/**
 * prueba-celebra-reset.ts: returns the QA event `prueba-celebra` to its seed state.
 *
 *   pnpm qa:prueba-celebra:reset -- --target local|preview|production|disposable-test --dry-run|--apply
 *
 * Exactly one mode. The plan comes from `prueba-celebra-reset-plan.ts` (pure, scoped by slug).
 *  - local / disposable-test: runs the plan in one transaction after classifying the target.
 *  - preview: same, behind the Preview write gate (CELEBRA_TASK_SCOPE=preview:prueba-celebra:qa-reset
 *    or interactive YES), using the Preview-only target resolver.
 *  - production: never writes directly. --dry-run prints the plan; --apply needs a TTY and a typed
 *    confirmation, then spawns `pnpm prod:apply -- --patch <file> --apply` per patch file.
 * The preview target also writes PLAYWRIGHT_QA_DOOR_TOKEN and PLAYWRIGHT_QA_GUEST_INVITE_ID to
 * the gitignored .env.e2e.local (only those keys; values are never printed).
 */

import {
	spawnSync,
	type SpawnSyncOptionsWithStringEncoding,
	type SpawnSyncReturns,
} from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { classifyDbTarget, resolveTargetDbUrl } from '../db/db-target-config.ts';
import { runPsql } from '../db/db-psql.ts';
import {
	assertNoPreviewScopeForProduction,
	authorizePreviewWriteApply,
} from '../provision/preview-write-auth.ts';
import { resolvePreviewOnlyDbUrl } from '../provision/preview-db-target.ts';
import { generateDoorToken, hashDoorToken } from '../../src/lib/door/door-token.ts';
import {
	QA_DOOR_TOKEN_ENV_KEY,
	QA_GUEST_INVITE_ID_ENV_KEY,
	QA_PASS_GUEST,
	QA_PRODUCTION_PATCHES,
	QA_RESET_OPERATION,
	buildResetPlan,
	parseResetArgs,
	planSql,
	upsertEnvKeys,
	type QaResetPlan,
	type QaResetTarget,
} from './prueba-celebra-reset-plan.ts';

export const QA_ENV_FILE = '.env.e2e.local';

export interface ResetDeps {
	env: NodeJS.ProcessEnv;
	isInteractive: boolean;
	readLine: (prompt: string) => Promise<string>;
	log: (line: string) => void;
	resolveDbUrl: (target: Exclude<QaResetTarget, 'production'>) => string;
	runSql: (dbUrl: string, sql: string) => { status: number; stdout: string; stderr: string };
	spawnProdApply: (patchFile: string) => number;
	writeEnvFile: (entries: Record<string, string>) => void;
}

const EXPECTED_CLASSIFICATION = {
	local: 'persistent-local',
	'disposable-test': 'disposable-test',
} as const;

function sqlString(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

function describePlan(plan: QaResetPlan, log: (line: string) => void): void {
	log(`QA reset plan (${plan.mode}) target=${plan.target} slug=${plan.slug}`);
	for (const statement of plan.statements) {
		log(`  ${statement.verb.padEnd(6)} ${statement.table.padEnd(40)} ${statement.id}`);
	}
	log(`  door token: ${plan.doorToken}`);
	for (const note of plan.notes) log(`  note: ${note}`);
}

function resolveDatabaseUrl(target: Exclude<QaResetTarget, 'production'>, deps: ResetDeps): string {
	if (target === 'preview') {
		return resolvePreviewOnlyDbUrl(
			{ errorPrefix: 'QA_RESET', purpose: 'reset the prueba-celebra QA event' },
			deps.env,
		);
	}
	const url = deps.resolveDbUrl(target);
	const classification = classifyDbTarget(url);
	if (classification.target !== EXPECTED_CLASSIFICATION[target]) {
		throw new Error(
			`QA_RESET_TARGET_REJECTED: expected ${EXPECTED_CLASSIFICATION[target]}, got "${classification.target}".`,
		);
	}
	return url;
}

async function applyProduction(plan: QaResetPlan, deps: ResetDeps): Promise<void> {
	assertNoPreviewScopeForProduction(deps.env, 'pnpm qa:prueba-celebra:reset');
	if (!deps.isInteractive) {
		throw new Error(
			'QA_RESET_PRODUCTION_TTY_REQUIRED: Production apply needs an interactive terminal; nothing was written.',
		);
	}
	const phrase = `RESET PRODUCTION ${plan.slug}`;
	const answer = (
		await deps.readLine(`Type "${phrase}" to run the Production patch set (3 patches): `)
	).trim();
	if (answer !== phrase) {
		throw new Error('QA_RESET_CANCELLED: confirmation did not match; nothing was written.');
	}
	for (const patch of QA_PRODUCTION_PATCHES) {
		deps.log(`Running ${patch.verb} patch: ${patch.file}`);
		const status = deps.spawnProdApply(patch.file);
		if (status !== 0) {
			throw new Error(
				`QA_RESET_PATCH_FAILED: prod:apply exited ${status} on ${patch.file}; later patches were not run. Earlier patches may already be applied; re-run the whole reset to converge.`,
			);
		}
	}
	deps.log(
		'Production reset done. The door token is a dashboard step: rotate it from the host dashboard.',
	);
}

async function applyDatabase(
	target: Exclude<QaResetTarget, 'production'>,
	slug: string,
	deps: ResetDeps,
): Promise<void> {
	const url = resolveDatabaseUrl(target, deps);
	if (target === 'preview') {
		const confirmPrompt = `Reset the "${slug}" QA event in Preview? Type YES: `;
		await authorizePreviewWriteApply({
			slug,
			operation: QA_RESET_OPERATION,
			confirmPrompt,
			isInteractive: deps.isInteractive,
			readConfirmationLine: deps.isInteractive
				? () => deps.readLine(confirmPrompt)
				: undefined,
		});
	}
	const present = deps.runSql(
		url,
		`select count(*) from public.events where slug = ${sqlString(slug)} and deleted_at is null;`,
	);
	if (present.status !== 0 || present.stdout.trim() !== '1') {
		throw new Error(
			`QA_RESET_EVENT_MISSING: no event "${slug}" in ${target}; publish the QA invitation there first. Nothing was written.`,
		);
	}

	const token = generateDoorToken();
	const plan = buildResetPlan({
		slug,
		target,
		mode: 'apply',
		doorTokenHash: await hashDoorToken(token),
	});
	const result = deps.runSql(url, `begin;\n\n${planSql(plan)}\n\ncommit;\n`);
	if (result.status !== 0) {
		throw new Error(`QA_RESET_FAILED: the transaction rolled back. ${result.stderr.trim()}`);
	}

	const invite = deps.runSql(
		url,
		`select g.invite_id from public.guest_invitations g join public.events e on e.id = g.event_id where e.slug = ${sqlString(slug)} and g.full_name = ${sqlString(QA_PASS_GUEST.fullName)} and g.deleted_at is null order by g.created_at limit 1;`,
	);
	const inviteId = invite.stdout.trim();
	if (invite.status !== 0 || !/^[0-9a-f-]{36}$/i.test(inviteId)) {
		throw new Error(
			'QA_RESET_INVITE_ID_MISSING: the four-seat guest was not found after reset.',
		);
	}
	if (target !== 'preview') {
		deps.log(
			`Reset applied to ${target}. ${QA_ENV_FILE} untouched (Preview canary keys only).`,
		);
		return;
	}
	deps.writeEnvFile({
		[QA_DOOR_TOKEN_ENV_KEY]: token,
		[QA_GUEST_INVITE_ID_ENV_KEY]: inviteId,
	});
	deps.log(
		`Reset applied to ${target}. Updated ${QA_ENV_FILE}: ${QA_DOOR_TOKEN_ENV_KEY}, ${QA_GUEST_INVITE_ID_ENV_KEY}.`,
	);
}

export async function runReset(argv: readonly string[], deps: ResetDeps): Promise<QaResetPlan> {
	const parsed = parseResetArgs(argv);
	const plan = buildResetPlan({ slug: parsed.slug, target: parsed.target, mode: parsed.mode });
	if (parsed.mode === 'dry-run') {
		describePlan(plan, deps.log);
		if (parsed.target === 'production') {
			for (const patch of QA_PRODUCTION_PATCHES) deps.log(`  patch: ${patch.file}`);
		}
		deps.log('Dry-run: nothing was written.');
		return plan;
	}
	if (parsed.target === 'production') {
		describePlan(plan, deps.log);
		await applyProduction(plan, deps);
	} else {
		await applyDatabase(parsed.target, parsed.slug, deps);
	}
	return plan;
}

const READ_LINE_CHILD_SCRIPT = [
	"const rl = require('node:readline').createInterface({ input: process.stdin, output: process.stderr });",
	'rl.question(process.argv[1], (answer) => { process.stdout.write(answer); rl.close(); });',
].join(' ');

type SpawnSyncLike = (
	command: string,
	args: readonly string[],
	options: SpawnSyncOptionsWithStringEncoding,
) => Pick<SpawnSyncReturns<string>, 'status' | 'stdout'>;

/**
 * Reads one line in a short-lived child process and returns it. A readline interface on this
 * process's stdin kept the Windows console busy after close(), so the `prod:apply` menus spawned
 * next never got the arrow keys and the single-command reset froze. A child that has exited holds
 * nothing, so every `prod:apply` that follows owns the terminal.
 */
export function readLineInChild(prompt: string, run: SpawnSyncLike = spawnSync): string {
	const result = run(process.execPath, ['-e', READ_LINE_CHILD_SCRIPT, prompt], {
		stdio: ['inherit', 'pipe', 'inherit'],
		encoding: 'utf8',
	});
	if (result.status !== 0) {
		throw new Error(
			'QA_RESET_CANCELLED: the confirmation prompt did not finish; nothing was written.',
		);
	}
	return result.stdout ?? '';
}

function defaultDeps(): ResetDeps {
	const env = process.env;
	return {
		env,
		isInteractive: Boolean(process.stdin.isTTY && process.stdout.isTTY) && !env.CI,
		readLine: async (prompt) => readLineInChild(prompt),
		log: (line) => console.log(line),
		resolveDbUrl: (target) =>
			resolveTargetDbUrl(target === 'local' ? 'persistent-local' : target, env),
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
		spawnProdApply: (patchFile) =>
			spawnSync('pnpm', ['prod:apply', '--', '--patch', patchFile, '--apply'], {
				stdio: 'inherit',
				shell: process.platform === 'win32',
			}).status ?? 1,
		writeEnvFile: (entries) => {
			const path = join(process.cwd(), QA_ENV_FILE);
			const current = existsSync(path) ? readFileSync(path, 'utf8') : '';
			writeFileSync(path, upsertEnvKeys(current, entries), 'utf8');
		},
	};
}

if (process.argv[1]?.endsWith('prueba-celebra-reset.ts')) {
	runReset(process.argv.slice(2), defaultDeps()).catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}

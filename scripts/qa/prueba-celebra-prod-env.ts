/**
 * prueba-celebra-prod-env.ts: stores the two owner-held values the Production QA canary needs.
 *
 *   pnpm qa:prueba-celebra:prod-env [-- --env-file <path/to/.env.e2e.local> ...]
 *
 * It asks, with hidden input, for the door link (or its token) and for a link of the guest
 * «QA 4 lugares», then upserts PLAYWRIGHT_QA_PROD_DOOR_TOKEN and PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID
 * into `.env.e2e.local` of the current folder (gitignored). Repeat `--env-file` to write the file of
 * another worktree; only files named `.env.e2e.local` are accepted.
 *
 * Guest values accepted: the bare invite id, `...?invite=<id>`, `/invitacion/<id>`, the pass QR
 * (`/puerta/p/<id>`), or the short link the dashboard copies (`/prueba-celebra/<code>`, `/i/<id>`):
 * a short link (apex or `www`) is resolved with one GET to https://www.celebra-me.com without
 * following the redirect.
 * Only those two keys are touched, no value is printed and no other key is read.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { isWellFormedDoorToken } from '../../src/lib/door/door-token.ts';
import { upsertEnvKeys } from './prueba-celebra-reset-plan.ts';

export const QA_PROD_ENV_FILE = '.env.e2e.local';
/** Canonical public origin: the dashboard builds its links on it and the apex redirects to it. */
export const QA_PROD_ORIGIN = 'https://www.celebra-me.com';
const QA_PROD_HOSTS = new Set(['www.celebra-me.com', 'celebra-me.com']);
export const QA_PROD_DOOR_TOKEN_KEY = 'PLAYWRIGHT_QA_PROD_DOOR_TOKEN';
export const QA_PROD_GUEST_INVITE_ID_KEY = 'PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function asUrl(value: string): URL | null {
	if (/\s/.test(value)) return null;
	try {
		return new URL(value, QA_PROD_ORIGIN);
	} catch {
		return null;
	}
}

/** A Production page (apex or `www`, https); relative paths count as Production. */
function asProductionUrl(value: string): URL | null {
	const url = asUrl(value);
	return url && url.protocol === 'https:' && QA_PROD_HOSTS.has(url.hostname) ? url : null;
}

/** Accepts one door link (`https://www.celebra-me.com/puerta/<token>`) or the bare token. */
export function parseDoorToken(input: string): string {
	const value = input.trim();
	let candidate = value;
	if (value.includes('/')) {
		const fromPath = /^\/puerta\/([^/]+)\/?$/.exec(asProductionUrl(value)?.pathname ?? '')?.[1];
		candidate = fromPath ? decodeURIComponent(fromPath) : '';
	}
	if (!isWellFormedDoorToken(candidate)) {
		throw new Error(
			'QA_PROD_ENV_INVALID: the door value is not one door link (https://www.celebra-me.com/puerta/<token>) or its 43-character token.',
		);
	}
	return candidate;
}

function checkedInviteId(candidate: string | undefined | null): string | null {
	const value = candidate ? decodeURIComponent(candidate).trim() : '';
	return UUID_PATTERN.test(value) ? value.toLowerCase() : null;
}

/**
 * Invite id from the value itself: bare id, `?invite=<id>`, `/invitacion/<id>` or the pass QR
 * `/puerta/p/<id>`. Returns null for a short guest link, which needs the redirect to be resolved.
 */
export function parseGuestInviteId(input: string): string | null {
	const value = input.trim();
	const bare = checkedInviteId(value);
	if (bare) return bare;
	const url = asProductionUrl(value);
	if (!url) return null;
	return (
		checkedInviteId(url.searchParams.get('invite')) ??
		checkedInviteId(/^\/invitacion\/([^/]+)\/?$/.exec(url.pathname)?.[1]) ??
		checkedInviteId(/^\/puerta\/p\/([^/]+)\/?$/.exec(url.pathname)?.[1])
	);
}

/**
 * Short guest link on Production (apex or `www`), rebuilt on the canonical origin so the one GET
 * reaches the guest redirect instead of the apex redirect. Anything else is refused before any request.
 */
export function shortGuestLinkUrl(input: string): URL {
	const url = asProductionUrl(input.trim());
	if (!url || url.pathname.split('/').filter(Boolean).length < 2) {
		throw new Error(
			`QA_PROD_ENV_INVALID: the guest value has no invite id and is not a guest link on ${QA_PROD_ORIGIN}.`,
		);
	}
	return new URL(`${url.pathname}${url.search}`, QA_PROD_ORIGIN);
}

export function parseProdEnvArgs(argv: readonly string[]): string[] {
	const files: string[] = [];
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--env-file') {
			const next = argv[i + 1];
			if (!next || next.startsWith('--')) {
				throw new Error('QA_PROD_ENV_USAGE: --env-file needs a path.');
			}
			if (basename(next) !== QA_PROD_ENV_FILE) {
				throw new Error(
					`QA_PROD_ENV_USAGE: --env-file must point to a ${QA_PROD_ENV_FILE} file.`,
				);
			}
			files.push(next);
			i += 1;
		} else if (arg !== '--') {
			throw new Error(`QA_PROD_ENV_USAGE: unknown argument ${arg}.`);
		}
	}
	return files.length > 0 ? files : [QA_PROD_ENV_FILE];
}

export interface ProdEnvDeps {
	env: NodeJS.ProcessEnv;
	readSecret: (message: string) => Promise<string>;
	/** Location header of one GET without following redirects, or null when there is none. */
	fetchRedirect: (url: URL) => Promise<string | null>;
	readFile: (path: string) => string;
	writeFile: (path: string, content: string) => void;
	log: (line: string) => void;
}

export async function resolveGuestInviteId(input: string, deps: ProdEnvDeps): Promise<string> {
	const direct = parseGuestInviteId(input);
	if (direct) return direct;
	const location = await deps.fetchRedirect(shortGuestLinkUrl(input));
	const resolved = location ? parseGuestInviteId(location) : null;
	if (!resolved) {
		throw new Error(
			'QA_PROD_ENV_UNRESOLVED: the guest link did not redirect to an invitation; check it opens in a browser.',
		);
	}
	return resolved;
}

export async function runProdEnv(argv: readonly string[], deps: ProdEnvDeps): Promise<void> {
	const files = parseProdEnvArgs(argv).map((file) => resolve(file));
	const doorToken = parseDoorToken(
		await deps.readSecret('Door link or token (hidden, from «Acceso para la entrada»)'),
	);
	const inviteId = await resolveGuestInviteId(
		await deps.readSecret('Link of the guest «QA 4 lugares» (hidden)'),
		deps,
	);
	const entries = {
		[QA_PROD_DOOR_TOKEN_KEY]: doorToken,
		[QA_PROD_GUEST_INVITE_ID_KEY]: inviteId,
	};
	for (const path of files) {
		deps.writeFile(path, upsertEnvKeys(deps.readFile(path), entries));
		deps.log(`Updated ${path}: ${QA_PROD_DOOR_TOKEN_KEY}, ${QA_PROD_GUEST_INVITE_ID_KEY}.`);
	}
	for (const key of Object.keys(entries)) {
		if (deps.env[key] !== undefined) {
			deps.log(
				`Warning: ${key} is also set in this shell and wins over the file; remove it before running the canary.`,
			);
		}
	}
}

function defaultDeps(): ProdEnvDeps {
	return {
		env: process.env,
		readSecret: async (message) => {
			if (!process.stdin.isTTY) {
				throw new Error(
					'QA_PROD_ENV_NOT_INTERACTIVE: run this from an interactive terminal.',
				);
			}
			const { password } = await import('@inquirer/prompts');
			return password({ message, mask: '*' });
		},
		fetchRedirect: async (url) => {
			const response = await fetch(url, { method: 'GET', redirect: 'manual' });
			return response.headers.get('location');
		},
		readFile: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
		writeFile: (path, content) => writeFileSync(path, content, 'utf8'),
		log: (line) => console.log(line),
	};
}

if (process.argv[1]?.endsWith('prueba-celebra-prod-env.ts')) {
	runProdEnv(process.argv.slice(2), defaultDeps()).catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	});
}

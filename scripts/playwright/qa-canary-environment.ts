import {
	type PlaywrightRuntimeEnvironment,
	validateReadOnlyPreviewEnvironment,
} from './preview-environment';

/**
 * Environment of the read-only QA canary against `/xv/prueba-celebra`
 * (`pnpm test:e2e:qa-canary -- --target preview|production`).
 *
 * Preview reuses the read-only Preview validation (approved host, Access token, mutation guards
 * off). Production accepts only the public origin and never sends Preview credentials. Each target
 * reads its own door token and guest invite id, which the seed (Preview) or the owner (Production)
 * stores in the gitignored `.env.e2e.local`; the values are never printed.
 */
export type QaCanaryTarget = 'preview' | 'production';

/** Canonical public origin: the apex answers 307 to it, which a no-redirect request would see. */
export const QA_CANARY_PRODUCTION_ORIGIN = 'https://www.celebra-me.com';

const SECRET_KEYS: Record<QaCanaryTarget, { doorToken: string; guestInviteId: string }> = {
	preview: {
		doorToken: 'PLAYWRIGHT_QA_DOOR_TOKEN',
		guestInviteId: 'PLAYWRIGHT_QA_GUEST_INVITE_ID',
	},
	production: {
		doorToken: 'PLAYWRIGHT_QA_PROD_DOOR_TOKEN',
		guestInviteId: 'PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID',
	},
};

export interface QaCanaryEnvironment {
	target: QaCanaryTarget;
	runtime: PlaywrightRuntimeEnvironment;
	doorToken: string;
	guestInviteId: string;
}

export function resolveQaCanaryTarget(raw: string | undefined): QaCanaryTarget {
	const value = raw?.trim();
	if (value === 'preview' || value === 'production') return value;
	throw new Error('PLAYWRIGHT_QA_TARGET must be "preview" or "production".');
}

function requireSecret(env: NodeJS.ProcessEnv, name: string): string {
	const value = env[name]?.trim();
	if (!value) throw new Error(`The QA canary requires ${name} in .env.e2e.local.`);
	return value;
}

function validateProductionRuntime(env: NodeJS.ProcessEnv): PlaywrightRuntimeEnvironment {
	const raw = env.PLAYWRIGHT_BASE_URL?.trim();
	if (!raw) throw new Error('The Production QA canary requires PLAYWRIGHT_BASE_URL.');
	let origin: string;
	try {
		const parsed = new URL(raw);
		origin = parsed.origin;
		if (parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error('path');
	} catch {
		throw new Error('PLAYWRIGHT_BASE_URL must be a bare origin.');
	}
	if (origin !== QA_CANARY_PRODUCTION_ORIGIN) {
		throw new Error(`The Production QA canary only targets ${QA_CANARY_PRODUCTION_ORIGIN}.`);
	}
	return {
		baseURL: origin,
		webServerURL: origin,
		isExternal: true,
		isPreview: false,
		targetEnvironment: 'external',
	};
}

export function validateQaCanaryEnvironment(
	env: NodeJS.ProcessEnv = process.env,
): QaCanaryEnvironment {
	const target = resolveQaCanaryTarget(env.PLAYWRIGHT_QA_TARGET);
	const runtime =
		target === 'preview'
			? validateReadOnlyPreviewEnvironment(env)
			: validateProductionRuntime(env);
	const keys = SECRET_KEYS[target];
	return {
		target,
		runtime,
		doorToken: requireSecret(env, keys.doorToken),
		guestInviteId: requireSecret(env, keys.guestInviteId),
	};
}

/**
 * The `qa` suite runs in one of two modes. `canary` (default) aborts every write. `write` drives
 * the guest flows of the QA invitation that need no password (guest-link RSVP, door check-in and
 * undo, memories upload) with its `is_test` guests only, under the narrow exception in
 * `.agent/rules/database.md` (Agent boundary). Production write runs also need the task scope below.
 */
export type QaSuiteMode = 'canary' | 'write';

export const QA_WRITE_PRODUCTION_SCOPE = 'production:prueba-celebra:qa-guest-writes';

export function resolveQaSuiteMode(raw: string | undefined): QaSuiteMode {
	const value = raw?.trim();
	if (!value || value === 'canary') return 'canary';
	if (value === 'write') return 'write';
	throw new Error('PLAYWRIGHT_QA_MODE must be "canary" or "write".');
}

export function validateQaWriteEnvironment(
	env: NodeJS.ProcessEnv = process.env,
): QaCanaryEnvironment {
	const canary = validateQaCanaryEnvironment(env);
	if (
		canary.target === 'production' &&
		env.CELEBRA_TASK_SCOPE?.trim() !== QA_WRITE_PRODUCTION_SCOPE
	) {
		throw new Error(
			`Production QA writes require CELEBRA_TASK_SCOPE=${QA_WRITE_PRODUCTION_SCOPE}.`,
		);
	}
	return canary;
}

#!/usr/bin/env node
/**
 * QA suite against the QA invitation `/xv/prueba-celebra`.
 *
 * Usage: node scripts/playwright/run-qa-canary.mjs --target preview|production [--mode canary|write]
 *        [playwright args]
 *
 * Preview takes PLAYWRIGHT_BASE_URL and the Access token from `.env.e2e.local`; Production always
 * targets the public origin. `canary` (default) blocks every non-GET request, so neither target is
 * written. `write` drives the QA guest flows and lets through only writes to that event's guest
 * endpoints, tagged with the QA agent header the server fences (`src/lib/server/qa-agent-guard.ts`);
 * in Production it also needs CELEBRA_TASK_SCOPE=production:prueba-celebra:qa-guest-writes.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

// Keep in sync with QA_CANARY_PRODUCTION_ORIGIN in qa-canary-environment.ts (canonical www host).
const PRODUCTION_ORIGIN = 'https://www.celebra-me.com';
const USAGE =
	'Usage: run-qa-canary.mjs --target <preview|production> [--mode canary|write] [playwright args]';
let args = process.argv.slice(2);

function takeOption(name) {
	const index = args.indexOf(name);
	if (index < 0) return undefined;
	const value = args[index + 1];
	args = args.filter((_, position) => position !== index && position !== index + 1);
	return value;
}

const target = takeOption('--target');
const mode = takeOption('--mode') ?? 'canary';

if ((target !== 'preview' && target !== 'production') || (mode !== 'canary' && mode !== 'write')) {
	console.error(USAGE);
	process.exit(1);
}

// pnpm forwards a literal `--`; Playwright would read every argument after it as a file filter.
const rest = args.filter((arg) => arg !== '--');
const env = {
	...process.env,
	PLAYWRIGHT_PREVIEW_SUITE: 'qa',
	PLAYWRIGHT_QA_TARGET: target,
	PLAYWRIGHT_QA_MODE: mode,
};
if (target === 'production') env.PLAYWRIGHT_BASE_URL = PRODUCTION_ORIGIN;

const require = createRequire(import.meta.url);
const playwrightCli = require.resolve('@playwright/test/cli');
const result = spawnSync(
	process.execPath,
	[playwrightCli, 'test', '--config=playwright.preview.config.ts', ...rest],
	{ stdio: 'inherit', env },
);

process.exit(result.status ?? 1);

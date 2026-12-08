#!/usr/bin/env node
/**
 * Runs one Preview Playwright suite through `playwright.preview.config.ts`.
 *
 * Usage: node scripts/playwright/run-preview.mjs <authenticated|public|provision|publication|qa> [playwright args]
 *
 * Sets PLAYWRIGHT_PREVIEW_SUITE for every platform (no shell-specific env prefix), then forwards
 * the remaining arguments to `playwright test`.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const SUITES = ['authenticated', 'public', 'provision', 'publication', 'qa'];
const [suite, ...rest] = process.argv.slice(2);

if (!SUITES.includes(suite)) {
	console.error(`Usage: run-preview.mjs <${SUITES.join('|')}> [playwright args]`);
	process.exit(1);
}

const require = createRequire(import.meta.url);
const playwrightCli = require.resolve('@playwright/test/cli');
const result = spawnSync(
	process.execPath,
	[playwrightCli, 'test', '--config=playwright.preview.config.ts', ...rest],
	{ stdio: 'inherit', env: { ...process.env, PLAYWRIGHT_PREVIEW_SUITE: suite } },
);

process.exit(result.status ?? 1);

#!/usr/bin/env node
/**
 * Read-only canary against the QA invitation `/xv/prueba-celebra`.
 *
 * Usage: node scripts/playwright/run-qa-canary.mjs --target preview|production [playwright args]
 *
 * Preview takes PLAYWRIGHT_BASE_URL and the Access token from `.env.e2e.local`; Production always
 * targets the public origin. The spec blocks every non-GET request, so neither target is written.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const PRODUCTION_ORIGIN = 'https://celebra-me.com';
const args = process.argv.slice(2);
const targetIndex = args.indexOf('--target');
const target = targetIndex >= 0 ? args[targetIndex + 1] : undefined;

if (target !== 'preview' && target !== 'production') {
	console.error('Usage: run-qa-canary.mjs --target <preview|production> [playwright args]');
	process.exit(1);
}

const rest = args.filter((_, index) => index !== targetIndex && index !== targetIndex + 1);
const env = { ...process.env, PLAYWRIGHT_PREVIEW_SUITE: 'qa', PLAYWRIGHT_QA_TARGET: target };
if (target === 'production') env.PLAYWRIGHT_BASE_URL = PRODUCTION_ORIGIN;

const require = createRequire(import.meta.url);
const playwrightCli = require.resolve('@playwright/test/cli');
const result = spawnSync(
	process.execPath,
	[playwrightCli, 'test', '--config=playwright.preview.config.ts', ...rest],
	{ stdio: 'inherit', env },
);

process.exit(result.status ?? 1);

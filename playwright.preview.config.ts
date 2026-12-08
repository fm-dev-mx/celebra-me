import { definePreviewPlaywrightConfig } from './scripts/playwright/preview-config';
import {
	loadPlaywrightEnvironment,
	PREVIEW_DRAFT_RATE_LIMIT_WINDOW_MS,
	validateAuthenticatedPreviewEnvironment,
	validateReadOnlyPreviewEnvironment,
} from './scripts/playwright/preview-environment';
import {
	resolveQaSuiteMode,
	validateQaCanaryEnvironment,
	validateQaWriteEnvironment,
} from './scripts/playwright/qa-canary-environment';

/**
 * One external Preview config, five suites chosen by `PLAYWRIGHT_PREVIEW_SUITE`
 * (`pnpm test:e2e:preview*` sets it through `scripts/playwright/run-preview.mjs`).
 * `authenticated` is the default and stays read-only. `qa` targets the QA invitation and alone may
 * target Production (`scripts/playwright/run-qa-canary.mjs`): its default `canary` mode is read-only;
 * `PLAYWRIGHT_QA_MODE=write` drives the QA guest flows and allows only writes to that event.
 */
const SUITES = ['authenticated', 'public', 'provision', 'publication', 'qa'] as const;
type PreviewSuite = (typeof SUITES)[number];

function resolveSuite(raw: string | undefined): PreviewSuite {
	const suite = raw?.trim() || 'authenticated';
	if (!(SUITES as readonly string[]).includes(suite)) {
		throw new Error(
			`PLAYWRIGHT_PREVIEW_SUITE must be one of ${SUITES.join(', ')}; received "${suite}".`,
		);
	}
	return suite as PreviewSuite;
}

loadPlaywrightEnvironment();
const suite = resolveSuite(process.env.PLAYWRIGHT_PREVIEW_SUITE);

function buildConfig() {
	switch (suite) {
		case 'public': {
			const runtime = validateReadOnlyPreviewEnvironment();
			return definePreviewPlaywrightConfig({
				baseURL: runtime.baseURL,
				testMatch: [
					'public-preview-smoke.spec.ts',
					'invitation-public-content.spec.ts',
					'all-published-image-delivery.spec.ts',
				],
				outputName: 'preview-public',
				projectName: 'preview-public-smoke',
			});
		}
		case 'qa': {
			const mode = resolveQaSuiteMode(process.env.PLAYWRIGHT_QA_MODE);
			const qa =
				mode === 'write' ? validateQaWriteEnvironment() : validateQaCanaryEnvironment();
			return definePreviewPlaywrightConfig({
				baseURL: qa.runtime.baseURL,
				testMatch: [
					mode === 'write'
						? 'prueba-celebra-guest-writes.spec.ts'
						: 'prueba-celebra-canary.spec.ts',
				],
				outputName: `qa-${mode}-${qa.target}`,
				projectName: `qa-${mode}-${qa.target}`,
			});
		}
		case 'provision': {
			const preview = validateAuthenticatedPreviewEnvironment(process.env, {
				executionMode: 'provision',
			});
			process.env.PLAYWRIGHT_PREVIEW_EXECUTION_MODE = 'provision';
			return definePreviewPlaywrightConfig({
				baseURL: preview.runtime.baseURL,
				testMatch: ['provision-preview-fixture.spec.ts'],
				timeout: PREVIEW_DRAFT_RATE_LIMIT_WINDOW_MS * 3,
				outputName: 'preview-provision',
				projectName: 'preview-fixture-provision',
			});
		}
		case 'publication': {
			const preview = validateAuthenticatedPreviewEnvironment(process.env, {
				executionMode: 'publication',
			});
			process.env.PLAYWRIGHT_PREVIEW_EXECUTION_MODE = 'publication';
			return definePreviewPlaywrightConfig({
				baseURL: preview.runtime.baseURL,
				testMatch: ['authenticated-preview.spec.ts'],
				grep: /publication stays limited to the synthetic fixture/,
				outputName: 'preview-publication',
				projectName: 'preview-publication',
			});
		}
		case 'authenticated': {
			const preview = validateAuthenticatedPreviewEnvironment();
			process.env.PLAYWRIGHT_PREVIEW_EXECUTION_MODE = 'read-only';
			return definePreviewPlaywrightConfig({
				baseURL: preview.runtime.baseURL,
				testMatch: ['authenticated-preview.spec.ts'],
				grepInvert: /no-change publication stays limited to the synthetic fixture/,
				outputName: 'preview-authenticated',
				projectName: 'preview-authenticated',
			});
		}
	}
}

export default buildConfig();

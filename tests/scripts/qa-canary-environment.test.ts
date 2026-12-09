import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREVIEW_SUPABASE_PROJECT_REF } from '../../scripts/playwright/preview-environment';
import {
	QA_CANARY_PRODUCTION_ORIGIN,
	resolveQaCanaryTarget,
	validateQaCanaryEnvironment,
} from '../../scripts/playwright/qa-canary-environment';

const previewBaseUrl = 'https://celebra-me-preview.celebra-me-com.workers.dev';

function previewEnvironment(): NodeJS.ProcessEnv {
	return {
		PLAYWRIGHT_QA_TARGET: 'preview',
		PLAYWRIGHT_BASE_URL: previewBaseUrl,
		PLAYWRIGHT_PREVIEW_SUPABASE_URL: `https://${PREVIEW_SUPABASE_PROJECT_REF}.supabase.co`,
		CLOUDFLARE_ACCESS_CLIENT_ID: 'access-id-placeholder',
		CLOUDFLARE_ACCESS_CLIENT_SECRET: 'access-secret-placeholder',
		PLAYWRIGHT_ALLOW_PREVIEW_FIXTURE_PROVISIONING: 'false',
		PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION: 'false',
		PLAYWRIGHT_PREVIEW_DEBUG_ARTIFACTS: 'false',
		PLAYWRIGHT_QA_DOOR_TOKEN: 'door-token-placeholder',
		PLAYWRIGHT_QA_GUEST_INVITE_ID: 'invite-placeholder',
	};
}

function productionEnvironment(): NodeJS.ProcessEnv {
	return {
		PLAYWRIGHT_QA_TARGET: 'production',
		PLAYWRIGHT_BASE_URL: QA_CANARY_PRODUCTION_ORIGIN,
		PLAYWRIGHT_QA_PROD_DOOR_TOKEN: 'prod-door-placeholder',
		PLAYWRIGHT_QA_PROD_GUEST_INVITE_ID: 'prod-invite-placeholder',
	};
}

describe('QA canary environment', () => {
	it('requires an explicit target', () => {
		expect(() => resolveQaCanaryTarget(undefined)).toThrow('PLAYWRIGHT_QA_TARGET');
		expect(() => resolveQaCanaryTarget('local')).toThrow('PLAYWRIGHT_QA_TARGET');
	});

	it('runs Preview read-only with its own door secrets', () => {
		const result = validateQaCanaryEnvironment(previewEnvironment());
		expect(result.target).toBe('preview');
		expect(result.runtime.isPreview).toBe(true);
		expect(result.doorToken).toBe('door-token-placeholder');
		expect(result.guestInviteId).toBe('invite-placeholder');
	});

	it('refuses Preview with a mutation guard on', () => {
		const env = { ...previewEnvironment(), PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION: 'true' };
		expect(() => validateQaCanaryEnvironment(env)).toThrow();
	});

	it('targets only the public Production origin, without Preview credentials', () => {
		const result = validateQaCanaryEnvironment(productionEnvironment());
		expect(result.runtime.baseURL).toBe(QA_CANARY_PRODUCTION_ORIGIN);
		expect(result.runtime.protectionHeaders).toBeUndefined();
		expect(result.doorToken).toBe('prod-door-placeholder');

		for (const baseUrl of ['https://evil.example', `${QA_CANARY_PRODUCTION_ORIGIN}/xv`, '']) {
			const env = { ...productionEnvironment(), PLAYWRIGHT_BASE_URL: baseUrl };
			expect(() => validateQaCanaryEnvironment(env)).toThrow();
		}
	});

	it('never reuses the Preview door secrets for Production', () => {
		const env: NodeJS.ProcessEnv = {
			...productionEnvironment(),
			PLAYWRIGHT_QA_PROD_DOOR_TOKEN: undefined,
			PLAYWRIGHT_QA_DOOR_TOKEN: 'preview-only',
		};
		expect(() => validateQaCanaryEnvironment(env)).toThrow('PLAYWRIGHT_QA_PROD_DOOR_TOKEN');
	});
});

describe('QA canary Production origin', () => {
	it('targets the canonical www host, which answers without the apex 307', () => {
		expect(QA_CANARY_PRODUCTION_ORIGIN).toBe('https://www.celebra-me.com');
	});

	it('keeps the runner origin in sync with the environment check', () => {
		const runner = readFileSync(
			join(process.cwd(), 'scripts/playwright/run-qa-canary.mjs'),
			'utf8',
		);
		expect(runner).toContain(`const PRODUCTION_ORIGIN = '${QA_CANARY_PRODUCTION_ORIGIN}';`);
	});

	it('drops the literal -- that pnpm forwards, so Playwright options such as -g still apply', () => {
		const runner = readFileSync(
			join(process.cwd(), 'scripts/playwright/run-qa-canary.mjs'),
			'utf8',
		);
		expect(runner).toContain("const rest = args.filter((arg) => arg !== '--');");
	});
});

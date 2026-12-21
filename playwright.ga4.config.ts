import { defineConfig, devices } from '@playwright/test';
import baseConfig from './playwright.config';

/**
 * Analytics browser checks (GA4, Pixel and our own events) against a production-mode dev server.
 * Extends `playwright.config.ts` but owns its web server: it never reuses an existing one.
 *
 * Dedicated port for the GA4 production-build regression server. It must not collide with a
 * worktree lane's dev server (4321 Integration, 4326–4332 for lanes F6–F12,
 * 4399 unknown; see `scripts/shared/worktree-lane.ts`) or the 4324 fallback Astro picks when a
 * lane port is busy, because the server below never reuses an existing one.
 */
const GA4_DEV_SERVER_PORT = 4340;
const GA4_BASE_URL = `http://127.0.0.1:${GA4_DEV_SERVER_PORT}`;

/** The fixture server, when the run asks for it, followed by the Astro server. */
const baseServers = [baseConfig.webServer ?? []].flat();
const appServer = baseServers.at(-1);

/** Specs mock these hosts; a request that escapes a mock must still never reach a real account. */
const BLOCKED_ANALYTICS_HOSTS = [
	'*.facebook.com',
	'*.facebook.net',
	'*.google-analytics.com',
	'*.googletagmanager.com',
];

export default defineConfig({
	...baseConfig,
	globalSetup: undefined,
	globalTeardown: undefined,
	testMatch: [
		'**/ga4-browser-regression.spec.ts',
		'**/demo-opening-tracking.spec.ts',
		'**/tracking-chain.spec.ts',
		'**/whatsapp-direct.spec.ts',
	],
	workers: 1,
	reporter: 'list',
	use: {
		baseURL: GA4_BASE_URL,
		trace: 'on-first-retry',
		viewport: { width: 1280, height: 720 },
		launchOptions: {
			args: [
				`--host-resolver-rules=${BLOCKED_ANALYTICS_HOSTS.map((host) => `MAP ${host} ~NOTFOUND`).join(', ')}`,
			],
		},
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
	],
	webServer: [
		...baseServers.slice(0, -1),
		{
			...appServer,
			command: `pnpm dev --host 127.0.0.1 --port ${GA4_DEV_SERVER_PORT}`,
			url: GA4_BASE_URL,
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				...appServer?.env,
				CELEBRA_DEPLOY_ENV: 'production',
				PUBLIC_GA_MEASUREMENT_ID: 'G-TEST',
				// Fake Pixel: the specs read what the page hands to it.
				PUBLIC_META_PIXEL_ID: '000000000000000',
				PUBLIC_META_PIXEL_ENABLED: 'true',
				META_CAPI_DELIVERY_MODE: 'disabled',
				// Fake, non-placeholder number: without one the demos render no WhatsApp link.
				CONTACT_WHATSAPP: '5216681234567',
			},
		},
	],
});

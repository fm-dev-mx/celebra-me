import { expect, test, type Page } from '@playwright/test';
import { PRUEBA_CELEBRA } from '../../../src/lib/invitation/qa-invitations';
import { loadPlaywrightEnvironment } from '../../../scripts/playwright/preview-environment';
import { validateQaCanaryEnvironment } from '../../../scripts/playwright/qa-canary-environment';
import { establishDeploymentProtectionBypass } from './support';

/**
 * Read-only canary of the QA invitation, for Preview and for Production after each release.
 * Every non-GET request to the target origin is aborted before it leaves the browser, so RSVP,
 * door check-in, memories uploads and engagement beacons can never write.
 */
loadPlaywrightEnvironment();
const canary = validateQaCanaryEnvironment();
const invitationPath = `/${PRUEBA_CELEBRA.eventType}/${PRUEBA_CELEBRA.slug}`;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function blockWrites(page: Page, blocked: string[]): Promise<void> {
	if (canary.runtime.protectionHeaders) {
		await establishDeploymentProtectionBypass(page, canary.runtime);
	}
	const origin = new URL(canary.runtime.baseURL).origin;
	// Registered last, so it runs before the Access-header route and can abort.
	await page.route(
		(url) => url.origin === origin,
		async (route) => {
			const request = route.request();
			if (READ_METHODS.has(request.method())) return route.fallback();
			blocked.push(`${request.method()} ${new URL(request.url()).pathname}`);
			return route.abort('blockedbyclient');
		},
	);
}

test.describe(`QA canary · ${canary.target}`, () => {
	let blockedWrites: string[];

	test.beforeEach(async ({ page }) => {
		blockedWrites = [];
		await blockWrites(page, blockedWrites);
	});

	test.afterEach(() => {
		// Writes are expected only as blocked beacons; a blocked RSVP or check-in would mean a click
		// in this spec tried to submit, which it must never do.
		expect(blockedWrites.filter((entry) => /rsvp|check-in|memories/.test(entry))).toEqual([]);
	});

	test('the invitation opens, stays out of indexes and keeps every section', async ({ page }) => {
		const response = await page.goto(invitationPath, { waitUntil: 'domcontentloaded' });
		expect(response?.status()).toBe(200);
		expect(response?.headers()['x-robots-tag'] ?? '').toContain('noindex');
		await expect(page.locator('main')).toBeVisible();
		for (const anchor of ['#rsvp', '#regalos', '#galeria']) {
			await expect(page.locator(anchor).first()).toBeAttached();
		}
	});

	test('a seeded guest sees a personal pass with its door QR', async ({ page }) => {
		const response = await page.goto(
			`${invitationPath}?invite=${encodeURIComponent(canary.guestInviteId)}&skipEnvelope=true`,
			{ waitUntil: 'domcontentloaded' },
		);
		expect(response?.status()).toBe(200);
		const pass = page.locator('[data-door-pass]').first();
		await expect(pass).toBeAttached();
		await page.locator('[data-door-pass-open]').first().click();
		const dialog = page.locator('[data-door-pass-dialog]');
		await expect(dialog).toBeVisible();
		await expect(dialog.locator('svg, img').first()).toBeVisible();
	});

	test('the door link opens the door screen', async ({ page }) => {
		const response = await page.goto(`/puerta/${encodeURIComponent(canary.doorToken)}`, {
			waitUntil: 'domcontentloaded',
		});
		expect(response?.status()).toBe(200);
		expect(new URL(page.url()).pathname).toBe('/puerta');
		await expect(
			page.getByRole('heading', { name: 'Este enlace ya no es válido' }),
		).toHaveCount(0);
	});

	test('the memories space and its challenges open', async ({ page }) => {
		const response = await page.goto(`/r/${PRUEBA_CELEBRA.slug}`, {
			waitUntil: 'domcontentloaded',
		});
		expect(response?.status()).toBe(200);
		await expect(page.locator('main[data-page="memories"]')).toBeVisible();
	});
});

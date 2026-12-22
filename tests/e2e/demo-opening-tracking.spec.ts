import { expect, test, type Page } from '@playwright/test';
import {
	ga4Events,
	interceptTracking,
	pixelEvents,
	rememberConsent,
} from './harness/tracking-network';

const DEMO = '/xv/demo-xv-celestial-blue';

/** The tap event is what a double tap repeats, whatever the reveal of the demo looks like. */
const tapTwice = (page: Page) =>
	page.evaluate(() => {
		for (let tap = 0; tap < 2; tap++) {
			window.dispatchEvent(
				new CustomEvent('envelope:open-requested', { detail: { eventSlug: 'any' } }),
			);
		}
	});

test('a visitor who opens a demo stores one opening in the session of the view', async ({
	page,
}) => {
	const { named } = await interceptTracking(page);
	await rememberConsent(page, { analytics: true, marketing: true });
	await page.goto(DEMO);
	await expect.poll(() => named('demo_viewed').length).toBe(1);
	expect(named('envelope_opened').length).toBe(0);

	await page
		.locator('[data-envelope-open]:visible, [data-editorial-open]:visible')
		.first()
		.click();
	await expect.poll(() => named('envelope_opened').length).toBe(1);
	await tapTwice(page);

	const [view] = named('demo_viewed');
	const opening = named('envelope_opened');
	expect(opening).toHaveLength(1);
	expect(opening[0].sessionId).toBe(view.sessionId);
	expect(opening[0].eventProperties.demo_slug).toBe('demo-xv-celestial-blue');
	expect((await ga4Events(page)).filter((name) => name === 'envelope_open')).toHaveLength(1);
});

test('a demo without its reveal stores the view and no opening', async ({ page }) => {
	const { named } = await interceptTracking(page);
	await rememberConsent(page, { analytics: true, marketing: true });
	await page.goto(`${DEMO}?skipEnvelope=true`);
	await expect.poll(() => named('demo_viewed').length).toBe(1);
	await page.mouse.click(200, 300);
	await page.waitForLoadState('networkidle');

	expect(named('envelope_opened').length).toBe(0);
	expect(await ga4Events(page)).not.toContain('envelope_open');
});

test('a visitor who rejected cookies opens a demo and nothing is sent', async ({ page }) => {
	const { own, thirdParty } = await interceptTracking(page);
	await rememberConsent(page, { analytics: false, marketing: false });
	await page.goto(DEMO);
	await page
		.locator('[data-envelope-open]:visible, [data-editorial-open]:visible')
		.first()
		.click();
	await page.waitForLoadState('networkidle');

	expect(own).toEqual([]);
	expect(thirdParty).toEqual([]);
});

/** Changes the choice through the preferences dialog of the page that is already open. */
async function changeConsent(page: Page, accepted: boolean) {
	await page.evaluate(() => document.dispatchEvent(new Event('open-consent-preferences')));
	for (const purpose of ['analytics', 'marketing']) {
		const checkbox = page.locator(`#consent-pref-${purpose}`);
		if ((await checkbox.isChecked()) !== accepted)
			await page.locator(`#consent-${purpose}-track`).click();
		await expect(checkbox).toBeChecked({ checked: accepted });
	}
	await page.locator('#consent-modal-save').click();
}

const openReveal = (page: Page) =>
	page.locator('[data-envelope-open]:visible, [data-editorial-open]:visible').first().click();

test.describe('first visit, with no cookie decision yet', () => {
	test('accepting and then opening the envelope stores one of each', async ({ page }) => {
		const { own, named } = await interceptTracking(page);
		await page.goto(DEMO);
		await expect(page.locator('#consent-accept')).toBeVisible();
		expect(own).toEqual([]);

		await page.locator('#consent-accept').click();
		await expect.poll(() => named('demo_viewed').length).toBe(1);
		await openReveal(page);
		await expect.poll(() => named('envelope_opened').length).toBe(1);
		await tapTwice(page);
		await page.waitForLoadState('networkidle');

		expect(named('page_viewed')).toHaveLength(1);
		expect(named('demo_viewed')).toHaveLength(1);
		expect(named('envelope_opened')).toHaveLength(1);
		expect(new Set(own.map((event) => event.sessionId)).size).toBe(1);
		const ga4 = await ga4Events(page);
		expect(ga4.filter((name) => name === 'page_view')).toHaveLength(1);
		// One Pixel PageView, with the ID of the stored view so Meta can match the server copy.
		const pixel = await pixelEvents(page);
		expect(pixel.filter((event) => event.name === 'PageView')).toEqual([
			{ name: 'PageView', eventID: named('page_viewed')[0].eventId },
		]);
	});

	test('rejecting stores nothing, even after opening the envelope', async ({ page }) => {
		const { own, thirdParty } = await interceptTracking(page);
		await page.goto(DEMO);
		await expect(page.locator('#consent-accept')).toBeVisible();
		await changeConsent(page, false);
		await openReveal(page);
		await page.waitForLoadState('networkidle');

		expect(own).toEqual([]);
		expect(thirdParty).toEqual([]);
	});

	test('withdrawing and accepting again repeats nothing', async ({ page }) => {
		const { named } = await interceptTracking(page);
		await page.goto(DEMO);
		await page.locator('#consent-accept').click();
		await expect.poll(() => named('demo_viewed').length).toBe(1);
		await openReveal(page);
		await expect.poll(() => named('envelope_opened').length).toBe(1);

		await changeConsent(page, false);
		await changeConsent(page, true);
		await tapTwice(page);
		await page.waitForLoadState('networkidle');
		for (const name of ['page_viewed', 'demo_viewed', 'envelope_opened']) {
			expect(named(name), name).toHaveLength(1);
		}
	});
});

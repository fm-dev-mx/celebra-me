import { expect, test, type Page } from '@playwright/test';
import { ga4Events, interceptTracking, rememberConsent } from './harness/tracking-network';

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

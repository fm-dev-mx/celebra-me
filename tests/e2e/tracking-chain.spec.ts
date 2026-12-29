import { expect, test, type Page } from '@playwright/test';
import {
	ga4Events,
	interceptTracking,
	pixelEvents,
	rememberConsent,
} from './harness/tracking-network';

const DEMO = '/xv/demo-xv-celestial-blue?skipEnvelope=true';

/**
 * Goes to WhatsApp as a visitor does: one tap on the button, which opens the chat at once. The page
 * stays open (the navigation is cancelled), so the test can read what was sent.
 */
async function tapWhatsApp(page: Page) {
	// The floating CTA of a demo is inert until the visitor scrolls; its position is not the subject.
	await page.evaluate(() => {
		const link = document.querySelector<HTMLAnchorElement>(
			'a[data-track-event="whatsapp_contact_clicked"]',
		);
		link?.addEventListener('click', (event) => event.preventDefault(), { once: true });
		link?.click();
	});
}

async function saveConsent(page: Page, consent: { analytics: boolean; marketing: boolean }) {
	for (const purpose of ['analytics', 'marketing'] as const) {
		// The checkbox is visually hidden; a visitor taps its track.
		const checkbox = page.locator(`#consent-pref-${purpose}`);
		if ((await checkbox.isChecked()) !== consent[purpose])
			await page.locator(`#consent-${purpose}-track`).click();
		await expect(checkbox).toBeChecked({ checked: consent[purpose] });
	}
	await page.locator('#consent-modal-save').click();
}

test('a demo visit sends one view and one click per tap, with one ID for the Pixel and our copy', async ({
	page,
}) => {
	const { named } = await interceptTracking(page);
	await rememberConsent(page, { analytics: true, marketing: true });
	await page.goto(DEMO);
	await expect.poll(() => named('demo_viewed').length).toBe(1);
	await tapWhatsApp(page);
	await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(1);
	await expect
		.poll(async () => (await pixelEvents(page)).map(({ name }) => name))
		.toEqual(expect.arrayContaining(['PageView', 'ViewContent', 'Contact']));

	const [view] = named('demo_viewed');
	const [click] = named('whatsapp_contact_clicked');
	expect(click.sessionId).toBe(view.sessionId);
	// Meta removes duplicates only when both copies of an event carry the same ID.
	const pixel = await pixelEvents(page);
	expect(pixel.filter(({ name }) => name === 'ViewContent')).toEqual([
		{ name: 'ViewContent', eventID: view.eventId },
	]);
	expect(pixel.filter(({ name }) => name === 'Contact')).toEqual([
		{ name: 'Contact', eventID: click.eventId },
	]);

	await tapWhatsApp(page);
	await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(2);
	expect(named('demo_viewed')).toHaveLength(1);
});

test('rejecting cookies in the banner sends nothing to any destination', async ({ page }) => {
	const { own, thirdParty } = await interceptTracking(page);
	await page.goto(DEMO);
	await page.locator('#consent-open-preferences').click();
	await page.locator('#consent-reject').click();
	await tapWhatsApp(page);
	await page.reload({ waitUntil: 'networkidle' });
	await tapWhatsApp(page);
	await page.waitForLoadState('networkidle');

	expect(own).toEqual([]);
	expect(thirdParty).toEqual([]);
});

test('accepting only analytics measures without Meta, and withdrawing it stops every send', async ({
	page,
}) => {
	const { own, thirdParty, named } = await interceptTracking(page);
	await page.goto(DEMO);
	await page.locator('#consent-open-preferences').click();
	await saveConsent(page, { analytics: true, marketing: false });
	await tapWhatsApp(page);
	await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(1);
	await expect.poll(() => ga4Events(page)).toContain('contact');
	expect(thirdParty.filter((url) => url.includes('facebook'))).toEqual([]);
	expect(await pixelEvents(page)).toEqual([]);

	await page.goto('/');
	await tapWhatsApp(page);
	await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(2);
	await expect.poll(() => ga4Events(page)).toContain('contact');

	await page.locator('[data-open-consent-preferences]').first().click();
	await saveConsent(page, { analytics: false, marketing: false });
	const stored = own.length;
	const measured = (await ga4Events(page)).length;
	await tapWhatsApp(page);
	await page.waitForLoadState('networkidle');
	expect(await ga4Events(page)).toHaveLength(measured);
	await page.reload({ waitUntil: 'networkidle' });
	await tapWhatsApp(page);
	await page.waitForLoadState('networkidle');

	expect(own).toHaveLength(stored);
	expect(await ga4Events(page)).toEqual([]);
});

test('a real invitation sends nothing, even on a device that accepted every cookie', async ({
	page,
}) => {
	test.skip(
		process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
		'Needs the published invitations of the fixture server.',
	);
	const { own, thirdParty } = await interceptTracking(page);
	await rememberConsent(page, { analytics: true, marketing: true });
	const response = await page.goto('/xv/mia-pintor', { waitUntil: 'networkidle' });
	expect(response?.status()).toBe(200);
	await expect(page.locator('.event-theme-wrapper')).toHaveAttribute(
		'data-content-source',
		'published',
	);
	await page.evaluate(() =>
		window.dispatchEvent(
			new CustomEvent('envelope:open-requested', { detail: { eventSlug: 'mia-pintor' } }),
		),
	);
	await page.waitForLoadState('networkidle');

	expect(own).toEqual([]);
	expect(thirdParty).toEqual([]);
});

test('a referral link gives us the code, and Meta, Google and WhatsApp nothing of it', async ({
	page,
}) => {
	const { thirdParty, named } = await interceptTracking(page);
	// The real Pixel reports the address it finds when it runs, and the page before it.
	await page.route('**/fbevents.js', (route) =>
		route.fulfill({
			contentType: 'application/javascript',
			body: 'window.seenByPixel = [location.href, document.referrer];',
		}),
	);
	const seenByPixel = async () => {
		const seen = await page.waitForFunction(() => Reflect.get(window, 'seenByPixel'));
		return (await seen.jsonValue()) as string[];
	};
	await rememberConsent(page, { analytics: true, marketing: true });
	await page.goto('/?utm_source=ig&ref=ana24');
	expect((await seenByPixel())[0]).toMatch(/\/\?utm_source=ig$/u);
	await expect.poll(() => named('page_viewed')[0]).toMatchObject({ referralCode: 'ANA24' });

	await page.evaluate(() => window.location.assign('/demos'));
	await page.waitForURL('**/demos');
	const [address, previous] = await seenByPixel();
	expect(address).toMatch(/\/demos$/u);
	expect(previous).toMatch(/\/\?utm_source=ig$/u);

	await page.goto('/');
	await tapWhatsApp(page);
	await expect
		.poll(() => named('whatsapp_contact_clicked')[0])
		.toMatchObject({ referralCode: 'ANA24' });
	const message = await page
		.locator('a[href*="wa.me"][href*="Folio"]')
		.first()
		.evaluate((link: HTMLAnchorElement) => new URL(link.href).searchParams.get('text'));
	const folio = message?.match(/\nFolio (CM-[A-Z0-9]{6})$/u)?.[1];
	expect(folio).toBeDefined();
	expect(named('whatsapp_contact_clicked')[0]?.eventProperties).toMatchObject({
		lead_code: folio,
	});
	expect(thirdParty.join('\n')).not.toMatch(/ana24/iu);
});

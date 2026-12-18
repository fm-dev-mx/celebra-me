import { expect, test, type Page } from '@playwright/test';
import { interceptTracking, rememberConsent } from './harness/tracking-network';

/**
 * Direct path to WhatsApp: every WhatsApp button of the landing and of a demo opens the chat at
 * once, with no form in between. The message always carries «Ref.» and, only when the visitor
 * accepted cookies, one «Folio CM-XXXXXX» that a second tap reuses.
 */

const DEMO = '/xv/demo-xv-celestial-blue?skipEnvelope=true';
const FOLIO = /Folio (CM-[A-Z0-9]{6})/;

/** Taps a WhatsApp button the way a visitor does, keeps the page open and returns the final message. */
async function tap(page: Page, selector: string): Promise<string> {
	return page.evaluate((query) => {
		const link = document.querySelector<HTMLAnchorElement>(query);
		if (!link) throw new Error(`No WhatsApp button for ${query}`);
		link.addEventListener('click', (event) => event.preventDefault(), { once: true });
		link.click();
		return new URL(link.href).searchParams.get('text') ?? '';
	}, selector);
}

const LANDING_CTA = 'a.whatsapp-button[data-track-event="whatsapp_contact_clicked"]';
const DEMO_CTA = 'a[data-demo-slug][data-track-event="whatsapp_contact_clicked"]';

test.describe('direct WhatsApp path', () => {
	test('the landing opens WhatsApp directly, with Ref. and one folio for two taps', async ({
		page,
	}) => {
		const { named } = await interceptTracking(page);
		await rememberConsent(page, { analytics: true, marketing: true });
		await page.goto('/');
		await expect(page.locator('[data-lead-capture-dialog]')).toHaveCount(0);
		await expect(page.locator('[data-lead-capture]')).toHaveCount(0);

		const first = await tap(page, LANDING_CTA);
		const second = await tap(page, LANDING_CTA);

		expect(first).toContain('Ref.');
		expect(first).toMatch(FOLIO);
		expect(second.match(FOLIO)?.[1]).toBe(first.match(FOLIO)?.[1]);
		await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(2);
		await expect(page.locator('[data-lead-capture-dialog]')).toHaveCount(0);
	});

	test('a demo keeps its message and gets the folio', async ({ page }) => {
		const { named } = await interceptTracking(page);
		await rememberConsent(page, { analytics: true, marketing: true });
		await page.goto(DEMO);
		await expect(page.locator('[data-preserve-message]')).toHaveCount(0);

		const text = await tap(page, DEMO_CTA);

		expect(text).toContain('Ref.');
		expect(text).toMatch(FOLIO);
		await expect.poll(() => named('whatsapp_contact_clicked').length).toBe(1);
		const [click] = named('whatsapp_contact_clicked');
		expect(click.eventProperties).toMatchObject({ lead_code: text.match(FOLIO)?.[1] });
	});

	test('without cookies the chat opens with Ref. only and nothing is sent', async ({ page }) => {
		const { own, thirdParty } = await interceptTracking(page);
		await page.goto(DEMO);
		await page.locator('#consent-open-preferences').click();
		await page.locator('#consent-reject').click();

		const text = await tap(page, DEMO_CTA);
		await page.waitForLoadState('networkidle');

		expect(text).toContain('Ref.');
		expect(text).not.toMatch(FOLIO);
		expect(own).toEqual([]);
		expect(thirdParty).toEqual([]);
	});

	test('the chat link works when measurement fails', async ({ page }) => {
		await page.route('**/api/tracking/**', (route) => route.abort());
		await rememberConsent(page, { analytics: true, marketing: true });
		await page.goto('/');

		const text = await tap(page, LANDING_CTA);

		expect(text).toContain('Ref.');
	});
});

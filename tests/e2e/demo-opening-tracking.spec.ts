import { expect, test, type Page } from '@playwright/test';

const DEMO = '/xv/demo-xv-celestial-blue';

interface StoredEvent {
	eventName: string;
	sessionId: string;
	eventProperties: Record<string, unknown>;
}

/** Answers every analytics destination locally: nothing reaches Google, Meta or the database. */
async function mockTracking(page: Page, consent: { analytics: boolean; marketing: boolean }) {
	const stored: StoredEvent[] = [];
	await page.route('**/api/tracking/events', async (route) => {
		stored.push(route.request().postDataJSON() as StoredEvent);
		await route.fulfill({ status: 202, json: { accepted: true } });
	});
	await page.route(
		/googletagmanager\.com|google-analytics\.com|connect\.facebook\.net|facebook\.com\/tr/,
		(route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
	);
	await page.addInitScript((choice) => {
		localStorage.setItem(
			'cm_consent',
			JSON.stringify({ necessary: true, ...choice, updatedAt: new Date().toISOString() }),
		);
	}, consent);
	const count = (name: string) => stored.filter((event) => event.eventName === name).length;
	return { stored, count };
}

/** Commands the page queued for GA4: `gtag('event', name, …)`. */
const ga4Events = (page: Page, name: string) =>
	page.evaluate(
		(eventName) =>
			(window.dataLayer as unknown as Array<Record<number, unknown>>).filter(
				(entry) => entry[0] === 'event' && entry[1] === eventName,
			).length,
		name,
	);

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
	const { stored, count } = await mockTracking(page, { analytics: true, marketing: true });
	await page.goto(DEMO);
	await expect.poll(() => count('demo_viewed')).toBe(1);
	expect(count('envelope_opened')).toBe(0);

	await page
		.locator('[data-envelope-open]:visible, [data-editorial-open]:visible')
		.first()
		.click();
	await expect.poll(() => count('envelope_opened')).toBe(1);
	await tapTwice(page);

	const view = stored.find((event) => event.eventName === 'demo_viewed');
	const opening = stored.filter((event) => event.eventName === 'envelope_opened');
	expect(opening).toHaveLength(1);
	expect(opening[0].sessionId).toBe(view?.sessionId);
	expect(opening[0].eventProperties.demo_slug).toBe('demo-xv-celestial-blue');
	expect(await ga4Events(page, 'envelope_open')).toBe(1);
});

test('a demo without its reveal stores the view and no opening', async ({ page }) => {
	const { count } = await mockTracking(page, { analytics: true, marketing: true });
	await page.goto(`${DEMO}?skipEnvelope=true`);
	await expect.poll(() => count('demo_viewed')).toBe(1);
	await page.mouse.click(200, 300);
	await page.waitForLoadState('networkidle');

	expect(count('envelope_opened')).toBe(0);
	expect(await ga4Events(page, 'envelope_open')).toBe(0);
});

test('a visitor who rejected cookies opens a demo and nothing is sent', async ({ page }) => {
	const { stored } = await mockTracking(page, { analytics: false, marketing: false });
	await page.goto(DEMO);
	await page
		.locator('[data-envelope-open]:visible, [data-editorial-open]:visible')
		.first()
		.click();
	await page.waitForLoadState('networkidle');

	expect(stored).toEqual([]);
});

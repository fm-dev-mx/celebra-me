import type { Page } from '@playwright/test';

export interface StoredEvent {
	eventId: string;
	eventName: string;
	sessionId: string;
	eventProperties: Record<string, unknown>;
}

/**
 * Answers every analytics destination inside the browser: nothing reaches Google, Meta or the
 * database. `own` holds what the page posted to the first-party API and `thirdParty` every URL it
 * requested from Google or Meta.
 */
export async function interceptTracking(page: Page) {
	const own: StoredEvent[] = [];
	const thirdParty: string[] = [];
	await page.route('**/api/tracking/**', async (route) => {
		if (route.request().url().endsWith('/api/tracking/events')) {
			own.push(route.request().postDataJSON() as StoredEvent);
		}
		await route.fulfill({ status: 202, json: { accepted: true } });
	});
	await page.route(
		(url) =>
			/(?:^|\.)(?:googletagmanager\.com|google-analytics\.com|facebook\.net|facebook\.com)$/u.test(
				url.hostname,
			),
		async (route) => {
			thirdParty.push(route.request().url());
			await route.fulfill({ contentType: 'application/javascript', body: '' });
		},
	);
	const named = (name: string) => own.filter((event) => event.eventName === name);
	return { own, thirdParty, named };
}

/** A visitor who already decided about cookies on an earlier page. */
export function rememberConsent(page: Page, consent: { analytics: boolean; marketing: boolean }) {
	return page.addInitScript((choice) => {
		localStorage.setItem(
			'cm_consent',
			JSON.stringify({ necessary: true, ...choice, updatedAt: new Date().toISOString() }),
		);
	}, consent);
}

/** Commands the page gave to GA4: `gtag('event', name, …)`. */
export function ga4Events(page: Page): Promise<string[]> {
	return page.evaluate(() =>
		Array.from((window.dataLayer ?? []) as ArrayLike<Record<number, unknown>>)
			.filter((command) => command[0] === 'event')
			.map((command) => String(command[1])),
	);
}

/** Events the page gave to the Pixel: `fbq('track' | 'trackCustom', name, …, { eventID })`. */
export function pixelEvents(page: Page): Promise<Array<{ name: string; eventID?: string }>> {
	return page.evaluate(() =>
		((window.fbq?.queue ?? []) as unknown[][])
			.filter(([method]) => method === 'track' || method === 'trackCustom')
			.map(([, name, , options]) => ({
				name: String(name),
				eventID: (options as { eventID?: string } | undefined)?.eventID,
			})),
	);
}

jest.mock('@/lib/tracking/ga4-forwarder', () => ({ initGA4: jest.fn(), forwardToGA4: jest.fn() }));
jest.mock('@/lib/tracking/meta-pixel', () => ({
	initMetaPixel: jest.fn(),
	forwardToMetaPixel: jest.fn(),
}));
jest.mock('@/lib/tracking/consent-client', () => ({
	VISITOR_STORAGE_KEY: 'cm_visitor_id',
	readConsent: jest.fn(),
	subscribeConsentChange: jest.fn(),
}));
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConsent, subscribeConsentChange } from '@/lib/tracking/consent-client';
import { forwardToGA4, initGA4 } from '@/lib/tracking/ga4-forwarder';
import { initMetaPixel } from '@/lib/tracking/meta-pixel';
import { initCommercialTracking } from '@/lib/tracking/client';
import { hasUnsafeEventProperties } from '@/lib/tracking/event-contract';
import { DEMO_INVITATIONS } from '@/invitations/demos';

const consent = jest.mocked(readConsent);
const fetchMock = jest.fn(async () => ({ ok: true }));
const grant = (analytics: boolean, marketing: boolean) =>
	consent.mockReturnValue({
		necessary: true,
		analytics,
		marketing,
		updatedAt: '2026-09-25T00:00:00Z',
	});
/** What the banner does: store the choice, then notify every observer of the open page. */
const choose = (analytics: boolean, marketing: boolean) => {
	grant(analytics, marketing);
	for (const [listener] of jest.mocked(subscribeConsentChange).mock.calls) {
		listener(readConsent());
	}
};
const names = () => payloads().map((p) => p.eventName);
const payloads = () =>
	fetchMock.mock.calls.map((args) =>
		JSON.parse(String((args as unknown as [string, RequestInit])[1].body)),
	);
beforeEach(() => {
	jest.clearAllMocks();
	document.body.replaceWith(document.createElement('body'));
	document.body.dataset.trackingRouteClass = 'demo';
	document.body.innerHTML =
		'<a href="https://wa.me/123?text=Exact%20style" data-track-event="whatsapp_contact_clicked" data-demo-slug="demo-xv-celestial-blue" data-track-cta="demo_quote_gallery">Cotizar</a>';
	Object.defineProperty(document, 'readyState', { configurable: true, value: 'complete' });
	window.history.replaceState({}, '', '/xv/demo-xv-celestial-blue');
	localStorage.clear();
	sessionStorage.clear();
	Reflect.set(globalThis, 'fetch', fetchMock);
	grant(true, true);
});
// A page opens once; here every test shares one window. The listener leaves only after an accepted
// send, so give the ones a test left unused an accepted opening.
afterEach(() => {
	document.cookie = 'cm_ignore_tracking=; max-age=0; path=/';
	document.body.dataset.trackingRouteClass = 'demo';
	grant(true, true);
	window.dispatchEvent(new CustomEvent('envelope:open-requested'));
	Reflect.set(window, 'dataLayer', []);
});
it('emits one view per navigation and one event per activation after repeated initialization', () => {
	initCommercialTracking();
	initCommercialTracking();
	const link = document.querySelector('a')!;
	link.addEventListener('click', (e) => e.preventDefault());
	link.click();
	link.click();
	// The demo's own message stays and one folio is added, the same on a second tap.
	const text = new URL(link.href).searchParams.get('text') ?? '';
	expect(text).toMatch(/^Exact style\nFolio CM-[A-Z0-9]{6}$/);
	expect(payloads().filter((p) => p.eventName === 'demo_viewed')).toHaveLength(1);
	expect(payloads().filter((p) => p.eventName === 'whatsapp_contact_clicked')).toHaveLength(2);
	expect(payloads().filter((p) => p.eventName === 'cta_clicked')).toHaveLength(0);
	expect(payloads().every((p) => p.eventId === p.eventProperties.event_id)).toBe(true);
});
it('keeps the internal demo identity when viewing a short catalog alias', () => {
	window.history.replaceState({}, '', '/brisa');
	initCommercialTracking();
	expect(payloads().find((p) => p.eventName === 'demo_viewed')?.eventProperties).toMatchObject({
		demo_slug: 'demo-brisa',
		event_type: 'boda',
		content_name: 'demo-brisa',
	});
});
it.each(
	DEMO_INVITATIONS.map((demo) => [
		demo.slug,
		`/${demo.routeSlug}`,
		`/${demo.eventType}/${demo.slug}`,
	]),
)('reports %s under one demo_slug from its alias and its long route', (slug, alias, longRoute) => {
	for (const path of [alias, longRoute]) {
		document.body.removeAttribute('data-commercial-tracking-bound');
		window.history.replaceState({}, '', path);
		initCommercialTracking();
	}
	expect(
		payloads()
			.filter((p) => p.eventName === 'demo_viewed')
			.map((p) => p.eventProperties.demo_slug),
	).toEqual([slug, slug]);
});
it('registers one view of the open page on acceptance and none of the earlier taps', () => {
	grant(false, false);
	initCommercialTracking();
	const link = document.querySelector('a')!;
	link.addEventListener('click', (e) => e.preventDefault());
	link.click();
	expect(fetchMock).not.toHaveBeenCalled();
	expect(localStorage.length).toBe(0);
	expect(sessionStorage.length).toBe(0);

	choose(true, false);
	expect(names()).toEqual(['page_viewed', 'demo_viewed']);
	expect(payloads()[1].eventProperties).toMatchObject({ demo_slug: 'demo-xv-celestial-blue' });

	link.click();
	expect(names()).toEqual(['page_viewed', 'demo_viewed', 'whatsapp_contact_clicked']);
	expect(payloads()[2].metaAttribution).toBeUndefined();
	expect(new Set(payloads().map((p) => p.sessionId)).size).toBe(1);

	choose(false, false);
	link.click();
	expect(fetchMock).toHaveBeenCalledTimes(3);
});
it('sends the view once per load however often the choice changes', () => {
	grant(false, false);
	initCommercialTracking();
	choose(false, false);
	expect(fetchMock).not.toHaveBeenCalled();
	choose(true, false);
	choose(true, true);
	choose(false, false);
	choose(true, true);
	expect(names()).toEqual(['page_viewed', 'demo_viewed']);
});
it('does not repeat the view of a page that loaded with consent', () => {
	initCommercialTracking();
	choose(false, false);
	choose(true, true);
	expect(names()).toEqual(['page_viewed', 'demo_viewed']);
});
it('subscribes after GA4 and the Pixel, so both are loading when the late view is sent', () => {
	initCommercialTracking();
	const [subscribed] = jest.mocked(subscribeConsentChange).mock.invocationCallOrder;
	expect(jest.mocked(initGA4).mock.invocationCallOrder[0]).toBeLessThan(subscribed);
	expect(jest.mocked(initMetaPixel).mock.invocationCallOrder[0]).toBeLessThan(subscribed);
});
it('accepts digit-heavy UUIDs while still rejecting phone numbers in properties', () => {
	expect(hasUnsafeEventProperties({ event_id: '11111111-1111-4111-8111-111111111111' })).toBe(
		false,
	);
	expect(hasUnsafeEventProperties({ event_id: '+521234567890' })).toBe(true);
});
it('sends the first envelope opening once to GA4 and to first-party storage', () => {
	initCommercialTracking();
	const open = () =>
		window.dispatchEvent(
			new CustomEvent('envelope:open-requested', {
				detail: { eventSlug: 'demo-xv-celestial-blue' },
			}),
		);
	open();
	open();
	const layer = (window as unknown as { dataLayer: Array<Record<string, unknown>> }).dataLayer;
	const opened = layer.filter((entry) => entry.event === 'envelope_opened');
	expect(opened).toHaveLength(1);
	expect(opened[0]).toMatchObject({
		demo_slug: 'demo-xv-celestial-blue',
		event_type: 'xv',
		is_demo: true,
	});
	expect(jest.mocked(forwardToGA4)).toHaveBeenCalledWith(
		'envelope_opened',
		expect.objectContaining({ demo_slug: 'demo-xv-celestial-blue' }),
	);
	const stored = payloads().filter((p) => p.eventName === 'envelope_opened');
	expect(stored).toHaveLength(1);
	expect(stored[0]).toMatchObject({
		sessionId: payloads().find((p) => p.eventName === 'demo_viewed')?.sessionId,
		eventProperties: { demo_slug: 'demo-xv-celestial-blue', event_type: 'xv', is_demo: true },
	});
});
const openEnvelope = () =>
	window.dispatchEvent(
		new CustomEvent('envelope:open-requested', { detail: { eventSlug: 'content-slug' } }),
	);
const openings = () => payloads().filter((p) => p.eventName === 'envelope_opened');
it.each([
	['/brisa', 'demo-brisa', 'boda'],
	['/boda/demo-brisa', 'demo-brisa', 'boda'],
])('names the opening of %s by the same demo as its view', (path, demoSlug, eventType) => {
	window.history.replaceState({}, '', path);
	initCommercialTracking();
	openEnvelope();

	const view = payloads().find((p) => p.eventName === 'demo_viewed');
	expect(view.eventProperties).toMatchObject({ demo_slug: demoSlug, event_type: eventType });
	expect(openings().map((p) => p.eventProperties)).toEqual([
		expect.objectContaining({ demo_slug: demoSlug, event_type: eventType }),
	]);
});
it('sends no opening from an opted-out device or a page that is not a demo', () => {
	document.cookie = 'cm_ignore_tracking=true; path=/';
	initCommercialTracking();
	openEnvelope();
	document.cookie = 'cm_ignore_tracking=; max-age=0; path=/';
	expect(fetchMock).not.toHaveBeenCalled();

	document.body.dataset.trackingRouteClass = 'real_invitation';
	initCommercialTracking();
	openEnvelope();
	delete document.body.dataset.commercialTrackingBound;
	delete document.body.dataset.trackingRouteClass;
	initCommercialTracking();
	openEnvelope();
	expect(openings()).toEqual([]);
});
it('counts the opening after acceptance once, and never the one before it', () => {
	grant(false, false);
	initCommercialTracking();
	openEnvelope();
	choose(true, true);
	expect(names()).toEqual(['page_viewed', 'demo_viewed']);

	openEnvelope();
	openEnvelope();
	expect(openings()).toHaveLength(1);
});
it('neither stores nor forwards an envelope opening without consent', () => {
	grant(false, false);
	initCommercialTracking();
	window.dispatchEvent(
		new CustomEvent('envelope:open-requested', {
			detail: { eventSlug: 'demo-xv-celestial-blue' },
		}),
	);
	expect(fetchMock).not.toHaveBeenCalled();
	expect(jest.mocked(forwardToGA4)).not.toHaveBeenCalled();
});
it('carries the ad UTMs of the landing to the demo view and the WhatsApp click of one session', () => {
	document.body.dataset.trackingRouteClass = 'commercial';
	window.history.replaceState(
		{},
		'',
		'/?utm_source=facebook&utm_medium=paid&utm_campaign=xv_julio&utm_content=video_a&utm_term=xv',
	);
	initCommercialTracking();

	document.body.replaceWith(document.createElement('body'));
	document.body.dataset.trackingRouteClass = 'demo';
	document.body.innerHTML =
		'<a href="https://wa.me/123" data-track-event="whatsapp_contact_clicked">Cotizar</a>';
	window.history.replaceState({}, '', '/xv/demo-xv-celestial-blue');
	initCommercialTracking();
	const link = document.querySelector('a')!;
	link.addEventListener('click', (e) => e.preventDefault());
	link.click();

	const journey = payloads().filter((p) =>
		['page_viewed', 'demo_viewed', 'whatsapp_contact_clicked'].includes(p.eventName),
	);
	expect(new Set(journey.map((p) => p.eventName)).size).toBe(3);
	expect(new Set(journey.map((p) => p.sessionId)).size).toBe(1);
	for (const payload of journey) {
		expect(payload).toMatchObject({
			source: 'facebook',
			medium: 'paid',
			campaign: 'xv_julio',
			utmContent: 'video_a',
			utmTerm: 'xv',
		});
	}
});
it('keeps the session UTMs when a later link has none or only unexpanded macros', () => {
	const visit = (search: string) => {
		document.body.replaceWith(document.createElement('body'));
		document.body.dataset.trackingRouteClass = 'commercial';
		window.history.replaceState({}, '', `/${search}`);
		initCommercialTracking();
		return payloads()
			.filter((p) => p.eventName === 'page_viewed')
			.at(-1);
	};
	const ad = { source: 'facebook', campaign: 'xv julio & más', utmContent: 'vídeo_ñ' };
	const tagged = new URLSearchParams({
		utm_source: ad.source,
		utm_campaign: ad.campaign,
		utm_content: ad.utmContent,
	});

	expect(visit(`?${tagged}`)).toMatchObject(ad);
	expect(visit('')).toMatchObject(ad);
	expect(visit('?utm_campaign=%7B%7Bcampaign.name%7D%7D&utm_content={{ad.id}}')).toMatchObject(
		ad,
	);
});
it('never reports an unexpanded macro as an ad', () => {
	window.history.replaceState({}, '', '/brisa?utm_source=facebook&utm_content={{ad.id}}');
	initCommercialTracking();

	const view = payloads().find((p) => p.eventName === 'demo_viewed');
	expect(view.source).toBe('facebook');
	expect(view.utmContent).toBeUndefined();
});
it('names every demo-opening card by the demo it opens', () => {
	const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
	const demos = read('src/components/home/LandingDemos.astro');
	expect(demos).toContain("'data-track-cta': `demo_open_${demo.slug}`");
	expect(demos).not.toMatch(/showroom_(preview|view_demo)_/);
});

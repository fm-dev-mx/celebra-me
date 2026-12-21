jest.mock('@/lib/tracking/ga4-forwarder', () => ({
	initGA4: jest.fn(),
	forwardToGA4: jest.fn(),
}));

jest.mock('@/lib/tracking/meta-pixel', () => ({
	initMetaPixel: jest.fn(),
	forwardToMetaPixel: jest.fn(),
}));

jest.mock('@/lib/tracking/consent-client', () => ({
	VISITOR_STORAGE_KEY: 'cm_visitor_id',
	readConsent: jest.fn(() => ({
		necessary: true as const,
		analytics: true,
		marketing: true,
		updatedAt: '2026-07-07T00:00:00.000Z',
	})),
}));

import { MockIntersectionObserver } from '../helpers/intersection-observer';
import { initCommercialTracking } from '@/lib/tracking/client';
import { readConsent } from '@/lib/tracking/consent-client';
import {
	buildGeneralMessage,
	getGeneralPromoCode,
	PROMO_SCHEDULE,
} from '@/data/promo-campaign.data';

const QUOTE_CAMPAIGN = PROMO_SCHEDULE[0] ?? null;

function flushPromises(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

function getTrackedPayloads(fetchMock: jest.Mock): Array<Record<string, unknown>> {
	return fetchMock.mock.calls.map((call) => {
		const init = call[1] as RequestInit | undefined;
		return JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
	});
}

describe('initCommercialTracking package views', () => {
	const fetchMock = jest.fn(() => Promise.resolve({ ok: true }));

	beforeEach(() => {
		jest.clearAllMocks();
		document.body.replaceWith(document.createElement('body'));
		MockIntersectionObserver.instances = [];
		window.history.replaceState({}, '', '/?fbclid=Click-123');
		document.body.innerHTML = `
			<section data-track-section="pricing">
				<article
					data-track-package-view
					data-package-id="premium"
					data-package-name="Premium"
					data-source-area="pricing"
				></article>
			</section>
		`;
		document.body.dataset.trackingRouteClass = 'commercial';
		Object.defineProperty(document, 'readyState', {
			configurable: true,
			value: 'complete',
		});
		Reflect.set(window, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'fetch', fetchMock);
		window.localStorage.clear();
		window.sessionStorage.clear();
	});

	it('attributes a return visit without adopting its lead code as the new session identity', async () => {
		window.history.replaceState({}, '', '/?lead_code=CM-ABC234&utm_source=whatsapp');
		initCommercialTracking();
		await flushPromises();
		const page = getTrackedPayloads(fetchMock).find(
			(payload) => payload.eventName === 'page_viewed',
		);
		expect(page?.eventProperties).toMatchObject({ lead_code: 'CM-ABC234' });
		expect(sessionStorage.getItem('cm_whatsapp_lead_code')).not.toBe('CM-ABC234');
		expect(window.dataLayer).not.toEqual(
			expect.arrayContaining([expect.objectContaining({ lead_code: 'CM-ABC234' })]),
		);
	});

	it('ignores invalid return-link codes', async () => {
		window.history.replaceState({}, '', '/?lead_code=invalid');
		initCommercialTracking();
		await flushPromises();
		const page = getTrackedPayloads(fetchMock).find(
			(payload) => payload.eventName === 'page_viewed',
		);
		expect(page?.eventProperties).not.toHaveProperty('lead_code');
	});

	it('sends Meta attribution as top-level payload data on commercial routes', async () => {
		Object.defineProperty(document, 'cookie', {
			configurable: true,
			value: '_fbp=fb.1.1710000000000.1234567890; _fbc=fb.1.1710000000000.Click-123',
		});

		initCommercialTracking();
		await flushPromises();

		const pageView = getTrackedPayloads(fetchMock).find(
			(payload) => payload.eventName === 'page_viewed',
		);
		expect(pageView).toEqual(
			expect.objectContaining({
				metaAttribution: {
					fbp: 'fb.1.1710000000000.1234567890',
					fbc: 'fb.1.1710000000000.Click-123',
					fbclid: 'Click-123',
				},
				eventProperties: expect.objectContaining({
					page_type: 'commercial',
					event_id: expect.any(String),
				}),
			}),
		);
		expect(pageView?.eventProperties).not.toHaveProperty('fbp');
		expect(pageView?.eventProperties).not.toHaveProperty('fbc');
		expect(pageView?.eventProperties).not.toHaveProperty('fbclid');
	});

	it('tracks package_viewed once with pricing metadata when a package card enters view', async () => {
		initCommercialTracking();

		const packageCard = document.querySelector('[data-track-package-view]');
		expect(packageCard).not.toBeNull();

		const packageObserver = MockIntersectionObserver.instances.find((observer) =>
			packageCard ? observer.observed.has(packageCard) : false,
		);
		expect(packageObserver).toBeDefined();

		packageObserver?.trigger(packageCard as Element, 0.6);
		await flushPromises();

		const payloads = getTrackedPayloads(fetchMock);
		expect(payloads).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					eventName: 'package_viewed',
					eventProperties: expect.objectContaining({
						package_id: 'premium',
						package_name: 'Premium',
						content_name: 'Premium',
						content_category: 'package',
						source_area: 'pricing',
					}),
				}),
			]),
		);
	});

	it('does not emit duplicate package_viewed events for the same card', async () => {
		initCommercialTracking();

		const packageCard = document.querySelector('[data-track-package-view]') as Element;
		const packageObserver = MockIntersectionObserver.instances.find((observer) =>
			observer.observed.has(packageCard),
		);

		packageObserver?.trigger(packageCard, 0.6);
		packageObserver?.trigger(packageCard, 0.8);
		await flushPromises();

		const packageEvents = getTrackedPayloads(fetchMock).filter(
			(payload) => payload.eventName === 'package_viewed',
		);

		expect(packageEvents).toHaveLength(1);
	});

	it('remembers viewed packages for the session so a reload sends no second package_viewed', async () => {
		initCommercialTracking();
		const packageCard = document.querySelector('[data-track-package-view]') as Element;
		MockIntersectionObserver.instances
			.find((observer) => observer.observed.has(packageCard))
			?.trigger(packageCard, 0.6);
		await flushPromises();
		expect(JSON.parse(window.sessionStorage.getItem('cm_package_views') ?? '[]')).toEqual([
			'premium',
		]);
		const firstVisitViews = getTrackedPayloads(fetchMock).filter(
			(payload) => payload.eventName === 'package_viewed',
		);
		expect(firstVisitViews).toHaveLength(1);

		fetchMock.mockClear();
		MockIntersectionObserver.instances = [];
		delete document.body.dataset.commercialTrackingBound;
		initCommercialTracking();
		const reloadedObserver = MockIntersectionObserver.instances.find((observer) =>
			observer.observed.has(packageCard),
		);
		reloadedObserver?.trigger(packageCard, 0.6);
		await flushPromises();

		expect(reloadedObserver).toBeDefined();
		expect(
			getTrackedPayloads(fetchMock).filter(
				(payload) => payload.eventName === 'package_viewed',
			),
		).toHaveLength(0);
	});

	it('does not remember a package whose view was dropped for lack of consent', async () => {
		const grantedConsent = (readConsent as jest.Mock).getMockImplementation();
		(readConsent as jest.Mock).mockImplementation(() => ({
			necessary: true as const,
			analytics: false,
			marketing: false,
			updatedAt: '2026-07-07T00:00:00.000Z',
		}));
		try {
			initCommercialTracking();
			const packageCard = document.querySelector('[data-track-package-view]') as Element;
			const packageObserver = MockIntersectionObserver.instances.find((observer) =>
				observer.observed.has(packageCard),
			);
			packageObserver?.trigger(packageCard, 0.6);
			await flushPromises();

			expect(fetchMock).not.toHaveBeenCalled();
			expect(window.sessionStorage.getItem('cm_package_views')).toBeNull();

			(readConsent as jest.Mock).mockImplementation(grantedConsent);
			packageObserver?.trigger(packageCard, 0.6);
			await flushPromises();

			expect(
				getTrackedPayloads(fetchMock).filter(
					(payload) => payload.eventName === 'package_viewed',
				),
			).toHaveLength(1);
			expect(JSON.parse(window.sessionStorage.getItem('cm_package_views') ?? '[]')).toEqual([
				'premium',
			]);
		} finally {
			(readConsent as jest.Mock).mockImplementation(grantedConsent);
		}
	});

	it('still tracks the package when the stored session list is corrupt', async () => {
		window.sessionStorage.setItem('cm_package_views', '{not json');
		initCommercialTracking();
		const packageCard = document.querySelector('[data-track-package-view]') as Element;
		MockIntersectionObserver.instances
			.find((observer) => observer.observed.has(packageCard))
			?.trigger(packageCard, 0.6);
		await flushPromises();

		expect(
			getTrackedPayloads(fetchMock).filter(
				(payload) => payload.eventName === 'package_viewed',
			),
		).toHaveLength(1);
	});
});

/* ================================================================
 * WhatsApp lead identity [T1, T2]
 *
 * - [T1] Canonical CM-XXXXXX lead_code is embedded in the WhatsApp URL.
 *        A separate price-suffix folio (CM-NNN-XXXX) must NOT appear.
 * - [T2] Repeated clicks within the same session reuse the same lead_code
 *        from sessionStorage - no new code per click.
 * ================================================================ */

describe('WhatsApp lead identity [T1, T2]', () => {
	const fetchMock = jest.fn(() => Promise.resolve({ ok: true }));

	beforeEach(() => {
		jest.clearAllMocks();
		document.body.replaceWith(document.createElement('body'));
		MockIntersectionObserver.instances = [];
		window.history.replaceState({}, '', '/');
		document.body.innerHTML = `
			<a
				href="https://wa.me/521234567890?text=${encodeURIComponent(buildGeneralMessage(QUOTE_CAMPAIGN))}"
				data-track-event="whatsapp_contact_clicked"
				data-track-cta="hero_whatsapp"
				data-promo-code="${getGeneralPromoCode(QUOTE_CAMPAIGN)}"
			>WhatsApp</a>
		`;
		document.body.dataset.trackingRouteClass = 'commercial';
		Object.defineProperty(document, 'readyState', {
			configurable: true,
			value: 'complete',
		});
		Reflect.set(window, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'fetch', fetchMock);
		window.localStorage.clear();
		window.sessionStorage.clear();
	});

	it('[T1] WhatsApp URL contains canonical CM-XXXXXX lead_code (not a price-suffix folio)', async () => {
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		expect(anchor).not.toBeNull();
		// Prevent jsdom from attempting external URL navigation (not supported).
		anchor.addEventListener('click', (e) => e.preventDefault(), { once: true });
		anchor.click();
		await flushPromises();
		// CM-XXXXXX: 6 alphanumeric chars after the dash.
		const canonicalCodePattern = /CM-[A-Z0-9]{6}(?!\w)/i;
		expect(anchor.href).toMatch(canonicalCodePattern);
		// Price-suffix folio (CM-NNN-XXXX) must NOT appear.
		const priceSuffixFolioPattern = /CM-\d{3}-[A-Z0-9]+/i;
		expect(anchor.href).not.toMatch(priceSuffixFolioPattern);
	});

	it('[T1b] keeps the CTA message verbatim and appends exactly one folio line', async () => {
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		anchor.addEventListener('click', (e) => e.preventDefault());
		anchor.click();
		await flushPromises();
		anchor.click();
		await flushPromises();

		const message = new URL(anchor.href).searchParams.get('text') ?? '';
		const [firstLine, folioLine, ...rest] = message.split('\n');
		expect(firstLine).toBe(buildGeneralMessage(QUOTE_CAMPAIGN));
		expect(folioLine).toMatch(/^Folio CM-[A-Z0-9]{6}$/);
		expect(rest).toEqual([]);
		expect(message).not.toContain('Cupón');
	});

	it('[T2] repeated WhatsApp clicks within the same session reuse the same lead_code', async () => {
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		const extractLeadCode = (href: string): string | null => {
			const url = new URL(href);
			const text = url.searchParams.get('text') ?? '';
			const match = /CM-[A-Z0-9]{6}(?!\w)/i.exec(text);
			return match ? match[0].toUpperCase() : null;
		};
		// Prevent jsdom navigation on each click.
		anchor.addEventListener('click', (e) => e.preventDefault());
		anchor.click();
		await flushPromises();
		const firstLeadCode = extractLeadCode(anchor.href);
		expect(firstLeadCode).not.toBeNull();
		anchor.click();
		await flushPromises();
		const secondLeadCode = extractLeadCode(anchor.href);
		expect(secondLeadCode).toBe(firstLeadCode);
	});

	it('[T2b] clearing sessionStorage generates a fresh lead_code for the next click', async () => {
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		// Prevent jsdom navigation.
		anchor.addEventListener('click', (e) => e.preventDefault());
		// First click stores the lead code in sessionStorage.
		anchor.click();
		await flushPromises();
		const firstCode = window.sessionStorage.getItem('cm_whatsapp_lead_code');
		expect(firstCode).toMatch(/CM-[A-Z0-9]{6}/i);
		// Simulate new session by clearing storage.
		window.sessionStorage.clear();
		// Second click generates and stores a new code.
		anchor.click();
		await flushPromises();
		const secondCode = window.sessionStorage.getItem('cm_whatsapp_lead_code');
		expect(secondCode).toMatch(/CM-[A-Z0-9]{6}/i);
		// New session generates a different code (probabilistically guaranteed by randomness).
		expect(secondCode).not.toBe(firstCode);
	});
});

/* ================================================================
 * Navigation-safe Meta Pixel dispatch [T10]
 *
 * Verifies:
 * - forwardToMetaPixel is called before fetch resolves for
 *   WhatsApp clicks.
 * - Invalid cached lead codes are discarded and replaced.
 * - The first-party fetch is NOT awaited, completing synchronously.
 * ================================================================ */

describe('navigation-safe Meta Pixel dispatch [T10]', () => {
	const forwardToMetaPixelMock = jest.requireMock('@/lib/tracking/meta-pixel') as {
		forwardToMetaPixel: jest.Mock;
	};

	beforeEach(() => {
		jest.clearAllMocks();
		document.body.replaceWith(document.createElement('body'));
		MockIntersectionObserver.instances = [];
		window.history.replaceState({}, '', '/');
		document.body.innerHTML = `
			<a
				href="https://wa.me/521234567890?text=Hola"
				data-track-event="whatsapp_contact_clicked"
				data-track-cta="hero_whatsapp"
			>WhatsApp</a>
		`;
		document.body.dataset.trackingRouteClass = 'commercial';
		Object.defineProperty(document, 'readyState', {
			configurable: true,
			value: 'complete',
		});
		Reflect.set(window, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'IntersectionObserver', MockIntersectionObserver);
		window.localStorage.clear();
		window.sessionStorage.clear();
	});

	it('[T10] forwardToMetaPixel is called before fetch resolves for WhatsApp clicks', () => {
		// Fetch never resolves to simulate outbound navigation abandonment.
		const neverResolvingFetch = jest.fn(() => new Promise<Response>(() => {}));
		Reflect.set(globalThis, 'fetch', neverResolvingFetch);
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		// Prevent jsdom navigation.
		anchor.addEventListener('click', (e) => e.preventDefault(), { once: true });
		anchor.click();
		// Synchronous check: no await needed - forwardToMetaPixel must already be called.
		expect(forwardToMetaPixelMock.forwardToMetaPixel).toHaveBeenCalledWith(
			'whatsapp_contact_clicked',
			expect.objectContaining({ cta_id: 'hero_whatsapp' }),
		);
		expect(neverResolvingFetch).toHaveBeenCalled();
	});

	it('discards invalid or stale cached lead codes from sessionStorage', async () => {
		initCommercialTracking();
		const anchor = document.querySelector(
			'a[data-track-event="whatsapp_contact_clicked"]',
		) as HTMLAnchorElement;
		anchor.addEventListener('click', (e) => e.preventDefault());

		// Put an invalid format code in sessionStorage.
		window.sessionStorage.setItem('cm_whatsapp_lead_code', 'CM-INVALID-123456');

		anchor.click();
		await flushPromises();

		// The sessionStorage value must be replaced by a valid canonical code.
		const code = window.sessionStorage.getItem('cm_whatsapp_lead_code');
		expect(code).toMatch(/^CM-[A-Z0-9]{6}$/i);
		expect(code).not.toBe('CM-INVALID-123456');
	});

	it('does not await the first-party fetch response, completing execution synchronously', async () => {
		// Mock fetch to never resolve.
		const neverResolvingFetch = jest.fn(() => new Promise<Response>(() => {}));
		Reflect.set(globalThis, 'fetch', neverResolvingFetch);

		initCommercialTracking();

		// Firing page_viewed (triggered by initCommercialTracking) will call trackEvent.
		// Since trackEvent is synchronous, the fetch call is initiated immediately.
		expect(neverResolvingFetch).toHaveBeenCalled();

		// Since fetch is never resolved, the sessionInitialized flag must NOT be set yet.
		expect(window.sessionStorage.getItem('cm_session_initialized')).toBeNull();
	});
});

describe('first-event _fbp cookie', () => {
	const fetchMock = jest.fn(() => Promise.resolve({ ok: true }));
	const FBP_PATTERN = /^fb\.1\.\d{13}\.\d{10}$/;

	function clearFbp(): void {
		document.cookie = '_fbp=; Max-Age=0; Path=/';
	}

	beforeEach(() => {
		jest.clearAllMocks();
		document.body.replaceWith(document.createElement('body'));
		// Earlier suites replace document.cookie with a fixed value; restore the real accessor.
		Reflect.deleteProperty(document, 'cookie');
		clearFbp();
		window.history.replaceState({}, '', '/');
		document.body.dataset.trackingRouteClass = 'commercial';
		Object.defineProperty(document, 'readyState', { configurable: true, value: 'complete' });
		Reflect.set(window, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'IntersectionObserver', MockIntersectionObserver);
		Reflect.set(globalThis, 'fetch', fetchMock);
		window.localStorage.clear();
		window.sessionStorage.clear();
	});

	afterEach(clearFbp);

	it('writes _fbp on the first event with marketing consent and sends the same value', async () => {
		initCommercialTracking();
		await flushPromises();

		const written = document.cookie.match(/(?:^|;\s*)_fbp=([^;]+)/)?.[1];
		expect(written).toMatch(FBP_PATTERN);
		const pageView = getTrackedPayloads(fetchMock).find(
			(payload) => payload.eventName === 'page_viewed',
		);
		expect(pageView?.metaAttribution).toMatchObject({ fbp: written });
	});

	it('does not write _fbp without marketing consent', async () => {
		const original = jest.mocked(readConsent).getMockImplementation();
		const full = readConsent();
		jest.mocked(readConsent).mockReturnValue({ ...full, marketing: false });
		try {
			initCommercialTracking();
			await flushPromises();
			expect(document.cookie).not.toContain('_fbp');
			// The event still went out (analytics consent), just without Meta attribution.
			const pageView = getTrackedPayloads(fetchMock).find(
				(payload) => payload.eventName === 'page_viewed',
			);
			expect(pageView).toBeDefined();
			expect(pageView?.metaAttribution).toBeUndefined();
		} finally {
			jest.mocked(readConsent).mockImplementation(original);
		}
	});
});

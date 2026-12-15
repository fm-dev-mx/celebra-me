import { findDemoByRouteSlug } from '@/lib/invitation/demo-routes';
import { createLeadCode } from '@/lib/tracking/lead-code';
import { readConsent, VISITOR_STORAGE_KEY } from '@/lib/tracking/consent-client';
import type { ConsentSnapshot } from '@/lib/tracking/consent-policy';
import { initGA4, forwardToGA4 } from '@/lib/tracking/ga4-forwarder';
import { initMetaPixel, forwardToMetaPixel } from '@/lib/tracking/meta-pixel';
import { hasIgnoreCookie } from '@/lib/tracking/internal-exclusion';
import {
	createMetaAttributionSnapshot,
	metaAttributionOrUndefined,
	type MetaAttribution,
} from '@/lib/tracking/meta-attribution';
import {
	CLIENT_ONLY_TRACKING_EVENT_NAMES,
	type ClientOnlyTrackingEventName,
	type PublicTrackingEventName,
} from '@/lib/tracking/event-names';
import { resolvedUtm } from '@/lib/tracking/utm';
import { normalizeReferralCode, readReferralCodeFromUrl } from '@/lib/commercial/referrals';
import { readTtclidFromUrl, sanitizeTtclid } from '@/lib/tracking/tiktok-attribution';

type BrowserTrackingEventName = PublicTrackingEventName | ClientOnlyTrackingEventName;

type TrackingPayload = {
	eventId: string;
	sessionId: string;
	visitorId: string;
	eventName: PublicTrackingEventName;
	routePath: string;
	routeClass: string;
	source?: string;
	medium?: string;
	campaign?: string;
	// Captured from URL params; schema columns already exist in visitor_sessions.
	utmContent?: string;
	utmTerm?: string;
	// Original browser document.referrer — sent only on the first event of the session.
	// Never populated from HTTP request headers, which reflect the API call itself.
	referrer?: string;
	metaAttribution?: MetaAttribution;
	ttclid?: string;
	referralCode?: string;
	eventProperties: Record<string, string | number | boolean>;
	consentSnapshot: ConsentSnapshot;
};

const SESSION_KEY = 'cm_session_id';
const UTM_KEY = 'cm_utm_snapshot';
const TTCLID_KEY = 'cm_ttclid';
const REFERRAL_CODE_KEY = 'cm_referral_code';
const SCROLL_BUCKETS = [25, 50, 75, 90, 100] as const;

/**
 * sessionStorage key for the canonical WhatsApp lead code.
 * Scoped to the tab (sessionStorage lifetime) so repeated WhatsApp clicks within the same
 * tab reuse the same lead_code, preventing duplicate lead creation on the server.
 */
const WHATSAPP_LEAD_KEY = 'cm_whatsapp_lead_code';

/**
 * sessionStorage key set after the first tracking event of a session.
 * Ensures first-touch attribution values (landing_path, referrer) are sent exactly once
 * per session and not overwritten by subsequent events.
 */
const SESSION_INIT_KEY = 'cm_session_initialized';

/**
 * sessionStorage key with the package ids already reported as `package_viewed` in this tab, so
 * reloads and return visits to pricing send one ViewContent per package per session.
 */
const PACKAGE_VIEWS_KEY = 'cm_package_views';

function randomId(prefix: string): string {
	if (crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
	return `${prefix}_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

function fallbackUuid(): string {
	const values = new Uint8Array(16);
	crypto.getRandomValues(values);
	values[6] = (values[6] & 0x0f) | 0x40;
	values[8] = (values[8] & 0x3f) | 0x80;
	const hex = [...values].map((value) => value.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getVisitorId(): string {
	const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
	if (existing) return existing;
	const visitorId = randomId('visitor');
	localStorage.setItem(VISITOR_STORAGE_KEY, visitorId);
	return visitorId;
}

function getSessionId(): string {
	const existing = sessionStorage.getItem(SESSION_KEY);
	if (existing) return existing;
	const sessionId = crypto.randomUUID ? crypto.randomUUID() : fallbackUuid();
	sessionStorage.setItem(SESSION_KEY, sessionId);
	return sessionId;
}

function getConsentSnapshot(): ConsentSnapshot {
	const state = readConsent();
	return {
		necessary: true,
		analytics: state.analytics,
		marketing: state.marketing,
		decidedAt: state.updatedAt,
	};
}

/**
 * Read UTM parameters from the URL, then fall back to the session snapshot.
 * Also captures utm_content and utm_term which are stored in visitor_sessions
 * schema columns but were previously not captured client-side.
 */
function getUtmSnapshot(): Record<string, string> {
	const params = new URLSearchParams(window.location.search);
	const current = {
		source: resolvedUtm(params.get('utm_source')),
		medium: resolvedUtm(params.get('utm_medium')),
		campaign: resolvedUtm(params.get('utm_campaign')),
		content: resolvedUtm(params.get('utm_content')),
		term: resolvedUtm(params.get('utm_term')),
	};

	if (current.source || current.medium || current.campaign || current.content || current.term) {
		sessionStorage.setItem(UTM_KEY, JSON.stringify(current));
		return current;
	}

	try {
		return JSON.parse(sessionStorage.getItem(UTM_KEY) ?? '{}') as Record<string, string>;
	} catch {
		return {};
	}
}

function getMetaAttributionSnapshot(): MetaAttribution {
	return createMetaAttributionSnapshot({
		url: new URL(window.location.href),
		cookie: document.cookie,
	});
}

/** The TikTok click ID of the landing URL, kept for the session. Call it only with marketing consent. */
function getTtclidSnapshot(): string | undefined {
	const fromUrl = readTtclidFromUrl(window.location.href);
	try {
		if (fromUrl) {
			sessionStorage.setItem(TTCLID_KEY, fromUrl);
			return fromUrl;
		}
		return sanitizeTtclid(sessionStorage.getItem(TTCLID_KEY));
	} catch {
		return fromUrl;
	}
}

/**
 * Customer referral code (`?ref=ANA24`) captured on arrival. First-touch within the session
 * (first referrer wins), so an existing stored code is kept if the visitor opens another link.
 */
function getReferralCodeSnapshot(): string | undefined {
	const fromUrl = readReferralCodeFromUrl(window.location.href);
	try {
		const existing = normalizeReferralCode(sessionStorage.getItem(REFERRAL_CODE_KEY));
		if (existing) return existing;
		if (fromUrl) {
			sessionStorage.setItem(REFERRAL_CODE_KEY, fromUrl);
			return fromUrl;
		}
		return undefined;
	} catch {
		return fromUrl;
	}
}

function shouldIgnoreTracking(): boolean {
	return hasIgnoreCookie(document.cookie);
}

function pushDataLayer(
	eventName: BrowserTrackingEventName,
	properties: TrackingPayload['eventProperties'],
): void {
	window.dataLayer = window.dataLayer ?? [];
	window.dataLayer.push({
		event: eventName,
		...properties,
	});
}

/**
 * Returns the original browser referrer for first-touch attribution, or undefined on
 * subsequent events within the same session.
 *
 * The browser's document.referrer is only meaningful on the initial page load: it reflects
 * the external site from which the visitor arrived. On subsequent pages within the same
 * session, document.referrer is the previous internal page, which would overwrite the
 * first-touch external referrer stored in visitor_sessions.
 *
 * We use SESSION_INIT_KEY in sessionStorage as the guard. On the first event the key is
 * absent and we capture document.referrer; after that we return undefined so the server
 * does not receive a value to overwrite.
 */
function getFirstTouchReferrer(): string | undefined {
	try {
		const alreadyInitialized = sessionStorage.getItem(SESSION_INIT_KEY) !== null;
		if (alreadyInitialized) return undefined;
		// Capture the referrer before setting the flag, so callers see the value.
		const referrer = document.referrer || undefined;
		return referrer;
	} catch {
		return undefined;
	}
}

/** Mark the session as initialized so first-touch data is not re-sent on subsequent events. */
function markSessionInitialized(): void {
	try {
		sessionStorage.setItem(SESSION_INIT_KEY, '1');
	} catch {
		// sessionStorage unavailable — degrade gracefully.
	}
}

interface TrackEventOptions {
	/** Reuse an ID the server already stored, so the Pixel and CAPI copies deduplicate. */
	eventId?: string;
	/** The event is already stored server-side; only the browser destinations receive it. */
	serverStored?: boolean;
}

/** Returns whether the event was dispatched; false when consent, the ignore flag or the route drop it. */
function trackEvent(
	eventName: BrowserTrackingEventName,
	eventProperties: TrackingPayload['eventProperties'] = {},
	options: TrackEventOptions = {},
): boolean {
	if (shouldIgnoreTracking()) return false;
	const consent = getConsentSnapshot();
	if (!consent.analytics && !consent.marketing) return false;
	eventProperties = {
		...eventProperties,
		event_id: options.eventId ?? (crypto.randomUUID ? crypto.randomUUID() : fallbackUuid()),
	};

	const routeClass = document.body.dataset.trackingRouteClass;
	if (!routeClass) return false;

	const publicProperties = { ...eventProperties };
	delete publicProperties.lead_code;
	delete publicProperties.cta_label;
	delete publicProperties.destination;
	pushDataLayer(eventName, publicProperties);

	// Synchronously forward to GA4 and Meta Pixel BEFORE any async network operations.
	// This guarantees that outbound navigation events (like WhatsApp clicks) are tracked
	// immediately without being suspended or cancelled by microtask delays.
	forwardToGA4(eventName, eventProperties);
	forwardToMetaPixel(eventName, eventProperties);

	if (isClientOnlyEvent(eventName) || options.serverStored) return true;

	const utm = getUtmSnapshot();
	const metaAttribution = consent.marketing
		? metaAttributionOrUndefined(getMetaAttributionSnapshot())
		: undefined;
	const firstTouchReferrer = getFirstTouchReferrer();

	const payload: TrackingPayload = {
		eventId: String(eventProperties.event_id),
		sessionId: getSessionId(),
		visitorId: getVisitorId(),
		eventName,
		routePath: window.location.pathname,
		routeClass,
		source: utm.source,
		medium: utm.medium,
		campaign: utm.campaign,
		utmContent: utm.content || undefined,
		utmTerm: utm.term || undefined,
		referrer: firstTouchReferrer,
		metaAttribution,
		ttclid: consent.marketing ? getTtclidSnapshot() : undefined,
		referralCode: getReferralCodeSnapshot(),
		eventProperties,
		consentSnapshot: consent,
	};

	try {
		// Use keepalive: true to ensure the request is completed in the background
		// by the browser after page unload. We do not await this fetch so that
		// subsequent page navigation is never blocked or delayed.
		void fetch('/api/tracking/events', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
			keepalive: true,
		})
			.then((response) => {
				// Mark the session as initialized only on successful delivery.
				// If the first request fails, subsequent events will retry sending
				// first-touch attribution parameters.
				if (response.ok) {
					markSessionInitialized();
				}
			})
			.catch(() => {
				// Tracking failures must never break the page experience.
			});
	} catch {
		// Degrade gracefully if keepalive fetch is not supported/throws.
	}
	return true;
}

function isClientOnlyEvent(
	eventName: BrowserTrackingEventName,
): eventName is ClientOnlyTrackingEventName {
	return (CLIENT_ONLY_TRACKING_EVENT_NAMES as readonly string[]).includes(eventName);
}

/** One `envelope_opened` per page, from the tap that opens the envelope or editorial cover. */
function bindEnvelopeOpen(routeClass: string): void {
	window.addEventListener(
		'envelope:open-requested',
		(event) => {
			if (document.body.dataset.envelopeOpenTracked === 'true') return;
			document.body.dataset.envelopeOpenTracked = 'true';
			const detail = (event as CustomEvent<{ eventSlug?: string }>).detail;
			const [, routeType = ''] = window.location.pathname.split('/');
			const eventType = findDemoByRouteSlug(routeType)?.eventType ?? routeType;
			trackEvent('envelope_opened', {
				demo_slug: detail?.eventSlug ?? '',
				event_type: eventType,
				is_demo: routeClass === 'demo',
				page_type: routeClass,
			});
		},
		{ once: true },
	);
}

function bindSectionVisibility(): void {
	if (!('IntersectionObserver' in window)) return;

	const seen = new Set<string>();
	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting || entry.intersectionRatio < 0.4) return;
				const element = entry.target;
				if (!(element instanceof HTMLElement)) return;
				const sectionId = element.dataset.trackSection;
				if (!sectionId || seen.has(sectionId)) return;
				seen.add(sectionId);
				void trackEvent('section_seen', {
					section_id: sectionId,
					visibility_bucket: 50,
				});
			});
		},
		{ threshold: [0.4, 0.6] },
	);

	document
		.querySelectorAll('[data-track-section]')
		.forEach((element) => observer.observe(element));
}

function bindScrollDepth(): void {
	const reached = new Set<number>();
	const handleScroll = () => {
		const scrollable = document.documentElement.scrollHeight - window.innerHeight;
		if (scrollable <= 0) return;
		const depth = Math.round((window.scrollY / scrollable) * 100);
		SCROLL_BUCKETS.forEach((bucket) => {
			if (depth < bucket || reached.has(bucket)) return;
			reached.add(bucket);
			void trackEvent('scroll_depth_reached', { depth_bucket: bucket });
		});
	};
	window.addEventListener('scroll', handleScroll, { passive: true });
	handleScroll();
}

/**
 * Rewrite the WhatsApp URL to include the canonical lead_code in the message text.
 *
 * The CTA message (which already carries its `Ref. <promo code>`) is kept verbatim and exactly
 * one line `Folio CM-XXXXXX` is appended, so customers can quote it and operators can search it
 * in the CRM. This is the only click-time rewriter of WhatsApp messages: the legacy price-suffix
 * folio (CM-<price>-XXXX) could not be resolved back to the lead stored under the canonical code.
 */
function updateWhatsAppUrl(anchor: HTMLAnchorElement, leadCode: string): void {
	const url = new URL(anchor.href);
	const baseMessage = (url.searchParams.get('text') ?? '').trim();
	// Pattern: CM-XXXXXX (6 alphanumeric chars, no price suffix).
	const CANONICAL_LEAD_CODE_PATTERN = /CM-[A-Z0-9]{6}(?!\d)/i;
	if (CANONICAL_LEAD_CODE_PATTERN.test(baseMessage)) return;
	const referralCode = getReferralCodeSnapshot();
	const folioLine = referralCode
		? `Folio ${leadCode} · Recomendación ${referralCode}`
		: `Folio ${leadCode}`;
	url.searchParams.set('text', baseMessage ? `${baseMessage}\n${folioLine}` : folioLine);
	anchor.href = url.toString();
}

/**
 * Get or create the session-scoped WhatsApp lead code.
 *
 * On the first WhatsApp click within the session, a new CM-XXXXXX code is created,
 * stored in sessionStorage, and returned. Subsequent clicks within the same tab reuse
 * the stored code, preventing duplicate lead creation on the server.
 *
 * Storage lifetime: tab (sessionStorage). Clearing storage or opening a new tab
 * starts a fresh lead code on the next WhatsApp click.
 */
const CANONICAL_LEAD_CODE_EXACT = /^CM-[A-Z0-9]{6}$/i;

function getOrCreateWhatsAppLeadCode(): string {
	try {
		const existing = sessionStorage.getItem(WHATSAPP_LEAD_KEY);
		if (existing && CANONICAL_LEAD_CODE_EXACT.test(existing)) {
			return existing.toUpperCase();
		}
		const code = createLeadCode();
		sessionStorage.setItem(WHATSAPP_LEAD_KEY, code);
		return code;
	} catch {
		// sessionStorage unavailable — generate a code for this click only (no persistence).
		return createLeadCode();
	}
}

function getTrackedClickProperties(
	target: HTMLElement,
	leadCode: string,
): TrackingPayload['eventProperties'] {
	// event_type se lee del propio anchor; cae a 'general' cuando el CTA
	// no pertenece a un selector de evento (Pricing, ProductProof, etc.).
	const eventType = target.dataset.eventType ?? 'general';
	return {
		cta_id: target.dataset.trackCta ?? '',
		cta_label: target.dataset.trackLabel ?? target.textContent?.trim().slice(0, 120) ?? '',
		cta_location: target.dataset.trackSection ?? '',
		destination: target.dataset.trackDestination ?? target.dataset.trackIntent ?? '',
		destination_type: target.dataset.trackIntent ?? '',
		event_type: eventType,
		package_id: target.dataset.packageInterest ?? '',
		package_name: target.dataset.packageName ?? '',
		source_area: target.dataset.trackSection ?? '',
		promo_code: target.dataset.promoCode ?? '',
		campaign_code: target.dataset.campaignCode ?? '',
		value: Number(target.dataset.trackValue ?? 0) || 0,
		currency: target.dataset.trackCurrency ?? '',
		demo_slug: target.dataset.demoSlug ?? '',
		lead_code: leadCode,
		...(getReferralCodeSnapshot() ? { referral_code: getReferralCodeSnapshot()! } : {}),
	};
}

function readSeenPackageViews(): Set<string> {
	try {
		const stored: unknown = JSON.parse(sessionStorage.getItem(PACKAGE_VIEWS_KEY) ?? '[]');
		return new Set(
			Array.isArray(stored)
				? stored.filter((id): id is string => typeof id === 'string')
				: [],
		);
	} catch {
		return new Set();
	}
}

function writeSeenPackageViews(seen: Set<string>): void {
	try {
		sessionStorage.setItem(PACKAGE_VIEWS_KEY, JSON.stringify([...seen]));
	} catch {
		// sessionStorage unavailable — the in-memory set still dedupes this page.
	}
}

function bindPackageViews(): void {
	if (!('IntersectionObserver' in window)) return;

	const seen = readSeenPackageViews();
	const observer = new IntersectionObserver(
		(entries) => {
			entries.forEach((entry) => {
				if (!entry.isIntersecting || entry.intersectionRatio < 0.4) return;
				if (!(entry.target instanceof HTMLElement)) return;

				const packageId = entry.target.dataset.packageId ?? '';
				const packageName = entry.target.dataset.packageName ?? packageId;
				if (!packageId || seen.has(packageId)) return;

				const sent = trackEvent('package_viewed', {
					package_id: packageId,
					package_name: packageName,
					content_name: packageName,
					content_category: 'package',
					source_area: entry.target.dataset.sourceArea ?? 'pricing',
				});
				// Only a dispatched view counts, so a view dropped before consent can still fire later.
				if (!sent) return;
				seen.add(packageId);
				writeSeenPackageViews(seen);
			});
		},
		{ threshold: [0.4, 0.6] },
	);

	document
		.querySelectorAll<HTMLElement>('[data-track-package-view]')
		.forEach((element) => observer.observe(element));
}

function bindClicks(): void {
	document.body.addEventListener('click', (event) => {
		const target =
			event.target instanceof Element ? event.target.closest('[data-track-event]') : null;
		if (!(target instanceof HTMLElement)) return;

		const eventName = target.dataset.trackEvent as PublicTrackingEventName | undefined;
		if (!eventName) return;

		const isWhatsAppClick = eventName === 'whatsapp_contact_clicked';

		// For WhatsApp clicks, resolve the session-scoped lead code. All repeated clicks
		// within the same tab reuse the same code, preventing duplicate lead creation.
		// Non-WhatsApp clicks do not generate a lead code here.
		const preserveMessage = target.dataset.preserveMessage === 'true';
		const consent = getConsentSnapshot();
		const leadCode =
			isWhatsAppClick && !preserveMessage && (consent.analytics || consent.marketing)
				? getOrCreateWhatsAppLeadCode()
				: '';

		if (isWhatsAppClick && target instanceof HTMLAnchorElement && leadCode) {
			// Update the WhatsApp message to include the canonical lead_code so the customer
			// can quote it and the operator can search it directly in the CRM.
			updateWhatsAppUrl(target, leadCode);
		}

		void trackEvent(eventName, getTrackedClickProperties(target, leadCode));
	});
}

/** Session and attribution data the lead capture form sends with its answers. */
export interface LeadCaptureContext {
	sessionId: string;
	visitorId: string;
	leadCode: string;
	routePath: string;
	source?: string;
	medium?: string;
	campaign?: string;
	utmContent?: string;
	utmTerm?: string;
	referrer?: string;
	metaAttribution?: MetaAttribution;
	ttclid?: string;
	referralCode?: string;
	consentSnapshot: ConsentSnapshot;
}

/**
 * Without analytics or marketing consent (or when tracking is ignored or not loaded) nothing is
 * stored in the browser: the IDs are throwaway values the server does not link to tracking.
 */
export function getLeadCaptureContext(): LeadCaptureContext {
	const consent = getConsentSnapshot();
	const referralCode = getReferralCodeSnapshot();
	const tracked =
		Boolean(document.body.dataset.trackingRouteClass) &&
		!shouldIgnoreTracking() &&
		(consent.analytics || consent.marketing);
	const newUuid = () => (crypto.randomUUID ? crypto.randomUUID() : fallbackUuid());
	if (!tracked) {
		return {
			sessionId: newUuid(),
			visitorId: randomId('visitor'),
			leadCode: createLeadCode(),
			routePath: window.location.pathname,
			referralCode,
			consentSnapshot: consent,
		};
	}
	const utm = getUtmSnapshot();
	return {
		sessionId: getSessionId(),
		visitorId: getVisitorId(),
		leadCode: getOrCreateWhatsAppLeadCode(),
		routePath: window.location.pathname,
		source: utm.source || undefined,
		medium: utm.medium || undefined,
		campaign: utm.campaign || undefined,
		utmContent: utm.content || undefined,
		utmTerm: utm.term || undefined,
		referrer: getFirstTouchReferrer(),
		metaAttribution: consent.marketing
			? metaAttributionOrUndefined(getMetaAttributionSnapshot())
			: undefined,
		ttclid: consent.marketing ? getTtclidSnapshot() : undefined,
		referralCode,
		consentSnapshot: consent,
	};
}

/** Keeps the lead code the server confirmed, so the WhatsApp click that follows reuses it. */
export function rememberWhatsAppLeadCode(leadCode: string): void {
	if (!CANONICAL_LEAD_CODE_EXACT.test(leadCode)) return;
	try {
		sessionStorage.setItem(WHATSAPP_LEAD_KEY, leadCode.toUpperCase());
	} catch {
		// sessionStorage unavailable — the click creates its own code.
	}
}

/**
 * Lead capture form events. `form_submitted` is stored by `/api/leads/capture` under the same ID,
 * so only GA4 and the Meta Pixel (Lead) receive it here.
 */
export function trackLeadCaptureEvent(
	eventName: 'form_started' | 'form_submitted',
	properties: TrackingPayload['eventProperties'],
	options: { eventId?: string } = {},
): void {
	if (!document.body.dataset.trackingRouteClass) return;
	trackEvent(eventName, properties, {
		eventId: options.eventId,
		serverStored: eventName === 'form_submitted',
	});
}

export function initCommercialTracking(): void {
	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', initCommercialTracking, { once: true });
		return;
	}

	if (!document.body.dataset.trackingRouteClass || shouldIgnoreTracking()) return;
	// A demo framed by the landing showroom is not a visit of its own; the landing tracks it.
	if (window.self !== window.top) return;
	if (document.body.dataset.commercialTrackingBound === 'true') return;
	document.body.dataset.commercialTrackingBound = 'true';
	const routeClass = document.body.dataset.trackingRouteClass;

	// Initialize third-party integrations gated by consent.
	initGA4();
	initMetaPixel();

	// Attribution only: never adopt a return-link code as the session's lead identity.
	const returnCode = new URLSearchParams(window.location.search).get('lead_code');
	const referralCode = getReferralCodeSnapshot();
	void trackEvent('page_viewed', {
		page_type: routeClass,
		...(returnCode && /^CM-[A-Z0-9]{6}$/.test(returnCode) ? { lead_code: returnCode } : {}),
		...(referralCode ? { referral_code: referralCode } : {}),
	});
	if (routeClass === 'demo') {
		const [, routeType = '', routeSlug = ''] = window.location.pathname.split('/');
		const demo = findDemoByRouteSlug(routeType);
		const eventType = demo?.eventType ?? routeType;
		const demoSlug = demo?.slug ?? routeSlug;
		void trackEvent('demo_viewed', {
			demo_slug: demoSlug,
			event_type: eventType,
			content_name: demoSlug,
			content_category: 'demo',
			source_area: 'demo_page',
		});
	}
	bindEnvelopeOpen(routeClass);
	bindSectionVisibility();
	bindPackageViews();
	bindScrollDepth();
	bindClicks();
}

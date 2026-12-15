import { z } from '@/lib/schemas/zod-jitless';
import {
	CONSENT_DECIDED_AT_PATTERN,
	normalizeConsentSnapshot,
} from '@/lib/tracking/consent-policy';
import {
	metaAttributionOrUndefined,
	sanitizeMetaAttribution,
	type MetaAttribution,
} from '@/lib/tracking/meta-attribution';
import { normalizeReferralCode } from '@/lib/commercial/referrals';
import { sanitizeTtclid } from '@/lib/tracking/tiktok-attribution';
import { resolvedUtm } from '@/lib/tracking/utm';
import { PUBLIC_TRACKING_EVENT_NAMES, TRACKING_EVENT_NAMES } from '@/lib/tracking/event-names';
import type { TrackingRouteClass } from '@/lib/tracking/route-policy';

const TRACKING_ROUTE_CLASSES: TrackingRouteClass[] = [
	'commercial',
	'demo',
	'real_invitation',
	'qa_invitation',
	'personalized_invitation',
	'rsvp_guest_api',
	'dashboard_admin_auth',
	'generic_api',
	'unknown',
];

const SAFE_EVENT_PROPERTY_KEYS = new Set([
	'page_type',
	'section_id',
	'visibility_bucket',
	'depth_bucket',
	'cta_id',
	'cta_label',
	'cta_location',
	'destination',
	'destination_type',
	'package_id',
	'package_name',
	'promo_code',
	'campaign_code',
	'value',
	'currency',
	'demo_slug',
	'event_type',
	'is_demo',
	'form_id',
	'success',
	'lead_channel',
	'lead_source',
	'lead_code',
	'referral_code',
	'event_id',
	'content_name',
	'content_category',
	'source_area',
]);

const UNSAFE_KEY_PATTERN =
	/(email|phone|whatsapp|nombre|name|message|comment|token|invite|guest|claim)/i;
const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const LONG_PHONE_PATTERN = /(?:\+?\d[\s().-]*){10,}/;

export function hasUnsafeEventProperties(properties: Record<string, unknown>): boolean {
	return Object.entries(properties).some(([key, value]) => {
		// Safe-property keys never trigger the unsafe-name check, even if their name matches the pattern.
		if (!SAFE_EVENT_PROPERTY_KEYS.has(key) && UNSAFE_KEY_PATTERN.test(key)) return true;
		if (typeof value !== 'string') return false;
		// A validated technical UUID can contain long digit runs without being a phone number.
		if (key === 'event_id' && z.uuid().safeParse(value).success) return false;
		return EMAIL_PATTERN.test(value) || LONG_PHONE_PATTERN.test(value);
	});
}

export function sanitizeEventProperties(
	properties: Record<string, unknown>,
): Record<string, string | number | boolean> {
	const sanitized: Record<string, string | number | boolean> = {};

	for (const [key, value] of Object.entries(properties)) {
		if (!SAFE_EVENT_PROPERTY_KEYS.has(key)) continue;
		if (typeof value === 'string') {
			const text = value.trim().slice(0, 160);
			// A blank lead_code names no lead; keep the key absent instead of storing ''.
			if (key === 'lead_code' && !text) continue;
			sanitized[key] = text;
			continue;
		}
		if (typeof value === 'number' && Number.isFinite(value)) {
			sanitized[key] = value;
			continue;
		}
		if (typeof value === 'boolean') {
			sanitized[key] = value;
		}
	}

	return sanitized;
}

const ConsentSnapshotSchema = z
	.object({
		necessary: z.boolean().optional(),
		analytics: z.boolean().optional(),
		marketing: z.boolean().optional(),
		decidedAt: z.string().regex(CONSENT_DECIDED_AT_PATTERN).optional(),
	})
	.transform(normalizeConsentSnapshot);

const MetaAttributionSchema = z
	.unknown()
	.optional()
	.transform((value): MetaAttribution | undefined =>
		metaAttributionOrUndefined(sanitizeMetaAttribution(value)),
	);

/**
 * Attribution text from the landing URL. Ad platforms expand macros such as the campaign name into
 * any length, so a long value is shortened by code point instead of rejecting the whole event.
 */
function attributionText(maxLength: number, clean = (value: string) => value.trim()) {
	return z
		.string()
		.transform((value) => Array.from(clean(value)).slice(0, maxLength).join(''))
		.optional();
}

/** A UTM value: empty when the ad platform never expanded its macro. */
const utmText = (maxLength: number) => attributionText(maxLength, resolvedUtm);

export const TrackingEventSchema = z.object({
	eventId: z.uuid().optional(),
	sessionId: z.uuid(),
	visitorId: z.string().trim().min(6).max(120),
	eventName: z.enum(TRACKING_EVENT_NAMES),
	occurredAt: z.iso.datetime().optional(),
	routePath: z.string().trim().min(1).max(300),
	routeClass: z.enum(TRACKING_ROUTE_CLASSES),
	source: utmText(120),
	medium: utmText(120),
	campaign: utmText(180),
	// Original browser document.referrer — sent only on the first event of the session.
	// Must NOT be populated from request.headers.get('referer'), which reflects the API
	// call itself rather than the visitor's external acquisition source.
	referrer: attributionText(500),
	// Extended UTM parameters — already present in visitor_sessions schema.
	utmContent: utmText(180),
	utmTerm: utmText(180),
	metaAttribution: MetaAttributionSchema,
	// TikTok click ID; the browser sends it only with marketing consent.
	ttclid: z.unknown().optional().transform(sanitizeTtclid),
	referralCode: z.unknown().optional().transform(normalizeReferralCode),
	eventProperties: z.record(z.string(), z.unknown()).default({}),
	consentSnapshot: ConsentSnapshotSchema.optional().transform(normalizeConsentSnapshot),
	isInternal: z.boolean().optional().default(false),
});

export const PublicTrackingEventSchema = TrackingEventSchema.extend({
	eventName: z.enum(PUBLIC_TRACKING_EVENT_NAMES),
});
export type PublicTrackingEvent = z.output<typeof PublicTrackingEventSchema>;

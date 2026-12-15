/**
 * Tracking event names, kept apart from `event-contract.ts` so the browser client does not ship
 * the Zod schemas that only the ingestion endpoint needs. This module must stay import-free.
 */
export const PUBLIC_TRACKING_EVENT_NAMES = [
	'page_viewed',
	'section_seen',
	'scroll_depth_reached',
	'cta_clicked',
	'package_viewed',
	'demo_viewed',
	'envelope_opened',
	'whatsapp_contact_clicked',
	'form_started',
	'form_submitted',
] as const;

export const INTERNAL_TRACKING_EVENT_NAMES = [
	'session_started',
	'session_ended',
	'lead_created',
	'order_created',
	'deposit_paid',
	'quote_sent',
	'production_authorized',
	'production_started',
	'preview_delivered',
	'payment_pending',
	'payment_received',
	'invitation_activated',
	'converted_to_demo',
	'lost',
] as const;

export const TRACKING_EVENT_NAMES = [
	...PUBLIC_TRACKING_EVENT_NAMES,
	...INTERNAL_TRACKING_EVENT_NAMES,
] as const;

export type TrackingEventName = (typeof TRACKING_EVENT_NAMES)[number];
export type PublicTrackingEventName = (typeof PUBLIC_TRACKING_EVENT_NAMES)[number];

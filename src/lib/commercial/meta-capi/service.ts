import { supabaseRestRequest } from '@/lib/rsvp/repositories/supabase';
import { findTestQaClassification } from './test-qa-guard';
import { ORDER_SETTLED_EVENT_NAME } from '@/lib/commercial/meta-capi/order-settled';
import { isProductionDeployment } from '@/lib/server/deploy-identity';
import { getEnv } from '@/lib/server/env';
import { createHash, randomUUID } from 'node:crypto';
import { classifyTrackingRoute } from '@/lib/tracking/route-policy';
import { safeErr } from '@/lib/server/safe-error';
import { getEstimatedLeadValue } from './estimated-lead-value';
import {
	canonicalizeMexicanCity,
	findMexicanCity,
	getMexicanStateNames,
} from '@/lib/commercial/mexican-cities';
import {
	getMetaCrmLeadStageFromTriggerStatus,
	META_CHAT_EVENT_MAX_AGE_MS,
	META_CRM_LEAD_EVENT_SOURCE,
	META_CRM_LEAD_STAGE_EVENTS,
} from '@/lib/commercial/meta-capi/lead-stage-events';

interface ProcessResult {
	processed: number;
	failed: number;
	skipped: number;
	ambiguous: number;
}

interface OutboxDetail {
	id: string;
	event_name: string;
	event_id: string;
	trigger_status: string;
	order_id?: string | null;
	customer_id?: string | null;
	lead_id?: string | null;
	session_id?: string | null;
	event_source_path?: string | null;
	created_at?: string | null;
	value: number | null;
	currency: string;
	customers: {
		email?: string | null;
		phone_e164?: string | null;
		display_name?: string | null;
		city?: string | null;
	} | null;
	sales_orders: {
		session_id?: string | null;
		deposit_paid_at?: string | null;
		created_at?: string | null;
	} | null;
	leads: {
		consent_marketing?: boolean | null;
		session_id?: string | null;
		phone_e164?: string | null;
		fbp?: string | null;
		fbc?: string | null;
		fbclid?: string | null;
	} | null;
}

interface ClaimedOutboxRow {
	id: string;
	attempt_count: number;
	claim_id: string;
}

interface ProviderResult {
	ok: boolean;
	errorCode?: string;
	errorMessage?: string;
	eventsReceived?: number;
	traceId?: string;
	message?: string;
}

interface FinalizedOutboxRow {
	id: string;
}

const PROVIDER_ERROR_MAX_LENGTH = 300;
const SAFE_PROVIDER_ERROR_FALLBACK = 'Meta CAPI delivery failed without a safe provider message.';
// Current Graph API version (released 2026-07-29); see the Meta Graph API changelog before bumping.
const META_GRAPH_API_VERSION = 'v26.0';
// Order events follow the WhatsApp conversation: the deposit is agreed there, and the private
// invitation data link that leads to CompleteRegistration is sent there.
const META_PURCHASE_ACTION_SOURCE = 'chat';
// PageView, ViewContent, Contact and Lead rows mirror browser Pixel events and share their
// event_id for deduplication.
const BROWSER_EVENT_NAMES = new Set(['PageView', 'ViewContent', 'Contact', 'Lead']);
// Sent once per order when the client submits the private invitation data form. Like Purchase it
// belongs to the order (its session, its lead's consent) and carries no value.
export const COMPLETE_REGISTRATION_EVENT_NAME = 'CompleteRegistration';
const SITE_ORIGIN = 'https://www.celebra-me.com';
// Ten seconds stays well inside the 120-second claim lease while allowing normal Graph API latency.
const META_CAPI_REQUEST_TIMEOUT_MS = 10_000;

export function sanitizeProviderError(value: unknown): string {
	const raw = value instanceof Error ? value.message : typeof value === 'string' ? value : '';
	const sanitized = raw
		.replace(/https?:\/\/[^\s]+/gi, '[redacted URL]')
		.replace(/\b(?:access_)?token\s*[=:]\s*[^\s,;&]+/gi, '[redacted token]')
		.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
		.replace(/\+?\d[\d\s().-]{6,}\d/g, '[redacted phone]')
		.replace(/\s+/g, ' ')
		.trim();
	return (sanitized || SAFE_PROVIDER_ERROR_FALLBACK).slice(0, PROVIDER_ERROR_MAX_LENGTH);
}

interface SessionDetail {
	id: string;
	visitor_id?: string | null;
	fbp: string | null;
	fbc: string | null;
	fbclid: string | null;
	landing_path: string | null;
	client_ip_address?: string | null;
	client_user_agent?: string | null;
	consent_snapshot?: { marketing?: boolean } | null;
}

function isBrowserEvent(detail: OutboxDetail): boolean {
	// A qualified-lead CRM row is also a Lead, but it comes from the lead card, not the browser.
	return (
		BROWSER_EVENT_NAMES.has(detail.event_name) &&
		!getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status)
	);
}

/** The lead, order, or browser event session, depending on its source. */
function resolveSessionId(detail: OutboxDetail): string | null | undefined {
	if (isBrowserEvent(detail)) return detail.session_id;
	if (getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status))
		return detail.leads?.session_id;
	return detail.sales_orders?.session_id;
}

/**
 * Purchases and CRM stages follow lead consent; a CRM stage also rechecks its linked session.
 * Browser events follow the session's latest consent, so withdrawn visitors are not sent.
 */
function hasMarketingConsent(detail: OutboxDetail, session: SessionDetail | null): boolean {
	if (isBrowserEvent(detail)) return session?.consent_snapshot?.marketing === true;
	if (getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status)) {
		if (detail.leads?.consent_marketing !== true) return false;
		return detail.leads.session_id ? session?.consent_snapshot?.marketing === true : true;
	}
	return detail.leads?.consent_marketing === true;
}

function getDeliveryIneligibility(
	detail: OutboxDetail,
	session: SessionDetail | null,
): { errorCode: string; errorMessage: string } | undefined {
	if (!hasMarketingConsent(detail, session)) {
		return {
			errorCode: 'CONSENT_REQUIRED',
			errorMessage: 'Marketing consent is required before preparing Meta user data.',
		};
	}
	if (
		getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status) &&
		!normalizeAndHashPhone(detail.leads?.phone_e164)
	) {
		return {
			errorCode: 'MISSING_LEAD_PHONE',
			errorMessage: 'A CRM lead stage needs a phone number to match the lead in Meta.',
		};
	}
	const crmLeadStage = getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status);
	if (
		crmLeadStage &&
		META_CRM_LEAD_STAGE_EVENTS[crmLeadStage].actionSource === 'chat' &&
		Date.now() - new Date(detail.created_at || 0).getTime() > META_CHAT_EVENT_MAX_AGE_MS
	) {
		return {
			errorCode: 'EVENT_TOO_OLD',
			errorMessage: 'Meta rejects chat events older than seven days.',
		};
	}
	if (isBrowserEvent(detail) && !session?.client_user_agent?.trim()) {
		return {
			errorCode: 'MISSING_CLIENT_USER_AGENT',
			errorMessage: 'Website events need the session user agent, which was not recorded.',
		};
	}
	return undefined;
}

/** Outbox statuses that mean the row was, or may still be, delivered to Meta. */
const NOT_SKIPPED_STATUSES = 'pending,sending,failed,sent,ambiguous';
/** Outbox statuses that mean the row may already have reached Meta. */
const MAY_HAVE_REACHED_META_STATUSES = 'sending,sent,ambiguous';
/** Outbox statuses that confirm the row already reached Meta. */
const DELIVERED_TO_META_STATUSES = 'sent,ambiguous';

/**
 * Meta does not deduplicate server Purchases without a shared event ID, so a lead gets one: the
 * confirmed-order Purchase replaces the later deposit Purchase, and a confirmed order marked after
 * the deposit Purchase already reached Meta is not sent again.
 */
async function findDuplicatePurchase(
	detail: OutboxDetail,
): Promise<{ errorCode: string; errorMessage: string } | undefined> {
	if (detail.event_name !== 'Purchase' || !detail.lead_id) return undefined;
	const confirmed = META_CRM_LEAD_STAGE_EVENTS.order_confirmed.triggerStatus;
	const isConfirmedOrder = detail.trigger_status === confirmed;
	const otherTrigger = isConfirmedOrder ? 'deposit_paid' : confirmed;
	const otherStatuses = isConfirmedOrder ? MAY_HAVE_REACHED_META_STATUSES : NOT_SKIPPED_STATUSES;
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `meta_conversion_events?lead_id=eq.${encodeURIComponent(detail.lead_id)}&event_name=eq.Purchase&trigger_status=eq.${otherTrigger}&status=in.(${otherStatuses})&id=neq.${encodeURIComponent(detail.id)}&select=id&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (rows.length === 0) return undefined;
	return isConfirmedOrder
		? {
				errorCode: 'PURCHASE_SENT_AT_DEPOSIT',
				errorMessage: 'The lead deposit Purchase may already have reached Meta.',
			}
		: {
				errorCode: 'PURCHASE_SENT_AT_ORDER_CONFIRMED',
				errorMessage: 'The lead Purchase goes out when the order is confirmed.',
			};
}

/**
 * A person gets one Lead in Meta. The «Aparta su fecha» form Lead (browser event, shared ID with
 * the Pixel) wins deterministically; the later qualified-lead CRM Lead is skipped whenever a
 * form Lead exists and has not been skipped (even if its CAPI row is pending or failed, since
 * the browser Pixel already delivered the Lead). Conversely, a form Lead is skipped only when the
 * CRM Lead has already been delivered to Meta (sent or ambiguous; never on sending, to prevent
 * mutual concurrent skip).
 */
async function findDuplicateLead(
	detail: OutboxDetail,
): Promise<{ errorCode: string; errorMessage: string } | undefined> {
	if (detail.event_name !== 'Lead' || !detail.lead_id) return undefined;
	const isCrmLead = detail.trigger_status === META_CRM_LEAD_STAGE_EVENTS.qualified.triggerStatus;
	const isFormLead = detail.trigger_status === 'form_submitted';
	if (!isCrmLead && !isFormLead) return undefined;
	const otherTrigger = isCrmLead
		? 'form_submitted'
		: META_CRM_LEAD_STAGE_EVENTS.qualified.triggerStatus;
	const otherStatuses = isCrmLead ? NOT_SKIPPED_STATUSES : DELIVERED_TO_META_STATUSES;
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `meta_conversion_events?lead_id=eq.${encodeURIComponent(detail.lead_id)}&event_name=eq.Lead&trigger_status=eq.${otherTrigger}&status=in.(${otherStatuses})&id=neq.${encodeURIComponent(detail.id)}&select=id&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (rows.length === 0) return undefined;
	return {
		errorCode: 'LEAD_ALREADY_SENT',
		errorMessage: 'This lead already has a Lead event in Meta.',
	};
}

export function hashSha256(val: string): string {
	return createHash('sha256').update(val.trim().toLowerCase()).digest('hex');
}

export function normalizeAndHashEmail(email?: string | null): string | undefined {
	const trimmed = email?.trim().toLowerCase();
	if (!trimmed || !trimmed.includes('@')) return undefined;
	return hashSha256(trimmed);
}

export function normalizeAndHashPhone(phoneE164?: string | null): string | undefined {
	const trimmed = phoneE164?.trim();
	if (!trimmed) return undefined;
	const digits = trimmed.replace(/\D/g, '');
	if (!digits) return undefined;
	return createHash('sha256').update(digits).digest('hex');
}

/**
 * Meta's name, city and state normalization: lowercase, no spaces, digits or punctuation. Meta's
 * docs recommend Roman a–z, while its own SDK keeps accented letters, so both spellings are
 * returned when they differ («Ciudad Juárez» → `ciudadjuárez`, `ciudadjuarez`).
 */
function normalizeMetaLetterVariants(value: string): string[] {
	const lower = value.normalize('NFC').toLowerCase();
	const accented = lower.replace(/[^\p{L}]/gu, '');
	const plain = lower
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[^a-z]/g, '');
	return [...new Set([accented, plain])].filter((variant) => variant.length > 0);
}

function hashMetaLetterVariants(values: readonly string[]): string[] {
	return [...new Set(values.flatMap(normalizeMetaLetterVariants))].map(hashSha256);
}

/** Spanish surname particles that belong to the surname after them («de la Garza»). */
const SURNAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'van', 'von']);

/**
 * Hashed `fn` and `ln` from a full name. The first word is the first name. Particles join the
 * surname after them, and the last name may be one or two surnames, so the last two surnames are
 * sent as `ln` candidates, a particle surname also without its particles
 * («Gloria de la Garza López» → fn `gloria`, ln `delagarza`, `garza` and `lópez`/`lopez`).
 */
export function normalizeAndHashName(fullName?: string | null): { fn?: string[]; ln?: string[] } {
	const words = (fullName ?? '')
		.split(/\s+/)
		.filter((word) => normalizeMetaLetterVariants(word).length > 0);
	if (words.length === 0) return {};
	const fn = hashMetaLetterVariants([words[0]]);

	const surnames: { joined: string; core: string }[] = [];
	let particles: string[] = [];
	for (const word of words.slice(1)) {
		if (SURNAME_PARTICLES.has(normalizeMetaLetterVariants(word).at(-1) ?? '')) {
			particles.push(word);
			continue;
		}
		surnames.push({ joined: [...particles, word].join(''), core: word });
		particles = [];
	}
	const lnSources = surnames.slice(-2).flatMap(({ joined, core }) => [joined, core]);
	const ln = hashMetaLetterVariants(lnSources);
	return ln.length > 0 ? { fn, ln } : { fn };
}

/** Hashed `ct` candidates (accented and plain) from a city name. */
export function normalizeAndHashCity(city?: string | null): string[] {
	return hashMetaLetterVariants(city ? [city] : []);
}

/**
 * Hashed `st` candidates for a listed Mexican city: its state's common and INEGI official names,
 * accented and plain («Saltillo» → `coahuila`, `coahuiladezaragoza`).
 */
export function normalizeAndHashStateForCity(city?: string | null): string[] {
	return hashMetaLetterVariants(getMexicanStateNames(findMexicanCity(city)));
}

export type BrowserConversionEventName = 'PageView' | 'ViewContent' | 'Contact' | 'Lead';

/** First-party tracking events whose Pixel standard event the server also delivers. */
const BROWSER_CONVERSION_TRIGGERS = {
	page_viewed: 'PageView',
	demo_viewed: 'ViewContent',
	package_viewed: 'ViewContent',
	whatsapp_contact_clicked: 'Contact',
	form_submitted: 'Lead',
} as const satisfies Record<string, BrowserConversionEventName>;

export type BrowserConversionTrigger = keyof typeof BROWSER_CONVERSION_TRIGGERS;

export function isBrowserConversionTrigger(
	eventName: string,
): eventName is BrowserConversionTrigger {
	return Object.hasOwn(BROWSER_CONVERSION_TRIGGERS, eventName);
}

export interface BrowserConversionInput {
	/** The first-party event; it picks the Meta event and is stored as trigger_status. */
	trigger: BrowserConversionTrigger;
	/** The tracking event UUID, which the Meta Pixel also sends as eventID. */
	eventId: string;
	sessionId: string;
	eventSourcePath: string;
	/**
	 * The capture form's customer: on its Lead and on every later browser event of the same
	 * session, so delivery adds the hashed phone.
	 */
	customerId?: string;
	leadId?: string;
	/** Explicit value override (for tests or custom leads); defaults to monthly estimated lead value for Contact/Lead. */
	value?: number | null;
	currency?: string;
}

/**
 * Queues a browser PageView, ViewContent, Contact or Lead for server delivery. A repeated event ID
 * keeps the first row, so a replayed ingestion never sends the event twice. Callers check marketing
 * consent first. Contact and Lead rows carry the monthly estimated lead value (or fallback).
 * Resolves to the new outbox row id, or null when the eventID was already queued, so the caller can
 * deliver it right away; the cron stays the fallback.
 */
export async function enqueueBrowserConversionEvent(
	input: BrowserConversionInput,
): Promise<string | null> {
	const eventName = BROWSER_CONVERSION_TRIGGERS[input.trigger];
	const isContactOrLead = eventName === 'Contact' || eventName === 'Lead';
	const value =
		input.value !== undefined
			? input.value
			: isContactOrLead
				? await getEstimatedLeadValue()
				: null;
	const currency = input.currency || 'MXN';

	const rows = await supabaseRestRequest<Array<{ id: string }> | null>({
		pathWithQuery: 'meta_conversion_events?on_conflict=event_id&select=id',
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=ignore-duplicates,return=representation',
		body: {
			event_name: eventName,
			event_id: input.eventId,
			trigger_status: input.trigger,
			session_id: input.sessionId,
			event_source_path: input.eventSourcePath.slice(0, 512),
			...(input.customerId ? { customer_id: input.customerId } : {}),
			...(input.leadId ? { lead_id: input.leadId } : {}),
			value,
			currency,
			status: 'pending',
		},
	});
	return Array.isArray(rows) && rows[0]?.id ? rows[0].id : null;
}

export async function processPendingMetaConversionEvents(): Promise<ProcessResult> {
	const nowStr = new Date().toISOString();
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `meta_conversion_events?status=in.(pending,failed)&or=(next_attempt_at.is.null,next_attempt_at.lte.${encodeURIComponent(nowStr)})&select=id&order=created_at.asc&limit=20`,
		method: 'GET',
		useServiceRole: true,
	});

	const result: ProcessResult = { processed: 0, failed: 0, skipped: 0, ambiguous: 0 };

	for (const row of rows) {
		try {
			const status = await deliverMetaConversionEvent(row.id);
			// 'not_claimed' intentionally not counted — another worker already claimed the event.
			if (status === 'sent') {
				result.processed++;
			} else if (status === 'skipped') {
				result.skipped++;
			} else if (status === 'failed') {
				result.failed++;
			} else if (status === 'ambiguous') {
				result.ambiguous++;
			}
		} catch (error) {
			console.error(`[meta-capi] Error processing outbox event ${row.id}:`, safeErr(error));
			result.failed++;
		}
	}

	return result;
}

async function fetchEventDetails(outboxId: string): Promise<OutboxDetail | null> {
	const details = await supabaseRestRequest<OutboxDetail[]>({
		pathWithQuery: `meta_conversion_events?id=eq.${encodeURIComponent(outboxId)}&select=id,event_name,event_id,trigger_status,order_id,customer_id,lead_id,session_id,event_source_path,created_at,value,currency,customers(email,phone_e164,display_name,city),sales_orders(session_id,deposit_paid_at,created_at),leads(consent_marketing,session_id,phone_e164,fbp,fbc,fbclid)`,
		method: 'GET',
		useServiceRole: true,
	});
	return details[0] || null;
}

async function fetchSessionDetails(sessionId: string): Promise<SessionDetail | null> {
	const sessionRows = await supabaseRestRequest<SessionDetail[]>({
		pathWithQuery: `visitor_sessions?id=eq.${encodeURIComponent(sessionId)}&select=id,visitor_id,fbp,fbc,fbclid,landing_path,client_ip_address,client_user_agent,consent_snapshot`,
		method: 'GET',
		useServiceRole: true,
	});
	return sessionRows[0] || null;
}

type UserData = Record<string, string | string[]>;

/** Hashed customer keys: email, phone, first and last name, city, state and the external ID. */
function buildIdentityKeys(detail: OutboxDetail, session: SessionDetail | null): UserData {
	const userData: UserData = {};

	const emailHash = normalizeAndHashEmail(detail.customers?.email);
	if (emailHash) {
		userData.em = [emailHash];
	}

	const phoneHash = normalizeAndHashPhone(detail.customers?.phone_e164);
	if (phoneHash) {
		userData.ph = [phoneHash];
	}

	Object.assign(userData, normalizeAndHashName(detail.customers?.display_name));

	const city = canonicalizeMexicanCity(detail.customers?.city);
	const cityHashes = normalizeAndHashCity(city);
	if (cityHashes.length > 0) {
		userData.ct = cityHashes;
	}
	const stateHashes = normalizeAndHashStateForCity(city);
	if (stateHashes.length > 0) {
		userData.st = stateHashes;
	}

	// The first-party visitor ID is shared by every event of the same browser; the customer ID
	// is the fallback when the order has no session.
	const externalId = session?.visitor_id?.trim() || detail.customer_id?.trim();
	if (externalId) {
		userData.external_id = [hashSha256(externalId)];
	}

	return userData;
}

/** Browser keys: Meta cookies, IP address and user agent. Meta requires the last two unhashed. */
function buildBrowserKeys(detail: OutboxDetail, session: SessionDetail | null): UserData {
	const userData: UserData = {};

	const fbp = session?.fbp || detail.leads?.fbp;
	if (fbp) {
		userData.fbp = fbp;
	}

	const fbc = session?.fbc || detail.leads?.fbc;
	if (fbc) {
		userData.fbc = fbc;
	}

	const clientIpAddress = session?.client_ip_address?.trim();
	if (clientIpAddress) {
		userData.client_ip_address = clientIpAddress;
	}

	const clientUserAgent = session?.client_user_agent?.trim();
	if (clientUserAgent) {
		userData.client_user_agent = clientUserAgent;
	}

	return userData;
}

/**
 * Every customer is served in Mexico. Meta asks for the country on every event, even when all
 * customers share it, as an ISO 3166-1 alpha-2 code in lowercase, hashed.
 */
const META_CUSTOMER_COUNTRY = 'mx';
const META_CUSTOMER_COUNTRY_HASH = hashSha256(META_CUSTOMER_COUNTRY);

function buildUserData(detail: OutboxDetail, session: SessionDetail | null): UserData {
	const country = [META_CUSTOMER_COUNTRY_HASH];
	if (getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status)) {
		const userData: UserData = {};
		const phoneHash = normalizeAndHashPhone(detail.leads?.phone_e164);
		if (phoneHash) userData.ph = [phoneHash];
		if (detail.leads?.fbp) userData.fbp = detail.leads.fbp;
		if (detail.leads?.fbc) userData.fbc = detail.leads.fbc;
		userData.country = country;
		return userData;
	}
	return { ...buildIdentityKeys(detail, session), ...buildBrowserKeys(detail, session), country };
}

function resolveEventSourceUrl(path: string | null | undefined): string {
	if (!path?.startsWith('/')) {
		return `${SITE_ORIGIN}/`;
	}
	const testUrl = `${SITE_ORIGIN}${path}`;
	try {
		const classification = classifyTrackingRoute(testUrl);
		if (classification.metaAllowed) {
			return testUrl;
		}
	} catch {
		// Fallback
	}
	return `${SITE_ORIGIN}/`;
}

function buildCustomData(
	detail: OutboxDetail,
	crmLeadStage: string | undefined,
): Record<string, unknown> | undefined {
	const valueData =
		detail.value !== null && detail.value !== undefined
			? { value: Number(detail.value) || 0, currency: detail.currency || 'MXN' }
			: undefined;
	if (!crmLeadStage) return valueData;
	return {
		event_source: 'crm',
		lead_event_source: META_CRM_LEAD_EVENT_SOURCE,
		lead_stage: crmLeadStage,
		...valueData,
	};
}

function buildEventPayload(
	detail: OutboxDetail,
	session: SessionDetail | null,
): { eventData: Record<string, unknown>; payloadHash: string } {
	const userData = buildUserData(detail, session);
	const browserEvent = isBrowserEvent(detail);
	const crmLeadStage = getMetaCrmLeadStageFromTriggerStatus(detail.trigger_status);
	const eventSourceUrl = crmLeadStage
		? undefined
		: resolveEventSourceUrl(browserEvent ? detail.event_source_path : session?.landing_path);

	// A browser row is enqueued while the click is ingested and a CompleteRegistration row when the
	// client submits the invitation data form, so their creation time is the event time.
	const eventTime =
		(crmLeadStage ||
		browserEvent ||
		detail.event_name === COMPLETE_REGISTRATION_EVENT_NAME ||
		detail.event_name === ORDER_SETTLED_EVENT_NAME
			? detail.created_at
			: detail.sales_orders?.deposit_paid_at || detail.sales_orders?.created_at) ||
		new Date().toISOString();
	const eventTimeUnix = Math.floor(new Date(eventTime).getTime() / 1000);

	const eventData: Record<string, unknown> = {
		event_name: detail.event_name || 'Purchase',
		event_time: eventTimeUnix,
		event_id: detail.event_id,
		action_source: browserEvent
			? 'website'
			: crmLeadStage
				? META_CRM_LEAD_STAGE_EVENTS[crmLeadStage].actionSource
				: META_PURCHASE_ACTION_SOURCE,
		...(eventSourceUrl ? { event_source_url: eventSourceUrl } : {}),
		user_data: userData,
	};
	const customData = buildCustomData(detail, crmLeadStage);
	if (customData) eventData.custom_data = customData;

	const payloadHash = createHash('sha256').update(JSON.stringify(eventData)).digest('hex');

	return { eventData, payloadHash };
}

async function dispatchCapiPayload(
	pixelId: string,
	accessToken: string,
	requestBody: Record<string, unknown>,
): Promise<ProviderResult> {
	// The token travels in the JSON body so it never reaches URL logs.
	const metaUrl = `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${encodeURIComponent(pixelId)}/events`;
	const response = await fetch(metaUrl, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
		},
		body: JSON.stringify({ ...requestBody, access_token: accessToken }),
		signal: AbortSignal.timeout(META_CAPI_REQUEST_TIMEOUT_MS),
	});

	let responseJson: Record<string, unknown> = {};
	try {
		const parsed = await response.json();
		if (typeof parsed === 'object' && parsed !== null) {
			responseJson = parsed as Record<string, unknown>;
		}
	} catch {
		// Ignore
	}
	if (response.ok) {
		return {
			ok: true,
			eventsReceived:
				typeof responseJson.events_received === 'number'
					? responseJson.events_received
					: undefined,
			traceId:
				typeof responseJson.fbtrace_id === 'string'
					? responseJson.fbtrace_id.slice(0, 200)
					: undefined,
			message:
				typeof responseJson.message === 'string'
					? responseJson.message.slice(0, 500)
					: undefined,
		};
	}

	const errorInfo = (responseJson.error as Record<string, unknown>) || {};
	const errorCode = String(errorInfo.code || response.status);
	const errorMessage = sanitizeProviderError(
		typeof errorInfo.message === 'string' ? errorInfo.message : 'Meta CAPI request failed.',
	);
	return { ok: false, errorCode, errorMessage };
}

interface MetaCredentials {
	accessToken: string;
	pixelId: string;
}

function resolveMetaCredentials(): MetaCredentials | null {
	const accessToken = getEnv('META_CAPI_ACCESS_TOKEN')?.trim();
	const pixelId = getEnv('META_PIXEL_ID')?.trim() || getEnv('PUBLIC_META_PIXEL_ID')?.trim();
	if (!accessToken || !pixelId) {
		return null;
	}
	return { accessToken, pixelId };
}

interface MetaDeliveryConfiguration {
	mode: 'disabled' | 'test' | 'production';
	productionBlocked: boolean;
}

function resolveDeliveryConfiguration(): MetaDeliveryConfiguration {
	const mode = getEnv('META_CAPI_DELIVERY_MODE')?.trim().toLowerCase();
	if (mode === 'test') return { mode: 'test', productionBlocked: false };
	if (mode === 'production') {
		return isProductionDeployment()
			? { mode: 'production', productionBlocked: false }
			: { mode: 'disabled', productionBlocked: true };
	}
	return { mode: 'disabled', productionBlocked: false };
}

/** False when META_CAPI_DELIVERY_MODE would mark every claimed row as skipped. */
export function isMetaCapiDeliveryEnabled(): boolean {
	return resolveDeliveryConfiguration().mode !== 'disabled';
}

function resolveTestEventCode(mode: 'disabled' | 'test' | 'production'): string | null {
	const code = getEnv('META_TEST_EVENT_CODE')?.trim();
	return mode === 'test' && !code ? null : code || null;
}

export async function deliverMetaConversionEvent(
	outboxId: string,
): Promise<'sent' | 'failed' | 'skipped' | 'ambiguous' | 'not_claimed' | 'lost_claim'> {
	const now = new Date().toISOString();
	const claimId = randomUUID();
	const initialUpdate = await supabaseRestRequest<ClaimedOutboxRow[]>({
		pathWithQuery: 'rpc/claim_meta_conversion_event',
		method: 'POST',
		useServiceRole: true,
		body: {
			p_event_id: outboxId,
			p_claim_id: claimId,
			p_now: now,
			p_lease_seconds: 120,
		},
	});

	const outboxRow = initialUpdate[0];
	if (!outboxRow) {
		return 'not_claimed';
	}

	const attemptCount = outboxRow.attempt_count;
	const deliveryConfiguration = resolveDeliveryConfiguration();
	const deliveryMode = deliveryConfiguration.mode;

	if (deliveryMode === 'disabled') {
		const errorCode = 'DELIVERY_DISABLED';
		const errorMessage = deliveryConfiguration.productionBlocked
			? 'Meta CAPI production delivery requires CELEBRA_DEPLOY_ENV=production.'
			: 'La entrega CAPI está desactivada en la configuración del entorno (META_CAPI_DELIVERY_MODE).';
		return finalizeClaim(
			outboxId,
			'skipped',
			attemptCount,
			errorCode,
			errorMessage,
			undefined,
			claimId,
		);
	}

	const detail = await fetchEventDetails(outboxId);
	if (!detail) {
		return finalizeClaim(
			outboxId,
			'failed',
			attemptCount,
			'DATA_ERROR',
			'Failed to retrieve event details.',
			undefined,
			claimId,
		);
	}

	const sessionId = resolveSessionId(detail);
	const session = sessionId ? await fetchSessionDetails(sessionId) : null;

	const ineligibility =
		getDeliveryIneligibility(detail, session) ??
		(await findTestQaClassification(detail)) ??
		(await findDuplicatePurchase(detail)) ??
		(await findDuplicateLead(detail));
	if (ineligibility) {
		return finalizeClaim(
			outboxId,
			'skipped',
			attemptCount,
			ineligibility.errorCode,
			ineligibility.errorMessage,
			undefined,
			claimId,
		);
	}

	const credentials = resolveMetaCredentials();
	if (!credentials) {
		return finalizeClaim(
			outboxId,
			'failed',
			attemptCount,
			'CONFIG_ERROR',
			'Missing environment configuration (META_CAPI_ACCESS_TOKEN or META_PIXEL_ID).',
			undefined,
			claimId,
		);
	}

	const { eventData, payloadHash } = buildEventPayload(detail, session);

	const testEventCode = resolveTestEventCode(deliveryMode);
	if (deliveryMode === 'test' && !testEventCode) {
		return finalizeClaim(
			outboxId,
			'failed',
			attemptCount,
			'CONFIG_ERROR',
			'Missing META_TEST_EVENT_CODE in test mode.',
			undefined,
			claimId,
		);
	}

	const requestBody: Record<string, unknown> = {
		data: [eventData],
	};

	if (deliveryMode === 'test' && testEventCode) {
		requestBody.test_event_code = testEventCode;
	}

	let providerAccepted = false;
	try {
		const result = await dispatchCapiPayload(
			credentials.pixelId,
			credentials.accessToken,
			requestBody,
		);
		if (result.ok) {
			providerAccepted = true;
			try {
				return await finalizeClaim(
					outboxId,
					'sent',
					attemptCount,
					undefined,
					undefined,
					payloadHash,
					claimId,
					result,
				);
			} catch (persistenceError) {
				return finalizeClaim(
					outboxId,
					'ambiguous',
					attemptCount,
					'PERSISTENCE_AFTER_ACCEPTANCE_FAILED',
					sanitizeProviderError(persistenceError),
					payloadHash,
					claimId,
					result,
				);
			}
		} else {
			return finalizeClaim(
				outboxId,
				'failed',
				attemptCount,
				result.errorCode,
				result.errorMessage,
				payloadHash,
				claimId,
			);
		}
	} catch (err) {
		if (providerAccepted) {
			return 'lost_claim';
		}
		return finalizeDispatchFailure(outboxId, attemptCount, err, payloadHash, claimId);
	}
}

async function finalizeDispatchFailure(
	outboxId: string,
	attemptCount: number,
	error: unknown,
	payloadHash: string,
	claimId: string,
): Promise<'sent' | 'failed' | 'skipped' | 'ambiguous' | 'lost_claim'> {
	const errorName =
		typeof error === 'object' && error !== null && 'name' in error ? error.name : undefined;
	if (errorName === 'TimeoutError' || errorName === 'AbortError') {
		return finalizeClaim(
			outboxId,
			'ambiguous',
			attemptCount,
			'META_REQUEST_TIMEOUT',
			`Meta CAPI request timed out after ${META_CAPI_REQUEST_TIMEOUT_MS} ms; delivery outcome is unknown.`,
			payloadHash,
			claimId,
		);
	}
	return finalizeClaim(
		outboxId,
		'failed',
		attemptCount,
		'NETWORK_ERROR',
		sanitizeProviderError(error),
		payloadHash,
		claimId,
	);
}

async function finalizeClaim(
	id: string,
	status: 'sent' | 'failed' | 'skipped' | 'ambiguous',
	attemptCount: number,
	errorCode?: string,
	errorMessage?: string,
	payloadHash?: string,
	claimId?: string,
	providerResult: ProviderResult = { ok: false },
): Promise<'sent' | 'failed' | 'skipped' | 'ambiguous' | 'lost_claim'> {
	if (!claimId) throw new Error('CAPI completion requires an active claim id.');
	const nextAttemptAt =
		status === 'failed'
			? new Date(
					Date.now() + Math.min(240, Math.pow(2, attemptCount) * 5) * 60 * 1000,
				).toISOString()
			: null;
	const rows = await supabaseRestRequest<FinalizedOutboxRow[]>({
		pathWithQuery: 'rpc/finalize_meta_conversion_event',
		method: 'POST',
		useServiceRole: true,
		body: {
			p_event_id: id,
			p_claim_id: claimId,
			p_status: status,
			p_now: new Date().toISOString(),
			p_payload_hash: payloadHash ?? null,
			p_error_code: errorCode?.slice(0, 120) ?? null,
			p_error_message: errorMessage ? sanitizeProviderError(errorMessage) : null,
			p_next_attempt_at: nextAttemptAt,
			p_provider_events_received: providerResult.eventsReceived ?? null,
			p_provider_trace_id: providerResult.traceId?.slice(0, 200) ?? null,
			p_provider_message: providerResult.message
				? sanitizeProviderError(providerResult.message)
				: null,
		},
	});
	if (!rows[0]) {
		console.warn(`[meta-capi] Lost claim while finalizing event ${id}.`);
		return 'lost_claim';
	}
	return status;
}

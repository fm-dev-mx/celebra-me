import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { loadCommercialRows } from '@/lib/tracking/commercial-pagination.server';
import { commercialDate } from '@/lib/tracking/commercial-period';
import { resolvePublicSiteOrigin } from '@/lib/invitation/social-metadata';
import { getUsableWhatsAppE164 } from './phone';
import {
	QUOTE_REMINDER_ACTION,
	QUOTE_REMINDER_DELAY_MS,
	type QuoteReminderItem,
} from './quote-reminders';
import type { CrmTimelineEntry } from './crm-timeline.service';

interface ReminderLead {
	id: string;
	lead_code: string;
	name: string | null;
	stage: string;
	customer_id: string | null;
	session_id: string | null;
	phone: string | null;
	phone_e164: string | null;
	consent_contact: boolean;
	created_at: string;
	updated_at: string;
}
interface ReminderAudit {
	id: string;
	target_id: string;
	created_at: string;
}

interface ReminderOrder {
	id: string;
	lead_id: string | null;
	customer_id: string | null;
	status: string;
	event_date: string | null;
	confirmed_at: string | null;
	created_at: string;
	updated_at: string;
}

const CONFIRMED_STATUSES = ['confirmed', 'deposit_paid', 'paid'];

/**
 * A quote nobody answered: still open, for an event yet to come, and with no order confirmed after
 * it. Someone with two quotes who accepted one has answered both, whichever was made first.
 */
function hasOpenQuote(orders: ReminderOrder[], lostLeads: Set<string>, today: string): boolean {
	return orders.some(
		(quote) =>
			quote.status === 'quoted' &&
			!(quote.lead_id && lostLeads.has(quote.lead_id)) &&
			!(quote.event_date && quote.event_date < today) &&
			!orders.some(
				(row) =>
					CONFIRMED_STATUSES.includes(row.status) &&
					Date.parse(row.confirmed_at ?? row.created_at) >= Date.parse(quote.created_at),
			),
	);
}

/**
 * The quotes are the orders registered as one: the `quoted` status of a lead is never written.
 * A quote without a folio is left out, because the permission to contact lives in the lead.
 */
async function loadReminderCandidates(now: number) {
	const [leads, followups, sessions, events, orders, audits, classifications] = await Promise.all(
		[
			loadCommercialRows<ReminderLead>(
				'leads?select=id,lead_code,name,stage,customer_id,session_id,phone,phone_e164,consent_contact,created_at,updated_at',
			),
			loadCommercialRows<{ id: string; lead_id: string; occurred_at: string }>(
				'commercial_demo_followups?select=id,lead_id,occurred_at',
			),
			loadCommercialRows<{ id: string; last_seen_at: string }>(
				'visitor_sessions?is_internal=is.false&select=id,last_seen_at',
			),
			loadCommercialRows<{
				id: string;
				occurred_at: string;
				event_properties: { lead_code?: string };
			}>(
				'tracking_events?is_internal=is.false&event_properties->>lead_code=not.is.null&select=id,occurred_at,event_properties',
			),
			loadCommercialRows<ReminderOrder>(
				'sales_orders?select=id,lead_id,customer_id,status,event_date,confirmed_at,created_at,updated_at',
			),
			loadCommercialRows<ReminderAudit>(
				'audit_logs?target_table=eq.leads&select=id,target_id,created_at',
			),
			loadCommercialRows<{ id: string; record_type: string; record_id: string }>(
				'commercial_record_classifications?classification=eq.test_qa&revoked_at=is.null&select=id,record_type,record_id',
			),
		],
	);
	const classified = new Set(classifications.map((row) => `${row.record_type}:${row.record_id}`));
	const reminded = new Set<string>();
	const lostLeads = new Set(leads.filter(({ stage }) => stage === 'lost').map(({ id }) => id));
	const today = commercialDate(new Date(now));
	return leads
		.filter(({ id }) => !lostLeads.has(id))
		.sort((a, b) => b.created_at.localeCompare(a.created_at))
		.flatMap((lead) => {
			if (classified.has(`lead:${lead.id}`) || classified.has(`customer:${lead.customer_id}`))
				return [];
			const relatedOrders = orders.filter(
				(row) =>
					!classified.has(`sales_order:${row.id}`) &&
					(row.lead_id === lead.id ||
						(lead.customer_id && row.customer_id === lead.customer_id)),
			);
			if (!hasOpenQuote(relatedOrders, lostLeads, today)) return [];
			// A client with several folios is reminded once, through the latest.
			const person = lead.customer_id ?? lead.id;
			if (reminded.has(person)) return [];
			reminded.add(person);
			const timestamps = [
				lead.created_at,
				lead.updated_at,
				...followups.filter((row) => row.lead_id === lead.id).map((row) => row.occurred_at),
				...sessions
					.filter((row) => row.id === lead.session_id)
					.map((row) => row.last_seen_at),
				...events
					.filter((row) => row.event_properties?.lead_code === lead.lead_code)
					.map((row) => row.occurred_at),
				...relatedOrders.map((row) => row.updated_at),
				...audits.filter((row) => row.target_id === lead.id).map((row) => row.created_at),
			];
			// Incomplete dates must not turn an uncertain opportunity into a reminder candidate.
			const times = timestamps.map(Date.parse);
			if (times.some((time) => !Number.isFinite(time))) return [];
			const lastActivity = Math.max(...times);
			if (lastActivity > now - QUOTE_REMINDER_DELAY_MS) return [];
			return [{ lead, lastActivityAt: new Date(lastActivity).toISOString() }];
		})
		.sort((a, b) => a.lastActivityAt.localeCompare(b.lastActivityAt));
}

export async function loadQuoteReminders(now = Date.now()): Promise<QuoteReminderItem[]> {
	return (await loadReminderCandidates(now)).map(({ lead, lastActivityAt }) => ({
		id: lead.id,
		leadCode: lead.lead_code,
		name: lead.name,
		customerId: lead.customer_id,
		lastActivityAt,
		canRemind:
			lead.consent_contact && Boolean(getUsableWhatsAppE164(lead.phone_e164, lead.phone)),
	}));
}

export function buildQuoteReminderIdempotencyKey(leadId: string, now = Date.now()) {
	const day = new Date(now).toISOString().slice(0, 10);
	return `quote-reminder:${leadId}:${day}`;
}

export async function buildQuoteReminderAuditId(idempotencyKey: string) {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(idempotencyKey));
	const hex = Array.from(new Uint8Array(digest), (byte) =>
		byte.toString(16).padStart(2, '0'),
	).join('');
	const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function prepareQuoteReminder(input: { leadId: string }, actorId: string) {
	const now = Date.now();
	const idempotencyKey = buildQuoteReminderIdempotencyKey(input.leadId, now);
	const auditId = await buildQuoteReminderAuditId(idempotencyKey);
	const existing = await supabaseRestRequest<ReminderAudit[]>({
		pathWithQuery: `audit_logs?id=eq.${encodeURIComponent(auditId)}&select=id,target_id,created_at&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (existing[0])
		throw new ApiError(
			409,
			'conflict',
			'El recordatorio ya fue preparado. Actualice el historial.',
		);
	const candidate = (await loadReminderCandidates(now)).find(
		({ lead }) => lead.id === input.leadId,
	);
	if (!candidate)
		throw new ApiError(
			409,
			'conflict',
			'La cotización ya no requiere recordatorio. Actualice la lista.',
		);
	const { lead } = candidate;
	const digits = getUsableWhatsAppE164(lead.phone_e164, lead.phone);
	if (!lead.consent_contact || !digits)
		throw new ApiError(
			400,
			'bad_request',
			'Se requiere permiso de contacto y un teléfono con código de país.',
		);
	const link = new URL('/', resolvePublicSiteOrigin());
	link.searchParams.set('lead_code', lead.lead_code);
	link.searchParams.set('utm_source', 'whatsapp');
	link.searchParams.set('utm_medium', 'manual');
	link.searchParams.set('utm_campaign', 'quote_reminder');
	const message = `Hola${lead.name ? `, ${lead.name}` : ''}. ¿Desea continuar con la cotización de su invitación? Puede revisar las opciones aquí: ${link.href}\nFolio ${lead.lead_code}`;
	const whatsappUrl = `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
	// A durable audit is required before offering the manual draft. Never claim delivery.
	const rows = await supabaseRestRequest<ReminderAudit[]>({
		pathWithQuery: 'audit_logs?on_conflict=id&select=id,target_id,created_at',
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=ignore-duplicates,return=representation',
		body: {
			id: auditId,
			actor_id: actorId,
			action: QUOTE_REMINDER_ACTION,
			target_table: 'leads',
			target_id: lead.id,
			new_data: { lead_code: lead.lead_code, idempotency_key: idempotencyKey },
		},
	});
	if (!rows[0])
		throw new ApiError(
			409,
			'conflict',
			'El recordatorio ya fue preparado. Actualice el historial.',
		);
	return { whatsappUrl, entry: reminderTimelineEntry(rows[0]) };
}

function reminderTimelineEntry(row: ReminderAudit): CrmTimelineEntry {
	return {
		id: `quote-reminder:${row.id}`,
		eventType: 'quote_reminder_prepared',
		label: 'Recordatorio preparado',
		description: 'Se preparó un borrador manual de WhatsApp. El envío no está confirmado.',
		occurredAt: row.created_at,
	};
}

export async function loadQuoteReminderTimeline(filter: {
	customerId?: string;
	leadId?: string;
}): Promise<CrmTimelineEntry[]> {
	const leads = filter.leadId
		? [{ id: filter.leadId }]
		: await loadCommercialRows<{ id: string }>(
				`leads?customer_id=eq.${encodeURIComponent(filter.customerId!)}&select=id`,
			);
	const ids = new Set(leads.map((lead) => lead.id));
	if (!ids.size) return [];
	const rows = await loadCommercialRows<ReminderAudit>(
		`audit_logs?target_table=eq.leads&action=eq.${QUOTE_REMINDER_ACTION}&select=id,target_id,created_at`,
	);
	return rows.filter((row) => ids.has(row.target_id)).map(reminderTimelineEntry);
}

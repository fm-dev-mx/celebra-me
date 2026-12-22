/** Server-only: reads service-role tables. Never import from a client island. */
import type { DemoFollowupRow } from '@/lib/commercial/demo-followup';
import { safeErr } from '@/lib/server/safe-error';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { excludeClassifiedTestRecords } from './commercial-classification';
import { readAllPages } from './commercial-pagination.server';
import { commercialPeriod } from './commercial-period';
import { loadTestRecords } from './commercial-test-records.server';
import {
	buildDemoReport,
	DEMO_REPORT_EVENTS,
	type DemoMetricEvent,
	type DemoPayment,
	type DemoReport,
} from './demo-conversion-report';

export const DEMO_REPORT_DAYS = 30;

type Period = ReturnType<typeof commercialPeriod>;

/** The lead's customer comes along because a QA customer also makes its leads QA. */
interface LeadCustomer {
	leads: { customer_id: string | null } | null;
}

function loadEvents(period: Period): Promise<DemoMetricEvent[]> {
	return readAllPages<DemoMetricEvent>(
		`tracking_events?select=session_id,event_name,event_properties,occurred_at&event_name=in.(${DEMO_REPORT_EVENTS.join(',')})&is_internal=eq.false&occurred_at=gte.${encodeURIComponent(period.start)}&occurred_at=lt.${encodeURIComponent(period.end)}&order=id.asc`,
	);
}

/** Openings are unmeasured before the first one was stored; zero would be a false reading. */
async function loadOpeningsSince(): Promise<string | null> {
	const rows = await supabaseRestRequest<Array<{ occurred_at: string }>>({
		pathWithQuery:
			'tracking_events?select=occurred_at&event_name=eq.envelope_opened&is_internal=eq.false&order=occurred_at.asc&limit=1',
		useServiceRole: true,
	});
	return rows[0]?.occurred_at ?? null;
}

/** Unreadable follow-ups are unknown, never an empty funnel. */
async function loadFollowups(): Promise<(DemoFollowupRow & LeadCustomer)[] | null> {
	try {
		return await readAllPages<DemoFollowupRow & LeadCustomer>(
			'commercial_demo_followups?select=id,lead_id,demo_slug,action,loss_reason,occurred_at,leads(customer_id)&order=id.asc',
		);
	} catch (error) {
		console.error('[commercial-demos] Unable to load follow-ups.', safeErr(error));
		return null;
	}
}

export async function loadDemoReport(slugs: string[], now = new Date()): Promise<DemoReport> {
	const period = commercialPeriod(DEMO_REPORT_DAYS, now);
	const [events, openingsSince, followups, payments, testRecords] = await Promise.all([
		loadEvents(period),
		loadOpeningsSince(),
		loadFollowups(),
		readAllPages<DemoPayment & LeadCustomer & { id: string; customer_id: string | null }>(
			`sales_orders?select=id,lead_id,customer_id,deposit_paid_at,leads(customer_id)&status=in.(deposit_paid,paid)&is_past_sale=is.false&deposit_paid_at=gte.${encodeURIComponent(period.start)}&deposit_paid_at=lt.${encodeURIComponent(period.end)}&order=id.asc`,
		),
		loadTestRecords(),
	]);
	const isRealLead = (row: LeadCustomer & { lead_id: string | null }) =>
		excludeClassifiedTestRecords(
			{
				leads: [{ id: row.lead_id ?? undefined, customer_id: row.leads?.customer_id }],
				orders: [],
				conversions: [],
			},
			testRecords,
		).leads.length > 0;
	return buildDemoReport({
		slugs,
		events,
		activities: followups?.filter(isRealLead) ?? null,
		payments: excludeClassifiedTestRecords(
			{ leads: [], orders: payments, conversions: [] },
			testRecords,
		).orders.filter(isRealLead),
		period,
		openingsSince,
	});
}

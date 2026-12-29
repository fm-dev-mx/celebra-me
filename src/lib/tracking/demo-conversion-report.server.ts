/** Server-only: reads service-role tables. Never import from a client island. */
import { supabaseRestRequest } from '@/lib/server/supabase';
import { readAllPages } from './commercial-pagination.server';
import { commercialPeriod } from './commercial-period';
import {
	buildDemoReport,
	DEMO_REPORT_EVENTS,
	type DemoMetricEvent,
	type DemoReport,
} from './demo-conversion-report';

export const DEMO_REPORT_DAYS = 30;

type Period = ReturnType<typeof commercialPeriod>;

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

export async function loadDemoReport(slugs: string[], now = new Date()): Promise<DemoReport> {
	const [events, openingsSince] = await Promise.all([
		loadEvents(commercialPeriod(DEMO_REPORT_DAYS, now)),
		loadOpeningsSince(),
	]);
	return buildDemoReport({ slugs, events, openingsSince });
}

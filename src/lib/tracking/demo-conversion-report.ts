/** The only stored events this report reads. */
export const DEMO_REPORT_EVENTS = [
	'page_viewed',
	'demo_viewed',
	'envelope_opened',
	'whatsapp_contact_clicked',
] as const;

export interface DemoMetricEvent {
	session_id: string | null;
	event_name: string;
	occurred_at: string;
	event_properties: Record<string, unknown>;
}
export interface DemoInventoryItem {
	slug: string;
	title: string;
	eventType: string;
}

/** A repository demo with its public route, for the dashboard demo catalog. */
export interface DemoLinkItem extends DemoInventoryItem {
	invitationTitle: string;
	href: string;
	inShowroom: boolean;
}

/** Unique sessions of the whole site, not of one demo. */
interface SiteFigures {
	sessions: number;
	demoSessions: number;
	whatsappSessions: number;
}

export interface DemoFigures {
	/** Null while no demo at all was measured in the period; otherwise a real zero. */
	views: number | null;
	/** Sessions that opened the envelope; null while no view of this demo could measure it. */
	opened: { sessions: number; of: number } | null;
	/** Sessions that tapped WhatsApp on the demo or on its showroom card. */
	contacted: number | null;
}

export interface DemoReport {
	site: SiteFigures;
	/** By demo slug. */
	demos: Record<string, DemoFigures>;
}

interface DemoReportSources {
	slugs: string[];
	events: DemoMetricEvent[];
	/** Instant of the first stored envelope opening; null while none has been measured. */
	openingsSince: string | null;
}

function sessionsWith(events: DemoMetricEvent[], name: (typeof DEMO_REPORT_EVENTS)[number]) {
	return new Set(
		events
			.filter((event) => event.event_name === name && event.session_id)
			.map((event) => event.session_id),
	);
}

export function buildDemoReport(sources: DemoReportSources): DemoReport {
	const { events, openingsSince } = sources;
	const openingsStart = openingsSince === null ? Infinity : Date.parse(openingsSince);
	const measured = events.some((event) => event.event_name === 'demo_viewed');

	const figures = (slug: string): DemoFigures => {
		const own = events.filter((event) => event.event_properties.demo_slug === slug);
		// Only views since openings are measured count, so older visits never read as unopened.
		const measurable = sessionsWith(
			own.filter((event) => Date.parse(event.occurred_at) >= openingsStart),
			'demo_viewed',
		);
		const opened = [...sessionsWith(own, 'envelope_opened')].filter((id) => measurable.has(id));
		return {
			views: measured
				? own.filter((event) => event.event_name === 'demo_viewed').length
				: null,
			opened: measurable.size ? { sessions: opened.length, of: measurable.size } : null,
			contacted: measured ? sessionsWith(own, 'whatsapp_contact_clicked').size : null,
		};
	};

	return {
		site: {
			sessions: sessionsWith(events, 'page_viewed').size,
			demoSessions: sessionsWith(events, 'demo_viewed').size,
			whatsappSessions: sessionsWith(events, 'whatsapp_contact_clicked').size,
		},
		demos: Object.fromEntries(sources.slugs.map((slug) => [slug, figures(slug)])),
	};
}

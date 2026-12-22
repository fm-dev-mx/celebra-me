import type { DemoFollowupRow } from '@/lib/commercial/demo-followup';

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

export interface DemoPayment {
	lead_id: string | null;
	deposit_paid_at: string | null;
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
	/** Null when the manual follow-ups could not be read. */
	followup: {
		shared: number;
		received: number;
		quoted: number;
		paid: number;
		lost: number;
	} | null;
}

export interface DemoReport {
	site: SiteFigures;
	/** By demo slug. */
	demos: Record<string, DemoFigures>;
	/** Deposits whose lead was sent several demos, or none; null without follow-ups. */
	unattributedPayments: number | null;
}

interface DemoReportSources {
	slugs: string[];
	events: DemoMetricEvent[];
	/** Every follow-up, or null when they could not be read. */
	activities: DemoFollowupRow[] | null;
	payments: DemoPayment[];
	period: { start: string; end: string };
	/** Instant of the first stored envelope opening; null while none has been measured. */
	openingsSince: string | null;
}

/** Attribution requires a recorded share before payment, with no competing demo. */
function paymentDemo(payment: DemoPayment, activities: DemoFollowupRow[]): string | null {
	if (!payment.lead_id || !payment.deposit_paid_at) return null;
	const paidAt = Date.parse(payment.deposit_paid_at);
	const shared = new Set(
		activities
			.filter(
				(row) =>
					row.lead_id === payment.lead_id &&
					row.action === 'demo_shared' &&
					Date.parse(row.occurred_at) <= paidAt,
			)
			.map((row) => row.demo_slug),
	);
	return shared.size === 1 ? [...shared][0] : null;
}

function sessionsWith(events: DemoMetricEvent[], name: (typeof DEMO_REPORT_EVENTS)[number]) {
	return new Set(
		events
			.filter((event) => event.event_name === name && event.session_id)
			.map((event) => event.session_id),
	);
}

export function buildDemoReport(sources: DemoReportSources): DemoReport {
	const { events, activities, payments, openingsSince } = sources;
	const openingsStart = openingsSince === null ? Infinity : Date.parse(openingsSince);
	const start = Date.parse(sources.period.start);
	const end = Date.parse(sources.period.end);
	// A demo can be shared before the period and paid inside it, so payments use every follow-up.
	const recent = activities?.filter((row) => {
		const at = Date.parse(row.occurred_at);
		return at >= start && at < end;
	});
	const measured = events.some((event) => event.event_name === 'demo_viewed');
	const paidDemos = activities && payments.map((payment) => paymentDemo(payment, activities));

	const figures = (slug: string): DemoFigures => {
		const own = events.filter((event) => event.event_properties.demo_slug === slug);
		// Only views since openings are measured count, so older visits never read as unopened.
		const measurable = sessionsWith(
			own.filter((event) => Date.parse(event.occurred_at) >= openingsStart),
			'demo_viewed',
		);
		const opened = [...sessionsWith(own, 'envelope_opened')].filter((id) => measurable.has(id));
		const leads = (action: DemoFollowupRow['action']) =>
			new Set(
				recent
					?.filter((row) => row.demo_slug === slug && row.action === action)
					.map((row) => row.lead_id),
			).size;
		return {
			views: measured
				? own.filter((event) => event.event_name === 'demo_viewed').length
				: null,
			opened: measurable.size ? { sessions: opened.length, of: measurable.size } : null,
			contacted: measured ? sessionsWith(own, 'whatsapp_contact_clicked').size : null,
			followup: paidDemos && {
				shared: leads('demo_shared'),
				received: leads('contact_received'),
				quoted: leads('quote_sent'),
				lost: leads('lost'),
				paid: new Set(
					payments
						.filter((_, index) => paidDemos[index] === slug)
						.map((payment) => payment.lead_id),
				).size,
			},
		};
	};

	return {
		site: {
			sessions: sessionsWith(events, 'page_viewed').size,
			demoSessions: sessionsWith(events, 'demo_viewed').size,
			whatsappSessions: sessionsWith(events, 'whatsapp_contact_clicked').size,
		},
		demos: Object.fromEntries(sources.slugs.map((slug) => [slug, figures(slug)])),
		unattributedPayments: paidDemos && paidDemos.filter((demo) => demo === null).length,
	};
}

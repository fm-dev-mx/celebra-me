import { commercialPeriod } from '@/lib/tracking/commercial-period';
import {
	buildDemoReport,
	type DemoMetricEvent,
	type DemoPayment,
} from '@/lib/tracking/demo-conversion-report';
import { presentDemos } from '@/lib/tracking/demo-view';
import type { DemoFollowupRow } from '@/lib/commercial/demo-followup';

const slugs = ['demo-0', 'demo-1'];
const period = { start: '2026-11-21T07:00:00Z', end: '2026-12-21T07:00:00Z' };
const event = (
	name: string,
	session = 'session',
	at = '2026-12-20T12:00:00Z',
	properties: Record<string, unknown> = { demo_slug: 'demo-0' },
): DemoMetricEvent => ({
	occurred_at: at,
	event_name: name,
	session_id: session,
	event_properties: properties,
});
const followup = (
	slug: string,
	action: DemoFollowupRow['action'] = 'demo_shared',
	at = '2026-12-01T00:00:00Z',
): DemoFollowupRow => ({
	id: `${slug}:${action}`,
	lead_id: 'lead',
	demo_slug: slug,
	action,
	loss_reason: 'not_reported',
	occurred_at: at,
});
const payment: DemoPayment = { lead_id: 'lead', deposit_paid_at: '2026-12-10T00:00:00Z' };

function report(sources: Partial<Parameters<typeof buildDemoReport>[0]>) {
	return buildDemoReport({
		slugs,
		events: [],
		activities: [],
		payments: [],
		period,
		openingsSince: null,
		...sources,
	});
}

describe('demo report', () => {
	it('uses complete days in the business timezone', () => {
		expect(commercialPeriod(30, new Date('2026-09-25T18:00:00Z'))).toMatchObject({
			startDate: '2026-08-26',
			endDate: '2026-09-24',
			start: '2026-08-26T07:00:00.000Z',
			end: '2026-09-25T07:00:00.000Z',
		});
	});

	it('tells a demo nobody opened from a period without measurement', () => {
		expect(report({}).demos['demo-0']).toMatchObject({ views: null, contacted: null });
		const measured = report({ events: [event('demo_viewed')] });
		expect(measured.demos['demo-0']).toMatchObject({ views: 1, contacted: 0 });
		expect(measured.demos['demo-1']).toMatchObject({ views: 0, contacted: 0 });
	});

	it('counts each visit once for the site and for WhatsApp', () => {
		const events = [
			event('page_viewed', 'a', undefined, {}),
			event('page_viewed', 'a', undefined, {}),
			event('page_viewed', 'b', undefined, {}),
			event('demo_viewed', 'a'),
			event('demo_viewed', 'a'),
			event('whatsapp_contact_clicked', 'a'),
			event('whatsapp_contact_clicked', 'a'),
			event('whatsapp_contact_clicked', 'b', undefined, {}),
		];
		const result = report({ events });
		expect(result.site).toEqual({ sessions: 2, demoSessions: 1, whatsappSessions: 2 });
		expect(result.demos['demo-0']).toMatchObject({ views: 2, contacted: 1 });
	});

	it('reports openings only over the visits that could measure them', () => {
		const openingsSince = '2026-12-18T00:00:00Z';
		const old = event('demo_viewed', 'old', '2026-12-10T00:00:00Z');
		const opened = (events: DemoMetricEvent[], since: string | null) =>
			report({ events, openingsSince: since }).demos['demo-0'].opened;

		expect(opened([old, event('demo_viewed', 'a')], null)).toBeNull();
		expect(opened([old], openingsSince)).toBeNull();
		expect(opened([old, event('demo_viewed', 'a')], openingsSince)).toEqual({
			sessions: 0,
			of: 1,
		});
		expect(
			opened(
				[
					event('demo_viewed', 'a'),
					event('demo_viewed', 'b'),
					event('envelope_opened', 'a'),
					event('envelope_opened', 'a'),
					event('envelope_opened', 'view-before-the-period'),
				],
				openingsSince,
			),
		).toEqual({ sessions: 1, of: 2 });
	});

	it('assigns a payment only when a single demo was shared before it', () => {
		const paid = (activities: DemoFollowupRow[]) => {
			const result = report({ activities, payments: [payment, payment] });
			return [result.demos['demo-0'].followup?.paid, result.unattributedPayments];
		};
		expect(paid([followup('demo-0')])).toEqual([1, 0]);
		// Shared before the period, paid inside it.
		expect(paid([followup('demo-0', 'demo_shared', '2026-09-01T00:00:00Z')])).toEqual([1, 0]);
		expect(paid([followup('demo-0'), followup('demo-1')])).toEqual([0, 2]);
		expect(paid([followup('demo-0', 'demo_shared', '2026-12-15T00:00:00Z')])).toEqual([0, 2]);
	});

	it('keeps unreadable follow-ups unknown', () => {
		const result = report({ activities: null, payments: [payment] });
		expect(result.demos['demo-0'].followup).toBeNull();
		expect(result.unattributedPayments).toBeNull();
	});
});

describe('demo view wording', () => {
	const links = [
		{ slug: 'demo-1', title: 'Brisa' },
		{ slug: 'demo-0', title: 'Celestial' },
	].map((demo) => ({
		...demo,
		eventType: 'xv',
		invitationTitle: 'XV',
		href: `/xv/${demo.slug}`,
		inShowroom: true,
	}));

	it('puts the most viewed demo first and says it in one sentence', () => {
		const view = presentDemos(
			links,
			report({
				events: [
					event('page_viewed', 'a', undefined, {}),
					event('demo_viewed', 'a'),
					event('demo_viewed', 'b'),
					event('envelope_opened', 'a'),
					event('whatsapp_contact_clicked', 'a'),
				],
				openingsSince: '2026-12-01T00:00:00Z',
				activities: [
					followup('demo-0'),
					followup('demo-0', 'contact_received'),
					followup('demo-1'),
				],
				payments: [payment],
			}),
		);
		expect(view.rows.map((row) => row.title)).toEqual(['Celestial', 'Brisa']);
		expect(view.takeaway).toBe('La más vista es Celestial: 2 vistas y 1 visita tocó WhatsApp.');
		expect(view.rows[0]).toMatchObject({
			views: '2',
			opened: '1 de 2 (50\u00a0%)',
			contacted: '1',
			followup: '1 compartida · 1 consulta',
		});
		expect(view.rows[1]).toMatchObject({ views: '0', opened: 'Sin dato' });
		expect(view.unattributed).toMatch(/^1 pago no se puede asignar/);
	});

	it('keeps the catalog usable when the visits could not be read', () => {
		const view = presentDemos(links, null);
		expect(view.site).toBeNull();
		expect(view.takeaway).toBeNull();
		expect(view.rows).toHaveLength(2);
		expect(view.rows[0]).toMatchObject({ views: 'Sin dato', followup: 'Sin dato' });
	});
});

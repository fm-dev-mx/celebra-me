import { commercialPeriod } from '@/lib/tracking/commercial-period';
import { buildDemoReport, type DemoMetricEvent } from '@/lib/tracking/demo-conversion-report';
import { presentDemos } from '@/lib/tracking/demo-view';

const slugs = ['demo-0', 'demo-1'];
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

function report(sources: Partial<Parameters<typeof buildDemoReport>[0]>) {
	return buildDemoReport({ slugs, events: [], openingsSince: null, ...sources });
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
			}),
		);
		expect(view.rows.map((row) => row.title)).toEqual(['Celestial', 'Brisa']);
		expect(view.takeaway).toBe('La más vista es Celestial: 2 vistas y 1 visita tocó WhatsApp.');
		expect(view.rows[0]).toMatchObject({
			views: '2',
			opened: '1 de 2 (50\u00a0%)',
			contacted: '1',
		});
		expect(view.rows[1]).toMatchObject({ views: '0', opened: 'Sin dato' });
		expect(view.site).toBe(
			'1 visita al sitio; 2 (200\u00a0%) vieron una demo y 1 (100\u00a0%) tocaron WhatsApp.',
		);
	});

	it('keeps the catalog usable when the visits could not be read', () => {
		const view = presentDemos(links, null);
		expect(view.site).toBeNull();
		expect(view.takeaway).toBeNull();
		expect(view.rows).toHaveLength(2);
		expect(view.rows[0]).toMatchObject({ views: 'Sin dato', opened: 'Sin dato' });
	});
});

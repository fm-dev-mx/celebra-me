import {
	buildWeeklyFunnel,
	weeklyFunnelPeriod,
	type FunnelAdsRow,
	type FunnelLeadRow,
	type FunnelSources,
} from '@/lib/commercial/weekly-funnel';
import { planLeadCard } from '@/lib/commercial/lead-card-sync';
import { buildLeadStageUpdate, type LeadStage } from '@/lib/commercial/lead-record';
import type { QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';

// Wednesday. The last completed week is Monday 2026-12-14 to Sunday 2026-12-20.
const NOW = new Date('2026-12-23T18:00:00Z');

let sequence = 0;
const nextId = () => `row-${++sequence}`;

function sale(overrides: Partial<QuickSaleRecord> = {}): QuickSaleRecord {
	return {
		id: nextId(),
		orderNumber: 'CMQ-0001',
		status: 'confirmed',
		customerName: null,
		eventType: 'xv',
		packageId: null,
		packageName: null,
		totalAmount: 1000,
		discountAmount: 0,
		amountPaid: 0,
		refundedAmount: 0,
		saleSource: 'meta_whatsapp',
		isPastSale: false,
		isTestQa: false,
		soldAt: '2026-12-16T18:00:00Z',
		confirmedAt: null,
		createdAt: '2026-12-16T18:00:00Z',
		cancelledAt: null,
		cancelReason: null,
		invitationId: null,
		invitationTitle: null,
		...overrides,
	};
}

function lead(overrides: Partial<FunnelLeadRow> = {}): FunnelLeadRow {
	return {
		id: nextId(),
		stage: 'qualified',
		created_at: '2026-12-15T18:00:00Z',
		qualified_at: '2026-12-16T18:00:00Z',
		order_confirmed_at: null,
		order_cancelled_at: null,
		paid_delivered_at: null,
		lost_at: null,
		lost_reason: null,
		...overrides,
	};
}

/** One ads row a day from `from` for `days` days. */
function adsDays(
	from: string,
	days: number,
	spend: number,
	conversations?: number | null,
	campaign = 'a',
) {
	return Array.from({ length: days }, (_, index): FunnelAdsRow => {
		const day = new Date(`${from}T00:00:00Z`);
		day.setUTCDate(day.getUTCDate() + index);
		return {
			object_id: campaign,
			insight_date: day.toISOString().slice(0, 10),
			raw: {
				campaign_name: `Campaña ${campaign}`,
				spend,
				...(conversations === undefined ? {} : { conversations_started: conversations }),
			},
		};
	});
}

const empty: FunnelSources = { ads: [], leads: [], sales: [] };
const build = (sources: Partial<FunnelSources>, now = NOW) =>
	buildWeeklyFunnel({ ...empty, ...sources }, now);

describe('weekly funnel period', () => {
	it('covers the last eight completed Monday to Sunday weeks, newest first', () => {
		const period = weeklyFunnelPeriod(NOW);
		expect(period.weeks).toHaveLength(8);
		expect(period.weeks[0]).toEqual({ startDate: '2026-12-14', endDate: '2026-12-20' });
		expect(period.weeks[7]).toEqual({ startDate: '2026-10-26', endDate: '2026-11-01' });
		// Midnight in Mazatlan is 07:00 UTC.
		expect(period.start).toBe('2026-10-26T07:00:00.000Z');
		expect(period.end).toBe('2026-12-21T07:00:00.000Z');
	});

	it('changes week at midnight in Mazatlan, not in UTC', () => {
		// Still Sunday 23:30 in Mazatlan, then Monday 00:30.
		expect(weeklyFunnelPeriod(new Date('2026-12-21T06:30:00Z')).weeks[0].endDate).toBe(
			'2026-12-13',
		);
		expect(weeklyFunnelPeriod(new Date('2026-12-21T07:30:00Z')).weeks[0].endDate).toBe(
			'2026-12-20',
		);
	});
});

describe('weekly funnel figures', () => {
	it('puts a Sunday night and a Monday morning in different weeks', () => {
		const { weeks } = build({
			sales: [
				sale({ soldAt: '2026-12-14T06:59:00Z' }), // Sunday 13, 23:59
				sale({ soldAt: '2026-12-14T07:00:00Z', totalAmount: 300 }), // Monday 14, 00:00
			],
			leads: [lead({ qualified_at: '2026-12-14T06:59:00Z' })],
		});
		expect(weeks[0].orders).toMatchObject({ confirmed: 1, revenue: 300 });
		expect(weeks[1].orders).toMatchObject({ confirmed: 1, revenue: 1000 });
		expect([weeks[0].leads?.qualified, weeks[1].leads?.qualified]).toEqual([0, 1]);
	});

	it('dates a sale like the sales summary: sold, else confirmed, else created', () => {
		const old = '2026-11-20T18:00:00Z';
		const { weeks } = build({
			sales: [
				sale({ soldAt: null, confirmedAt: '2026-12-08T18:00:00Z', createdAt: old }),
				sale({ soldAt: null, confirmedAt: null, createdAt: '2026-12-01T18:00:00Z' }),
				sale({ soldAt: '2026-12-16T18:00:00Z', confirmedAt: old, createdAt: old }),
			],
		});
		expect(weeks.map((week) => week.orders?.confirmed)).toEqual([1, 1, 1, 0, 0, 0, 0, 0]);
	});

	it('divides spend by Meta orders only and leaves out cancelled and QA orders', () => {
		const { weeks } = build({
			ads: adsDays('2026-12-14', 7, 100, 5),
			sales: [
				sale({ amountPaid: 400 }),
				sale({ saleSource: 'meta_messenger' }),
				sale({ saleSource: 'meta_instagram' }),
				sale({ saleSource: 'referral', amountPaid: 1000 }),
				sale({ saleSource: null }),
				sale({ saleSource: 'unknown' }),
				sale({ status: 'cancelled', amountPaid: 1000 }),
				sale({ isTestQa: true, amountPaid: 1000 }),
			],
		});
		expect(weeks[0].orders).toEqual({
			confirmed: 6,
			fromMeta: 3,
			unknownSource: 2,
			sources: [
				{ source: 'meta_whatsapp', count: 1, revenue: 1000 },
				{ source: 'meta_messenger', count: 1, revenue: 1000 },
				{ source: 'meta_instagram', count: 1, revenue: 1000 },
				{ source: 'referral', count: 1, revenue: 1000 },
				{ source: 'unknown', count: 2, revenue: 2000 },
			],
			revenue: 6000,
			collected: 1400,
		});
		expect(weeks[0].costPerOrder).toBeCloseTo(700 / 3, 2);
		expect(weeks[0].ads).toMatchObject({
			spend: 700,
			conversations: 35,
			costPerConversation: 20,
		});
	});

	it('gives no cost for a week without Meta orders or without spend data', () => {
		const { weeks } = build({
			ads: adsDays('2026-12-14', 7, 100, 0),
			sales: [
				sale({ saleSource: 'organic' }),
				sale({ soldAt: '2026-12-09T18:00:00Z' }), // a week with no ads rows
			],
		});
		expect(weeks[0]).toMatchObject({
			costPerOrder: null,
			orders: { confirmed: 1, fromMeta: 0 },
		});
		expect(weeks[0].ads).toMatchObject({ conversations: 0, costPerConversation: null });
		expect(weeks[1].ads).toMatchObject({ spend: null, spendDays: 0, conversations: null });
		expect(weeks[1].costPerOrder).toBeNull();
	});

	it('keeps partial ads data visible and never reads a missing day as zero', () => {
		const { weeks } = build({
			ads: [
				...adsDays('2026-12-14', 2, 50), // collected before conversations were stored
				...adsDays('2026-12-16', 2, 50, 4),
				...adsDays('2026-12-18', 1, 50, null), // asked, but Meta sent no conversations
				...adsDays('2026-12-07', 6, 50, 5),
				...adsDays('2026-12-13', 1, 50, null),
			],
		});
		expect(weeks[0].ads).toEqual({
			spend: 250,
			spendDays: 5,
			conversations: 8,
			conversationDays: 2,
			conversationsComplete: false,
			costPerConversation: null, // two days of spend have no count to divide by
		});
		expect(weeks[1].ads).toMatchObject({
			spend: 350,
			conversations: 30,
			conversationDays: 6,
		});
		expect(weeks[1].ads?.costPerConversation).toBeCloseTo(350 / 30, 2);
	});

	it('counts qualified and lost leads in the week each stage was entered', () => {
		const { weeks } = build({
			leads: [
				lead(),
				lead({
					stage: 'lost',
					qualified_at: '2026-12-09T18:00:00Z',
					lost_at: '2026-12-17T18:00:00Z',
					lost_reason: 'price',
				}),
				lead({
					stage: 'lost',
					qualified_at: null,
					lost_at: '2026-12-18T18:00:00Z',
					lost_reason: 'no_reply',
				}),
				// Reopened: the old date stays in the row, but the lead is no longer lost.
				lead({ lost_at: '2026-12-17T18:00:00Z' }),
				// Sent back to «Nuevo»: it was not qualified after all.
				lead({ stage: 'new' }),
				lead({ is_past_sale: true }),
			],
		});
		expect(weeks[0].leads).toEqual({
			qualified: 2,
			lost: 2,
			lostByReason: [
				{ reason: 'price', count: 1 },
				{ reason: 'no_reply', count: 1 },
			],
		});
		expect(weeks[1].leads).toMatchObject({ qualified: 1, lost: 0 });
	});

	it.each([
		['order_confirmed', 'order_confirmed_at'],
		['order_cancelled', 'order_cancelled_at'],
		['paid_delivered', 'paid_delivered_at'],
	] as const)('counts a lead moved from «Nuevo» straight to %s as qualified', (stage, column) => {
		const { weeks } = build({
			leads: [lead({ stage, qualified_at: null, [column]: '2026-12-16T18:00:00Z' })],
		});
		expect(weeks[0].leads?.qualified).toBe(1);
	});

	it('counts a qualified lead once, in the week it first got that far', () => {
		const later = {
			order_confirmed_at: '2026-12-16T18:00:00Z',
			paid_delivered_at: '2026-12-17T18:00:00Z',
		};
		const { weeks, last4 } = build({
			leads: [
				lead({
					...later,
					stage: 'paid_delivered',
					qualified_at: '2026-12-09T18:00:00Z',
				}),
				// Marked qualified only after the order: the order already said so.
				lead({ order_confirmed_at: '2026-12-02T18:00:00Z' }),
				// PostgREST writes the offset, so the dates are compared as instants, not as text.
				lead({
					stage: 'order_confirmed',
					qualified_at: '2026-12-14T00:30:00-07:00',
					order_confirmed_at: '2026-12-14T06:30:00+00:00',
				}),
				// Lost without ever reaching an order, and one sent back to «Nuevo».
				lead({
					stage: 'lost',
					qualified_at: null,
					lost_at: '2026-12-16T18:00:00Z',
					lost_reason: 'price',
				}),
				lead({ ...later, stage: 'new', qualified_at: null }),
			],
		});
		expect(weeks.slice(0, 4).map((week) => week.leads?.qualified)).toEqual([0, 2, 1, 0]);
		expect(last4.leads?.qualified).toBe(3);
	});

	describe('with cards moved by their sale', () => {
		type SyncedOrder = Parameters<typeof planLeadCard>[1];
		const order: SyncedOrder = {
			status: 'confirmed',
			totalAmount: 1000,
			amountPaid: 0,
			isCourtesy: false,
			wasConfirmed: true,
			invitationPublished: false,
			hasOtherLiveSale: false,
		};
		const paid = { ...order, status: 'paid', amountPaid: 1000 };

		/** Moves the card as the server does: the same plan and the same stored columns. */
		function moved(row: FunnelLeadRow, changes: [SyncedOrder, string][]): FunnelLeadRow {
			return changes.reduce((current, [change, at]) => {
				const stage = current.stage as LeadStage;
				const steps = planLeadCard({ stage, packageValue: null }, change);
				return steps.reduce(
					(card, step) => ({
						...card,
						...buildLeadStageUpdate(card.stage as LeadStage, step, new Date(at)),
					}),
					current,
				);
			}, row);
		}
		const untouched = () => lead({ stage: 'new', qualified_at: null });

		it('counts the client once, in the week of the sale, through delivery', () => {
			const row = moved(untouched(), [
				[order, '2026-12-09T18:00:00Z'],
				[paid, '2026-12-15T18:00:00Z'],
				[{ ...paid, invitationPublished: true }, '2026-12-17T18:00:00Z'],
			]);
			expect(row.stage).toBe('paid_delivered');
			const { weeks, last4 } = build({ leads: [row] });
			expect(weeks.slice(0, 2).map((week) => week.leads?.qualified)).toEqual([0, 1]);
			expect(last4.leads).toMatchObject({ qualified: 1, lost: 0 });
		});

		it('keeps the week a person had already qualified the client', () => {
			const row = moved(lead({ qualified_at: '2026-12-09T18:00:00Z' }), [
				[order, '2026-12-16T18:00:00Z'],
			]);
			const { weeks } = build({ leads: [row] });
			expect(weeks.slice(0, 2).map((week) => week.leads?.qualified)).toEqual([0, 1]);
		});

		it('takes a cancelled sale out of the orders, not the client out of the qualified', () => {
			const row = moved(untouched(), [
				[order, '2026-12-15T18:00:00Z'],
				[{ ...order, status: 'cancelled' }, '2026-12-17T18:00:00Z'],
			]);
			expect(row.stage).toBe('order_cancelled');
			const { weeks } = build({ leads: [row], sales: [sale({ status: 'cancelled' })] });
			expect(weeks[0]).toMatchObject({
				leads: { qualified: 1, lost: 0 },
				orders: { confirmed: 0 },
			});
		});

		it('leaves out the card of a past sale', () => {
			const row = moved({ ...untouched(), is_past_sale: true }, [
				[paid, '2026-12-16T18:00:00Z'],
			]);
			expect(build({ leads: [row] }).weeks[0].leads?.qualified).toBe(0);
		});
	});

	it('adds up each campaign of the last four weeks, highest spend first', () => {
		const renamed = adsDays('2026-12-20', 1, 100, 5, 'b').map((row) => ({
			...row,
			raw: { ...row.raw, campaign_name: 'Nombre nuevo' },
		}));
		const { campaigns } = build({
			ads: [
				...adsDays('2026-12-14', 2, 30, 3, 'a'),
				...adsDays('2026-12-18', 1, 100, null, 'b'),
				...renamed,
				...adsDays('2026-11-23', 1, 10, undefined, 'c'), // stored before conversations
				...adsDays('2026-11-22', 1, 900, 9, 'a'), // the four weeks before
				...adsDays('2026-12-21', 1, 900, 9, 'a'), // week in progress
			],
		});
		expect(campaigns).toEqual([
			{
				id: 'b',
				name: 'Nombre nuevo',
				spend: 200,
				spendDays: 2,
				conversations: 5,
				conversationDays: 1,
				conversationsComplete: true,
				costPerConversation: 40,
			},
			{
				id: 'a',
				name: 'Campaña a',
				spend: 60,
				spendDays: 2,
				conversations: 6,
				conversationDays: 2,
				conversationsComplete: true,
				costPerConversation: 10,
			},
			{
				id: 'c',
				name: 'Campaña c',
				spend: 10,
				spendDays: 1,
				conversations: null,
				conversationDays: 0,
				conversationsComplete: false,
				costPerConversation: null,
			},
		]);
	});

	it('knows the newest day with spend, week in progress included', () => {
		expect(build({ ads: adsDays('2026-12-20', 2, 10) }).lastSpendDate).toBe('2026-12-21');
		expect(build({ ads: [] }).lastSpendDate).toBeNull();
	});

	it('compares the last four weeks with the four before them', () => {
		const { last4, previous4 } = build({
			ads: [...adsDays('2026-11-23', 28, 10, 1), ...adsDays('2026-10-26', 28, 5, 1)],
			sales: [
				sale({ soldAt: '2026-11-23T07:00:00Z' }), // first instant of the last four weeks
				sale(),
				sale({ soldAt: '2026-11-23T06:59:00Z' }), // last minute of the previous four
				sale({ soldAt: '2026-10-26T06:59:00Z' }), // before the eight weeks
				sale({ soldAt: '2026-12-21T07:00:00Z' }), // week in progress
			],
		});
		expect(last4).toMatchObject({
			startDate: '2026-11-23',
			endDate: '2026-12-20',
			ads: { spend: 280, spendDays: 28, conversations: 28, costPerConversation: 10 },
			orders: { confirmed: 2 },
			costPerOrder: 140,
		});
		expect(previous4).toMatchObject({
			startDate: '2026-10-26',
			endDate: '2026-11-22',
			ads: { spend: 140 },
			orders: { confirmed: 1 },
			costPerOrder: 140,
		});
	});

	it('counts leads still without a stage seven days after they arrived', () => {
		const stale = { stage: 'new', qualified_at: null };
		const { leadsWithoutStage } = build({
			leads: [
				lead({ ...stale, created_at: '2026-12-10T18:00:00Z' }),
				lead({ ...stale, created_at: '2026-12-16T17:59:00Z' }),
				lead({ ...stale, created_at: '2026-12-16T18:01:00Z' }), // not seven days yet
				lead({ created_at: '2026-12-10T18:00:00Z' }),
				lead({ ...stale, created_at: '2026-10-01T18:00:00Z' }), // before the eight weeks
				lead({ ...stale, created_at: '2026-12-10T18:00:00Z', is_past_sale: true }),
			],
		});
		expect(leadsWithoutStage).toEqual({ count: 2, total: 3 });
	});

	it('keeps each missing source unknown without hiding the others', () => {
		const funnel = build({ ads: null, sales: [sale()] });
		expect(funnel.last4).toMatchObject({
			ads: null,
			costPerOrder: null,
			orders: { confirmed: 1 },
		});
		expect(build({ sales: null, ads: adsDays('2026-12-14', 7, 100, 5) }).last4).toMatchObject({
			orders: null,
			costPerOrder: null,
			ads: { spend: 700 },
		});
		const none = build({ ads: null, leads: null, sales: null });
		expect(none.last4).toMatchObject({ ads: null, leads: null, orders: null });
		expect(none).toMatchObject({
			campaigns: null,
			lastSpendDate: null,
			leadsWithoutStage: null,
		});
	});
});

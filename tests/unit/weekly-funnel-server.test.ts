/** @jest-environment node */
import { loadCommercialNumbers, loadWeeklyFunnel } from '@/lib/commercial/weekly-funnel.server';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { selectAwareRest } from '../helpers/select-aware-rest';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

const NOW = new Date('2026-12-23T18:00:00Z');
const START = '2026-10-26T07:00:00.000Z';
const END = '2026-12-21T07:00:00.000Z';
const at = '2026-12-16T18:00:00Z';

const lead = (id: string, extra: Record<string, unknown> = {}) => ({
	id,
	customer_id: null,
	is_past_sale: false,
	stage: 'qualified',
	created_at: at,
	qualified_at: at,
	order_confirmed_at: null,
	order_cancelled_at: null,
	paid_delivered_at: null,
	lost_at: null,
	lost_reason: null,
	...extra,
});
const order = (id: string, extra: Record<string, unknown> = {}) => ({
	id,
	status: 'confirmed',
	customer_id: null,
	total_amount: '1000.00',
	amount_paid: '250.00',
	sale_source: 'meta_whatsapp',
	sold_at: at,
	created_at: at,
	...extra,
});
const tables = {
	meta_ads_insights_daily: [
		{
			object_id: 'c1',
			insight_date: '2026-12-16',
			raw: { spend: 120, conversations_started: 6 },
		},
	],
	leads: [
		lead('lead-1'),
		lead('lead-qa'),
		lead('lead-qa-customer', { customer_id: 'customer-qa' }),
		lead('lead-past', { is_past_sale: true }),
		lead('lead-direct-order', {
			stage: 'order_confirmed',
			created_at: '2026-10-01T18:00:00Z',
			qualified_at: null,
			order_confirmed_at: at,
		}),
	],
	commercial_record_classifications: [
		{ id: 'c1', record_type: 'lead', record_id: 'lead-qa' },
		{ id: 'c2', record_type: 'customer', record_id: 'customer-qa' },
		{ id: 'c3', record_type: 'sales_order', record_id: 'order-qa' },
	],
	sales_orders: [order('order-1'), order('order-qa')],
	meta_conversion_events: [
		{ id: 'm1', customer_id: null, lead_id: 'lead-1', order_id: null },
		{ id: 'm2', customer_id: null, lead_id: 'lead-qa', order_id: null },
	],
};

const request = jest.mocked(supabaseRestRequest);
const queries = () =>
	request.mock.calls.map(([options]) => decodeURIComponent(options.pathWithQuery));
const queryFor = (table: string) => queries().find((query) => query.startsWith(`${table}?`))!;

function answer(failing?: string) {
	const rest = selectAwareRest(tables);
	request.mockImplementation((async (options: { pathWithQuery: string }) => {
		if (failing && options.pathWithQuery.startsWith(`${failing}?`))
			throw new Error('private failure');
		return rest(options);
	}) as never);
}

describe('loadWeeklyFunnel', () => {
	beforeEach(() => {
		request.mockReset();
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});
	afterEach(() => jest.restoreAllMocks());

	it('joins the three sources and leaves QA and past-sale leads out', async () => {
		answer();
		expect((await loadWeeklyFunnel(NOW)).weeks[0]).toMatchObject({
			ads: { spend: 120, conversations: 6, costPerConversation: 20 },
			leads: { qualified: 2 },
			orders: { confirmed: 1, fromMeta: 1, revenue: 1000, collected: 250 },
			costPerOrder: 120,
		});
	});

	it('reads only the eight weeks, not the whole history', async () => {
		answer();
		await loadWeeklyFunnel(NOW);
		const ads = queryFor('meta_ads_insights_daily');
		expect(ads).toContain('insight_date=gte.2026-10-26&');
		// The table also stores internal snapshots at the same level; they are not spend.
		expect(ads).toContain('level=eq.campaign&attribution_window=eq.unified');
		const leads = queryFor('leads');
		for (const column of [
			'qualified_at',
			'order_confirmed_at',
			'order_cancelled_at',
			'paid_delivered_at',
			'lost_at',
			'created_at',
		])
			expect(leads).toContain(`and(${column}.gte.${START},${column}.lt.${END})`);
		expect(queryFor('sales_orders')).toContain(
			`or=(and(sold_at.gte.${START},sold_at.lt.${END}),` +
				`and(sold_at.is.null,confirmed_at.gte.${START},confirmed_at.lt.${END}),` +
				`and(sold_at.is.null,confirmed_at.is.null,created_at.gte.${START},created_at.lt.${END}))`,
		);
	});

	it.each([
		['meta_ads_insights_daily', 'ads'],
		['leads', 'leads'],
		['sales_orders', 'orders'],
	] as const)('keeps the block when %s is down, with that part unknown', async (table, part) => {
		answer(table);
		const { last4 } = await loadWeeklyFunnel(NOW);
		for (const key of ['ads', 'leads', 'orders'] as const) {
			if (key === part) expect(last4[key]).toBeNull();
			else expect(last4[key]).not.toBeNull();
		}
	});

	it('does not count leads or orders when the QA marks cannot be read', async () => {
		answer('commercial_record_classifications');
		const { last4 } = await loadWeeklyFunnel(NOW);
		expect(last4).toMatchObject({ leads: null, orders: null });
		expect(last4.ads).not.toBeNull();
	});
});

describe('loadCommercialNumbers', () => {
	beforeEach(() => {
		request.mockReset();
		jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});
	afterEach(() => jest.restoreAllMocks());

	it('adds what is left to collect and the failed deliveries, without QA records', async () => {
		answer();
		const numbers = await loadCommercialNumbers(NOW);
		expect(numbers.openBalances).toEqual({ count: 1, amount: 750 });
		expect(numbers.failedDeliveries).toBe(1);
		expect(
			queries().filter((query) => query.includes('status=in.(confirmed,deposit_paid)&')),
		).toHaveLength(1);
		expect(queryFor('meta_conversion_events')).toContain(
			'status=in.(failed,ambiguous)&updated_at=gte.2026-12-16T18:00:00.000Z',
		);
	});

	it('answers in seven reads and never touches the site events', async () => {
		answer();
		await loadCommercialNumbers(NOW);
		expect(queries()).toHaveLength(7);
		expect(queries().join(' ')).not.toMatch(/tracking_events|visitor_sessions/);
	});

	it.each([
		['meta_conversion_events', { failedDeliveries: null, openBalances: { count: 1 } }],
		['sales_orders', { failedDeliveries: 1, openBalances: null }],
		['commercial_record_classifications', { failedDeliveries: null, openBalances: null }],
	])('keeps the rest when %s is down', async (table, expected) => {
		answer(table);
		expect(await loadCommercialNumbers(NOW)).toMatchObject(expected);
	});
});

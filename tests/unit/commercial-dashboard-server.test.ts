jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import { loadCommercialDashboardData } from '@/lib/tracking/commercial-dashboard.server';
import { selectAwareRest } from '../helpers/select-aware-rest';

const mockRest = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

beforeEach(() => {
	mockRest.mockReset();
	mockRest.mockResolvedValue([]);
});

describe('commercial historical Purchase diagnostics', () => {
	it('lists historical paid orders without a stable Purchase without issuing repair writes', async () => {
		mockRest
			.mockResolvedValueOnce([]) // sessions
			.mockResolvedValueOnce([]) // events
			.mockResolvedValueOnce([]) // leads
			.mockResolvedValueOnce([
				{
					id: 'order-legacy',
					order_number: 'CMO-LEGACY',
					customer_id: 'customer-1',
					lead_id: 'lead-1',
					status: 'deposit_paid',
					total_amount: 1000,
					amount_paid: 500,
					deposit_paid_at: '2026-07-01T00:00:00.000Z',
				},
			])
			.mockResolvedValueOnce([]) // conversions
			.mockResolvedValueOnce([]); // classifications

		const summary = await loadCommercialDashboardData();

		expect(summary.historicalPaidOrdersWithoutPurchase).toEqual([
			expect.objectContaining({
				orderId: 'order-legacy',
				orderNumber: 'CMO-LEGACY',
				customerId: 'customer-1',
				leadId: 'lead-1',
				status: 'deposit_paid',
			}),
		]);
		expect(
			mockRest.mock.calls.every(([options]) => !options.method || options.method === 'GET'),
		).toBe(true);
	});

	it('does not report an order that already has its stable Purchase event', async () => {
		mockRest
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([
				{
					id: 'order-complete',
					status: 'paid',
					total_amount: 1000,
					amount_paid: 1000,
				},
			])
			.mockResolvedValueOnce([
				{
					id: 'conversion-1',
					order_id: 'order-complete',
					event_id: 'purchase:order-complete:deposit_paid',
					status: 'sent',
				},
			])
			.mockResolvedValueOnce([]);

		const summary = await loadCommercialDashboardData();

		expect(summary.historicalPaidOrdersWithoutPurchase).toEqual([]);
	});
});

describe('commercial settlement diagnostics', () => {
	const settledOrder = (overrides: Record<string, unknown> = {}) => ({
		id: 'order-settled',
		order_number: 'CMO-1',
		customer_id: 'customer-1',
		lead_id: null,
		status: 'paid',
		total_amount: 1000,
		amount_paid: 1000,
		...overrides,
	});
	const load = async (orders: unknown[], conversions: unknown[] = []) => {
		mockRest
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce(orders)
			.mockResolvedValueOnce(conversions)
			.mockResolvedValueOnce([]);
		return loadCommercialDashboardData();
	};

	it('lists a fully paid order that has no OrderSettled event', async () => {
		const summary = await load([settledOrder()]);
		expect(summary.settledOrdersWithoutEvent?.map((o) => o.orderId)).toEqual(['order-settled']);
	});

	it('ignores orders with a balance, past sales and orders that already have the event', async () => {
		const summary = await load(
			[
				settledOrder({ id: 'with-balance', amount_paid: 400 }),
				settledOrder({ id: 'past-sale', is_past_sale: true }),
				settledOrder({ id: 'has-event' }),
			],
			[
				{
					id: 'c1',
					order_id: 'has-event',
					event_id: 'order-settled:has-event',
					status: 'sent',
				},
			],
		);
		expect(summary.settledOrdersWithoutEvent).toEqual([]);
	});
});

describe('columns the figures depend on', () => {
	const sale = (id: string, overrides: Record<string, unknown> = {}) => ({
		id,
		status: 'paid',
		total_amount: 1000,
		amount_paid: 1000,
		is_past_sale: false,
		is_courtesy: false,
		discount_amount: 0,
		refunded_amount: 0,
		confirmed_at: '2026-12-01T18:00:00.000Z',
		created_at: '2026-12-01T18:00:00.000Z',
		...overrides,
	});

	it('keeps courtesy orders out of the average ticket and past sales out of the total', async () => {
		mockRest.mockImplementation(
			selectAwareRest({
				sales_orders: [
					sale('order-1'),
					sale('order-2', { is_courtesy: true, total_amount: 300, amount_paid: 0 }),
					sale('order-3', { is_past_sale: true, total_amount: 700, amount_paid: 700 }),
				],
			}) as never,
		);
		const { sales } = await loadCommercialDashboardData();
		expect(sales).toMatchObject({ orders: 2, collected: 1000, averageTicket: 1000 });
	});

	it('counts neither past-sale leads nor leads that moved on as pending review', async () => {
		const lead = (id: string, overrides: Record<string, unknown> = {}) => ({
			id,
			status: 'new',
			stage: 'new',
			channel: 'manual',
			is_past_sale: false,
			created_at: '2026-12-01T18:00:00.000Z',
			...overrides,
		});
		mockRest.mockImplementation(
			selectAwareRest({
				leads: [
					lead('lead-1'),
					lead('lead-2', { stage: 'qualified' }),
					lead('lead-3', { is_past_sale: true }),
				],
			}) as never,
		);
		const { totals } = await loadCommercialDashboardData();
		expect(totals).toMatchObject({ leads: 2, newLeads: 1 });
	});
});

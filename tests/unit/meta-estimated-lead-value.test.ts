import {
	calculateEstimatedLeadValue,
	clearEstimatedLeadValueCache,
	clearPersistedSnapshotStore,
	computeMonthlyEstimatedLeadValue,
	DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN,
	ESTIMATED_LEAD_VALUE_CURRENCY,
	fetchAllCommercialRows,
	formatMonthKey,
	getEstimatedLeadValue,
	getEstimatedLeadValueSync,
	resolveFallbackLeadValue,
	runMetaEstimatedLeadValueRecalculation,
	setEstimatedLeadValueCache,
} from '@/lib/commercial/meta-capi/estimated-lead-value';
import { supabaseRestRequest } from '@/lib/server/supabase';

jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
	SupabaseHttpError: class SupabaseHttpError extends Error {
		status: number;
		code: string;
		constructor(message: string, status = 500, code = 'error') {
			super(message);
			this.status = status;
			this.code = code;
		}
	},
}));

const mockRestRequest = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

describe('Estimated Lead Value service', () => {
	let infoSpy: jest.SpyInstance;
	let warnSpy: jest.SpyInstance;
	let errorSpy: jest.SpyInstance;
	let simulatedDb: {
		insights: Map<string, any>;
		leads: any[];
		orders: any[];
		classifications: any[];
		throwOnLeads?: Error;
		throwOnOrders?: Error;
		throwOnInsights?: Error;
	};

	beforeEach(() => {
		mockRestRequest.mockReset();
		clearEstimatedLeadValueCache();
		clearPersistedSnapshotStore();
		infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
		warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
		errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

		simulatedDb = {
			insights: new Map(),
			leads: [],
			orders: [],
			classifications: [],
		};

		mockRestRequest.mockImplementation(async (options) => {
			const { pathWithQuery, method, body } = options;

			if (pathWithQuery.startsWith('meta_ads_insights_daily')) {
				if (simulatedDb.throwOnInsights) {
					throw simulatedDb.throwOnInsights;
				}
				if (method === 'POST') {
					const rows = body as Array<{ insight_date: string; raw: any }>;
					if (Array.isArray(rows)) {
						for (const r of rows) {
							simulatedDb.insights.set(r.insight_date, r.raw);
						}
					}
					return [];
				}
				// GET
				const match = pathWithQuery.match(/insight_date=eq\.(\d{4}-\d{2}-\d{2})/);
				const date = match ? match[1] : '';
				if (simulatedDb.insights.has(date)) {
					return [{ raw: simulatedDb.insights.get(date) }];
				}
				return [];
			}

			if (pathWithQuery.startsWith('leads')) {
				if (simulatedDb.throwOnLeads) {
					throw simulatedDb.throwOnLeads;
				}
				return simulatedDb.leads;
			}

			if (pathWithQuery.startsWith('sales_orders')) {
				if (simulatedDb.throwOnOrders) {
					throw simulatedDb.throwOnOrders;
				}
				return simulatedDb.orders;
			}

			if (pathWithQuery.startsWith('commercial_record_classifications')) {
				return simulatedDb.classifications;
			}

			return [];
		});
	});

	afterEach(() => {
		infoSpy.mockRestore();
		warnSpy.mockRestore();
		errorSpy.mockRestore();
	});

	describe('formatMonthKey', () => {
		it('formats Date into YYYY-MM UTC string', () => {
			expect(formatMonthKey(new Date('2026-10-26T12:00:00.000Z'))).toBe('2026-10');
			expect(formatMonthKey(new Date('2026-01-05T00:00:00.000Z'))).toBe('2026-01');
		});
	});

	describe('resolveFallbackLeadValue', () => {
		it('returns default fallback 150 MXN when no override is set', () => {
			expect(resolveFallbackLeadValue()).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
		});

		it('returns explicit override when given a positive number', () => {
			expect(resolveFallbackLeadValue(200)).toBe(200);
		});
	});

	describe('calculateEstimatedLeadValue', () => {
		const fixedDate = new Date('2026-10-15T12:00:00.000Z');

		it('returns fallback constant when totalLeads is zero or negative', () => {
			const result = calculateEstimatedLeadValue({
				totalLeads: 0,
				totalSales: 10,
				totalRevenue: 15000,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(result.currency).toBe(ESTIMATED_LEAD_VALUE_CURRENCY);
			expect(result.isFallback).toBe(true);
			expect(result.leadToSaleRate).toBe(0);
			expect(result.averageTicket).toBe(0);
			expect(result.month).toBe('2026-10');
		});

		it('returns fallback constant when totalSales is zero', () => {
			const result = calculateEstimatedLeadValue({
				totalLeads: 100,
				totalSales: 0,
				totalRevenue: 0,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(result.isFallback).toBe(true);
		});

		it('returns fallback constant when totalRevenue is zero or negative', () => {
			const result = calculateEstimatedLeadValue({
				totalLeads: 100,
				totalSales: 10,
				totalRevenue: 0,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(result.isFallback).toBe(true);
		});

		it('calculates (sales / leads) * (revenue / sales) accurately', () => {
			// 100 leads, 10 sales, 15,000 MXN revenue -> rate = 0.1, ticket = 1,500, value = 150 MXN
			const result = calculateEstimatedLeadValue({
				totalLeads: 100,
				totalSales: 10,
				totalRevenue: 15000,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(150);
			expect(result.leadToSaleRate).toBe(0.1);
			expect(result.averageTicket).toBe(1500);
			expect(result.isFallback).toBe(false);
			expect(result.currency).toBe('MXN');
			expect(result.month).toBe('2026-10');
		});

		it('handles fractional rate and ticket values with 2 decimal rounding', () => {
			// 73 leads, 5 sales, 6,495 MXN revenue -> value = 6495 / 73 ≈ 88.97
			const result = calculateEstimatedLeadValue({
				totalLeads: 73,
				totalSales: 5,
				totalRevenue: 6495,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(88.97);
			expect(result.leadToSaleRate).toBe(0.0685);
			expect(result.averageTicket).toBe(1299);
			expect(result.isFallback).toBe(false);
		});

		it('respects a custom fallback value parameter', () => {
			const result = calculateEstimatedLeadValue({
				totalLeads: 0,
				totalSales: 0,
				totalRevenue: 0,
				fallbackValue: 99.5,
				now: fixedDate,
			});
			expect(result.estimatedValue).toBe(99.5);
			expect(result.isFallback).toBe(true);
		});
	});

	describe('computeMonthlyEstimatedLeadValue', () => {
		const fixedDate = new Date('2026-10-01T08:00:00.000Z');

		it('queries leads and orders from Supabase and calculates monthly value', async () => {
			simulatedDb.leads = [
				{ id: 'lead-1', status: 'new' },
				{ id: 'lead-2', status: 'contacted' },
				{ id: 'lead-3', status: 'quoted' },
				{ id: 'lead-4', status: 'spam' }, // Should be excluded
			];
			simulatedDb.orders = [
				{
					id: 'order-1',
					status: 'deposit_paid',
					amount_paid: 1000,
					total_amount: 1799,
				},
				{ id: 'order-2', status: 'paid', amount_paid: 1299, total_amount: 1299 },
				{ id: 'order-3', status: 'pending', amount_paid: 0, total_amount: 1799 }, // Unpaid, excluded from sales
			];

			const result = await computeMonthlyEstimatedLeadValue({ now: fixedDate });

			expect(mockRestRequest).toHaveBeenCalledTimes(3);
			expect(result.totalLeads).toBe(3); // 4 minus 1 spam
			expect(result.totalSales).toBe(2);
			expect(result.totalRevenue).toBe(3098);
			// 3098 / 3 ≈ 1032.67
			expect(result.estimatedValue).toBe(1032.67);
			expect(result.isFallback).toBe(false);
			expect(result.month).toBe('2026-10');
		});

		it('values confirmed sales by total and leaves cancelled orders and past sales out', async () => {
			simulatedDb.leads = [
				{ id: 'lead-1', status: 'new' },
				{ id: 'lead-2', status: 'new' },
				{ id: 'lead-past', status: 'new', is_past_sale: true },
			];
			simulatedDb.orders = [
				{ id: 'unpaid', status: 'confirmed', amount_paid: 0, total_amount: 2000 },
				{ id: 'cancelled', status: 'cancelled', amount_paid: 500, total_amount: 1000 },
				{ id: 'draft', status: 'draft', amount_paid: 100, total_amount: 1000 },
				{
					id: 'past',
					status: 'paid',
					amount_paid: 900,
					total_amount: 900,
					is_past_sale: true,
				},
			];

			const result = await computeMonthlyEstimatedLeadValue({ now: fixedDate });

			expect(result).toMatchObject({
				totalLeads: 2,
				totalSales: 1,
				totalRevenue: 2000,
				estimatedValue: 1000,
				isFallback: false,
			});
		});

		it('leaves QA leads, orders and everything linked to a QA customer out', async () => {
			simulatedDb.leads = [
				{ id: 'lead-real', status: 'new', customer_id: null },
				{ id: 'lead-qa', status: 'new', customer_id: null },
				{ id: 'lead-qa-customer', status: 'new', customer_id: 'customer-qa' },
			];
			const paid = { status: 'paid', amount_paid: 1000, total_amount: 1000 };
			simulatedDb.orders = [
				{ id: 'real', lead_id: 'lead-real', ...paid },
				{ id: 'qa', ...paid },
				{ id: 'qa-lead', lead_id: 'lead-qa', ...paid },
				{ id: 'qa-customer', customer_id: 'customer-qa', ...paid },
			];
			simulatedDb.classifications = [
				{ id: '1', record_type: 'lead', record_id: 'lead-qa' },
				{ id: '2', record_type: 'sales_order', record_id: 'qa' },
				{ id: '3', record_type: 'customer', record_id: 'customer-qa' },
			];

			const result = await computeMonthlyEstimatedLeadValue({ now: fixedDate });

			expect(result).toMatchObject({ totalLeads: 1, totalSales: 1, totalRevenue: 1000 });
			const queried = mockRestRequest.mock.calls.map(([options]) => options.pathWithQuery);
			expect(queried).toEqual(
				expect.arrayContaining([
					expect.stringMatching(/^leads\?select=[^&]*customer_id[^&]*is_past_sale/),
					expect.stringMatching(/^sales_orders\?select=[^&]*is_past_sale/),
					expect.stringContaining('classification=eq.test_qa&revoked_at=is.null'),
				]),
			);
		});

		it('safely catches Supabase errors and returns fallback without throwing', async () => {
			simulatedDb.throwOnLeads = new Error('Network error');

			const result = await computeMonthlyEstimatedLeadValue({ now: fixedDate });

			expect(warnSpy).toHaveBeenCalledWith(
				expect.stringContaining('[meta-lead-value] Failed to compute from database'),
				expect.objectContaining({ code: expect.any(String) }),
			);
			expect(result.estimatedValue).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(result.isFallback).toBe(true);
		});
	});

	describe('pagination (> 1000 rows)', () => {
		it('paginates and aggregates populations exceeding the 1000-row API cap with order=id.asc', async () => {
			const fixedDate = new Date('2026-10-26T12:00:00.000Z');
			// Generate 1500 leads: 1000 on page 1, 500 on page 2
			const leadsPage1 = Array.from({ length: 1000 }, (_, i) => ({
				id: `lead-${String(i).padStart(4, '0')}`,
				status: 'new',
			}));
			const leadsPage2 = Array.from({ length: 500 }, (_, i) => ({
				id: `lead-${String(1000 + i).padStart(4, '0')}`,
				status: 'new',
			}));
			// Generate 1200 orders: 1000 on page 1 (50 MXN each), 200 on page 2 (50 MXN each) -> total 60,000 MXN
			const ordersPage1 = Array.from({ length: 1000 }, (_, i) => ({
				id: `order-${String(i).padStart(4, '0')}`,
				status: 'paid',
				amount_paid: 50,
				total_amount: 50,
			}));
			const ordersPage2 = Array.from({ length: 200 }, (_, i) => ({
				id: `order-${String(1000 + i).padStart(4, '0')}`,
				status: 'paid',
				amount_paid: 50,
				total_amount: 50,
			}));

			mockRestRequest
				.mockResolvedValueOnce(leadsPage1)
				.mockResolvedValueOnce(leadsPage2)
				.mockResolvedValueOnce(ordersPage1)
				.mockResolvedValueOnce(ordersPage2)
				.mockResolvedValueOnce([]); // classifications

			const result = await computeMonthlyEstimatedLeadValue({ now: fixedDate });

			expect(mockRestRequest).toHaveBeenCalledTimes(5);
			// Verify that every single pagination call carries stable sorting order=id.asc
			for (const call of mockRestRequest.mock.calls) {
				expect(call[0].pathWithQuery).toContain('order=id.asc');
			}

			expect(result.totalLeads).toBe(1500);
			expect(result.totalSales).toBe(1200);
			expect(result.totalRevenue).toBe(60000);
			// 60,000 / 1500 = 40 MXN
			expect(result.estimatedValue).toBe(40);
			expect(result.isFallback).toBe(false);
		});

		it('fetchAllCommercialRows returns empty array when table is empty', async () => {
			mockRestRequest.mockResolvedValueOnce([]);
			const rows = await fetchAllCommercialRows<{ id: string }>('empty_table');
			expect(rows).toEqual([]);
		});
	});

	describe('getEstimatedLeadValue and getEstimatedLeadValueSync', () => {
		const fixedDate = new Date('2026-10-15T12:00:00.000Z');

		it('returns cached value if present for current month', async () => {
			setEstimatedLeadValueCache({
				totalLeads: 50,
				totalSales: 5,
				totalRevenue: 7500,
				leadToSaleRate: 0.1,
				averageTicket: 1500,
				estimatedValue: 150,
				currency: 'MXN',
				isFallback: false,
				computedAt: fixedDate.toISOString(),
				month: '2026-10',
			});

			const value = await getEstimatedLeadValue(fixedDate);
			expect(value).toBe(150);
			expect(mockRestRequest).not.toHaveBeenCalled();

			const syncValue = getEstimatedLeadValueSync(fixedDate);
			expect(syncValue).toBe(150);
		});

		it('recomputes when cache is from a different month', async () => {
			setEstimatedLeadValueCache({
				totalLeads: 50,
				totalSales: 5,
				totalRevenue: 7500,
				leadToSaleRate: 0.1,
				averageTicket: 1500,
				estimatedValue: 120,
				currency: 'MXN',
				isFallback: false,
				computedAt: '2026-09-01T00:00:00.000Z',
				month: '2026-09',
			});

			simulatedDb.leads = [{ id: 'lead-1', status: 'new' }];
			simulatedDb.orders = [
				{
					id: 'order-1',
					status: 'deposit_paid',
					amount_paid: 1500,
					total_amount: 1500,
				},
			];

			const value = await getEstimatedLeadValue(fixedDate); // 2026-10
			expect(value).toBe(1500); // 1500 / 1
		});

		it('getEstimatedLeadValueSync returns default fallback when cache is empty', () => {
			clearEstimatedLeadValueCache();
			expect(getEstimatedLeadValueSync(fixedDate)).toBe(
				DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN,
			);
		});
	});

	describe('Worker instance recycling and shared snapshot persistence', () => {
		const fixedDate = new Date('2026-10-26T12:00:00.000Z');

		it('persists monthly snapshot to Supabase and cold Worker isolates resolve it without rescanning', async () => {
			simulatedDb.leads = [{ id: 'lead-1', status: 'new' }];
			simulatedDb.orders = [
				{ id: 'order-1', status: 'paid', amount_paid: 300, total_amount: 300 },
			];

			// Worker isolate 1 executes scheduled recalculation
			const status = await runMetaEstimatedLeadValueRecalculation(fixedDate);
			expect(status).toBe('completed');
			expect(await getEstimatedLeadValue(fixedDate)).toBe(300);
			expect(simulatedDb.insights.get('2026-10-01')).toBeDefined();
			expect(simulatedDb.insights.get('2026-10-01')?.estimatedValue).toBe(300);

			// Clear mock calls to observe Worker isolate 2 queries
			mockRestRequest.mockClear();

			// Subsequent database calls return different values (e.g. sales made later in the month)
			simulatedDb.leads = [
				{ id: 'lead-1', status: 'new' },
				{ id: 'lead-2', status: 'new' },
			];
			simulatedDb.orders = [
				{ id: 'order-1', status: 'paid', amount_paid: 300, total_amount: 300 },
				{ id: 'order-2', status: 'paid', amount_paid: 700, total_amount: 700 },
			];

			// Simulate recycling the Worker instance: module memory cache is reset (cold isolate)
			clearEstimatedLeadValueCache();

			// Cold instance must resolve the published monthly snapshot (300) from Supabase
			const valueOnRecycledInstance = await getEstimatedLeadValue(fixedDate);
			expect(valueOnRecycledInstance).toBe(300);

			// Assert that isolate 2 queried the shared Supabase snapshot row, NOT leads or sales_orders
			expect(mockRestRequest).toHaveBeenCalledWith(
				expect.objectContaining({
					pathWithQuery: expect.stringContaining('meta_ads_insights_daily'),
					method: 'GET',
				}),
			);
			const queriedPaths = mockRestRequest.mock.calls.map((c) => c[0].pathWithQuery);
			expect(queriedPaths.some((p) => p.startsWith('leads'))).toBe(false);
			expect(queriedPaths.some((p) => p.startsWith('sales_orders'))).toBe(false);

			// Synchronous getter also reads the snapshot now warmed in memory
			expect(getEstimatedLeadValueSync(fixedDate)).toBe(300);
		});
	});

	describe('legitimate fallback caching vs transient errors', () => {
		const fixedDate = new Date('2026-10-26T12:00:00.000Z');

		it('caches and persists legitimate fallback (zero paid sales) to avoid scanning tables on every SSR render', async () => {
			// Table has leads but 0 paid sales (current production state)
			simulatedDb.leads = [
				{ id: 'lead-1', status: 'new' },
				{ id: 'lead-2', status: 'contacted' },
			];
			simulatedDb.orders = []; // No sales

			// 1st call on cold isolate: computes fallback 150 MXN, persists to Supabase and caches in memory
			const val1 = await getEstimatedLeadValue(fixedDate);
			expect(val1).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(simulatedDb.insights.get('2026-10-01')).toMatchObject({
				estimatedValue: 150,
				isFallback: true,
				totalLeads: 2,
				totalSales: 0,
			});

			// 2nd call in same isolate: served from in-memory cache accelerator without ANY DB queries
			mockRestRequest.mockClear();
			const val2 = await getEstimatedLeadValue(fixedDate);
			expect(val2).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(mockRestRequest).not.toHaveBeenCalled();

			// 3rd call on a new cold isolate: resolves snapshot from Supabase without scanning leads/orders
			clearEstimatedLeadValueCache();
			mockRestRequest.mockClear();
			const val3 = await getEstimatedLeadValue(fixedDate);
			expect(val3).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);
			expect(mockRestRequest).toHaveBeenCalledTimes(1);
			expect(mockRestRequest.mock.calls[0][0].pathWithQuery).toContain(
				'meta_ads_insights_daily',
			);
		});

		it('temporary read outage does not freeze fallback once database recovers', async () => {
			// First read fails due to temporary network outage
			simulatedDb.throwOnLeads = new Error('temporary database outage');

			const fallbackValue = await getEstimatedLeadValue(fixedDate);
			expect(fallbackValue).toBe(DEFAULT_FALLBACK_ESTIMATED_LEAD_VALUE_MXN);

			// Transient error is NOT persisted or cached
			expect(simulatedDb.insights.get('2026-10-01')).toBeUndefined();

			// Database recovers on next call
			delete simulatedDb.throwOnLeads;
			simulatedDb.leads = [{ id: 'lead-1', status: 'new' }];
			simulatedDb.orders = [
				{ id: 'order-1', status: 'paid', amount_paid: 300, total_amount: 300 },
			];

			const recoveredValue = await getEstimatedLeadValue(fixedDate);
			expect(recoveredValue).toBe(300);
			expect(simulatedDb.insights.get('2026-10-01')?.estimatedValue).toBe(300);
		});

		it('scheduled recalculation reports failed and does not freeze fallback on database error', async () => {
			simulatedDb.throwOnOrders = new Error('transient scheduled error');

			const status = await runMetaEstimatedLeadValueRecalculation(fixedDate);
			expect(status).toBe('failed');
			expect(errorSpy).toHaveBeenCalledWith(
				'[meta-lead-value][recalculation] failed',
				expect.objectContaining({ error: expect.any(Object) }),
			);
			expect(simulatedDb.insights.get('2026-10-01')).toBeUndefined();

			// Snapshot was not frozen with fallback; healthy database call succeeds
			delete simulatedDb.throwOnOrders;
			simulatedDb.leads = [{ id: 'lead-1', status: 'new' }];
			simulatedDb.orders = [
				{ id: 'order-1', status: 'paid', amount_paid: 300, total_amount: 300 },
			];

			const retryStatus = await runMetaEstimatedLeadValueRecalculation(fixedDate);
			expect(retryStatus).toBe('completed');
			expect(await getEstimatedLeadValue(fixedDate)).toBe(300);
			expect(simulatedDb.insights.get('2026-10-01')?.estimatedValue).toBe(300);
		});
	});

	describe('runMetaEstimatedLeadValueRecalculation', () => {
		it('executes recalculation and logs completed outcome', async () => {
			simulatedDb.leads = [{ id: 'lead-1', status: 'new' }];
			simulatedDb.orders = [
				{ id: 'order-1', status: 'paid', amount_paid: 1000, total_amount: 1000 },
			];

			const status = await runMetaEstimatedLeadValueRecalculation();
			expect(status).toBe('completed');
			expect(infoSpy).toHaveBeenCalledWith(
				'[meta-lead-value][recalculation] completed',
				expect.objectContaining({
					estimatedValue: 1000,
					currency: 'MXN',
					totalLeads: 1,
					totalSales: 1,
				}),
			);
		});
	});
});

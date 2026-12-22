/** @jest-environment node */
import { supabaseRestRequest } from '@/lib/server/supabase';
import { getEnv } from '@/lib/server/env';
import {
	deliveryMode,
	summarizeMetaDelivery,
	type DeliveryEventRow,
	type PaidOrderRow,
} from '@/lib/tracking/meta-delivery';
import { loadMetaDelivery } from '@/lib/tracking/meta-delivery.server';
import { presentDelivery, presentQuality } from '@/lib/tracking/technical-view';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/server/env', () => ({ getEnv: jest.fn() }));

const now = new Date('2026-12-21T18:00:00Z');
const event = (overrides: Partial<DeliveryEventRow>): DeliveryEventRow => ({
	id: 'event',
	order_id: null,
	lead_id: null,
	customer_id: null,
	event_id: 'lead:1',
	status: 'sent',
	created_at: '2026-12-20T00:00:00Z',
	updated_at: null,
	next_attempt_at: null,
	claim_expires_at: null,
	...overrides,
});
const order = (overrides: Partial<PaidOrderRow>): PaidOrderRow => ({
	id: 'o1',
	order_number: 'P-1',
	customer_id: null,
	lead_id: null,
	status: 'paid',
	is_past_sale: false,
	total_amount: '1000.00',
	amount_paid: '1000.00',
	...overrides,
});
const summarize = (
	events: DeliveryEventRow[],
	orders: PaidOrderRow[] = [],
	mode: 'production' | 'disabled' | 'test' = 'production',
) => summarizeMetaDelivery(events, orders, mode, now);

describe('Meta delivery state', () => {
	it('reads any unknown delivery mode as disabled', () => {
		expect([' Production ', 'test', 'on', null].map(deliveryMode)).toEqual([
			'production',
			'test',
			'disabled',
			'disabled',
		]);
	});

	it.each([
		[[], 'correct'],
		[[event({ status: 'pending' })], 'attention'],
		[[event({ status: 'failed' })], 'error'],
		[[event({ status: 'ambiguous' })], 'error'],
	] as const)('summarizes the queue as %#', (events, status) => {
		expect(summarize([...events]).status).toBe(status);
	});

	it('never reports a disabled delivery as failing', () => {
		expect(summarize([event({ status: 'failed' })], [], 'disabled').status).toBe(
			'safe-disabled',
		);
	});

	it('keeps failures older than a week as history', () => {
		const delivery = summarize([
			event({ status: 'failed', created_at: '2026-12-01T00:00:00Z' }),
			event({
				status: 'failed',
				created_at: '2026-12-01T00:00:00Z',
				updated_at: '2026-12-20T00:00:00Z',
				next_attempt_at: '2026-12-22T00:00:00Z',
			}),
			event({ status: 'sending', claim_expires_at: '2026-12-21T17:00:00Z' }),
		]);
		expect(delivery).toMatchObject({
			status: 'error',
			failed: 1,
			olderFailures: 1,
			scheduledRetries: 1,
			waiting: 1,
			expiredClaims: 1,
		});
	});

	it('lists the payments without their event', () => {
		const delivery = summarize(
			[
				event({ order_id: 'o1', event_id: 'purchase:o1:deposit_paid' }),
				event({ order_id: 'o1', event_id: 'order-settled:o1' }),
				event({ order_id: 'o2', event_id: 'purchase:o2:deposit_paid' }),
			],
			[
				order({}),
				order({ id: 'o2', order_number: 'P-2' }),
				order({
					id: 'o3',
					order_number: null,
					status: 'deposit_paid',
					amount_paid: '400.00',
				}),
				order({ id: 'o4', order_number: 'P-4', is_past_sale: true, amount_paid: 1200 }),
				order({ id: 'o5', order_number: 'P-5', status: 'cancelled' }),
			],
		);
		expect(delivery.depositsWithoutEvent).toEqual([{ id: 'o3', label: 'o3' }]);
		expect(delivery.settlementsWithoutEvent).toEqual([{ id: 'o2', label: 'P-2' }]);
		expect(delivery.overpaidOrders).toEqual([{ id: 'o4', label: 'P-4' }]);
	});

	it('leaves QA records out and never reads delivered page views', async () => {
		jest.mocked(getEnv).mockReturnValue('production');
		jest.mocked(supabaseRestRequest).mockImplementation(async ({ pathWithQuery }) => {
			if (pathWithQuery.startsWith('commercial_record_classifications'))
				return [
					{ id: 'c1', record_type: 'sales_order', record_id: 'qa', revoked_at: null },
				] as never;
			if (pathWithQuery.startsWith('sales_orders'))
				return [order({ id: 'qa' }), order({})] as never;
			return [] as never;
		});
		const delivery = await loadMetaDelivery(now);
		expect(delivery.depositsWithoutEvent.map(({ id }) => id)).toEqual(['o1']);
		const paths = jest
			.mocked(supabaseRestRequest)
			.mock.calls.map(([call]) => call.pathWithQuery);
		expect(paths).toHaveLength(3);
		expect(paths.find((path) => path.startsWith('meta_conversion_events'))).toContain(
			'or=(status.in.(pending,sending,failed,ambiguous),event_name.in.(Purchase,OrderSettled))',
		);
	});
});

describe('technical view wording', () => {
	it('lists only the checks that found something', () => {
		const clean = presentDelivery(summarize([]));
		expect(clean).toMatchObject({ label: 'Correcto', notes: [], checks: [] });
		expect(clean.meaning).toMatch(/No hay nada que hacer/);
		const pending = presentDelivery(summarize([], [order({})], 'test'));
		expect(pending.checks.map((check) => check.title)).toEqual([
			'Anticipos que no se avisaron a Meta',
			'Liquidaciones que no se avisaron a Meta',
		]);
		expect(pending.notes[0]).toMatch(/Modo de prueba/);
		// Deliveries are fine, but the payments below still need a look.
		expect(pending).toMatchObject({ label: 'Correcto' });
		expect(pending.meaning).toMatch(/hay pagos por revisar/);
		// Nothing is created while delivery is off, so nothing is missing.
		expect(presentDelivery(summarize([], [order({})], 'disabled')).checks).toEqual([]);
	});

	it('marks an old weekly report and keeps unknown quality unknown', () => {
		const review = {
			version: 1 as const,
			startDate: '2026-12-14',
			endDate: '2026-12-20',
			generatedAt: '2026-12-21T12:00:00Z',
			quality: [
				{
					event: 'Lead',
					emq: null,
					coverage: 80,
					browserKeys: null,
					serverKeys: 100,
					dedupCoverage: 0,
				},
			],
			insights: { adsDays: 5 },
			commercial: null,
			notice: 'sent' as const,
		};
		const view = presentQuality(review, now);
		expect(view).toMatchObject({ week: 'Semana del 14 al 20 dic', stale: false });
		expect(view.adsDays).toContain('5 de 7 días');
		expect(view.events[0]).toMatchObject({ match: 'Sin dato', coverage: '80 %' });
		expect(presentQuality(review, new Date('2026-12-29T18:00:00Z')).stale).toBe(true);
	});
});

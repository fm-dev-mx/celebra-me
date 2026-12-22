/**
 * @jest-environment node
 */
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/commercial/quick-sale/quick-sale.service', () => ({
	addQuickSalePayment: jest.fn(),
	listInvitationsForSale: jest.fn(),
	registerQuickSale: jest.fn(),
	todayInCommercialZone: () => '2026-12-14',
}));

import { pastSaleKey } from '@/lib/commercial/quick-sale/past-sales-csv';
import {
	PAST_SALES_BATCH_SIZE,
	applyPastSalesBatch,
	countPlannedRows,
	planPastSalesSheet,
} from '@/lib/commercial/quick-sale/past-sales-import.service';
import {
	addQuickSalePayment,
	listInvitationsForSale,
	registerQuickSale,
} from '@/lib/commercial/quick-sale/quick-sale.service';
import { supabaseRestRequest } from '@/lib/server/supabase';

const HEADER =
	'slug,tipo_evento,cliente,fecha_evento,paquete,precio,anticipo,fecha_venta,origen,notas';
const sheet = (...lines: string[]) => [HEADER, ...lines].join('\n');
const invitation = (slug: string, order: { id: string; orderNumber: string } | null = null) => ({
	id: `id-${slug}`,
	title: slug,
	slug,
	eventType: 'xv',
	clientName: null,
	clientEmail: null,
	clientWhatsapp: null,
	order,
});

const registered = {
	orderId: 'o',
	orderNumber: 'CM-1',
	leadCard: { status: 'no_lead' as const },
};

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(supabaseRestRequest).mockResolvedValue([] as never);
	jest.mocked(registerQuickSale).mockResolvedValue(registered);
});

describe('planPastSalesSheet', () => {
	it('plans the sheet against the invitations', async () => {
		jest.mocked(listInvitationsForSale).mockResolvedValue([invitation('ana')] as never);
		const plan = await planPastSalesSheet(
			sheet(
				'ana,xv,Cliente Ana,,,1500,500,2026-11-20,,',
				'zoe,xv,Cliente Zoe,,,1,1,2026-11-20,,',
			),
		);
		expect(plan.map((row) => row.action)).toEqual(['load', 'error']);
	});

	it('refuses a sheet it cannot read with a 400', async () => {
		await expect(planPastSalesSheet('slug,cliente\nana,Ana')).rejects.toMatchObject({
			status: 400,
		});
	});

	it('finds the sales an earlier run created by their key', async () => {
		jest.mocked(listInvitationsForSale).mockResolvedValue([invitation('ana')] as never);
		jest.mocked(supabaseRestRequest).mockResolvedValue([
			{
				id: 'order-1',
				status: 'cancelled',
				amount_paid: 0,
				idempotency_key: pastSaleKey('id-ana'),
			},
		] as never);
		const plan = await planPastSalesSheet(sheet('ana,xv,Cliente Ana,,,1500,500,2026-11-20,,'));
		expect(plan[0].action).toBe('cancelled');
	});
});

describe('applyPastSalesBatch', () => {
	const planOf = async (...lines: string[]) => {
		jest.mocked(listInvitationsForSale).mockResolvedValue(
			lines.map((_, index) => invitation(`s${index}`)) as never,
		);
		return planPastSalesSheet(
			sheet(...lines.map((_, i) => `s${i},xv,Cliente ${i},,,1500,500,2026-11-20,,`)),
		);
	};

	it('records every row as a past sale and defers nothing behind the response', async () => {
		const plan = await planOf('a', 'b');
		const result = await applyPastSalesBatch(plan, 'admin-id');
		expect(result).toEqual({ applied: 2, remaining: 0, failure: null });
		for (const [input, context] of jest.mocked(registerQuickSale).mock.calls) {
			expect(input.isRetroactive).toBe(true);
			expect(context).toEqual({ actorId: 'admin-id' });
		}
	});

	it('records one batch and reports what remains', async () => {
		const plan = await planOf(...Array.from({ length: PAST_SALES_BATCH_SIZE + 3 }, () => 'x'));
		const result = await applyPastSalesBatch(plan, 'admin-id');
		expect(result.applied).toBe(PAST_SALES_BATCH_SIZE);
		expect(result.remaining).toBe(3);
		expect(registerQuickSale).toHaveBeenCalledTimes(PAST_SALES_BATCH_SIZE);
	});

	it('records the payment an earlier run could not', async () => {
		jest.mocked(listInvitationsForSale).mockResolvedValue([
			invitation('ana', { id: 'order-1', orderNumber: 'CM-9' }),
		] as never);
		jest.mocked(supabaseRestRequest).mockResolvedValue([
			{
				id: 'order-1',
				status: 'confirmed',
				amount_paid: 0,
				idempotency_key: pastSaleKey('id-ana'),
			},
		] as never);
		const plan = await planPastSalesSheet(sheet('ana,xv,Cliente Ana,,,1500,500,2026-11-20,,'));
		const result = await applyPastSalesBatch(plan, 'admin-id');
		expect(result.applied).toBe(1);
		expect(registerQuickSale).not.toHaveBeenCalled();
		expect(addQuickSalePayment).toHaveBeenCalledWith(
			'order-1',
			expect.objectContaining({ amount: 500, paidAt: '2026-11-20' }),
			{ actorId: 'admin-id' },
		);
	});

	it('stops at the first failure and says which row', async () => {
		const plan = await planOf('a', 'b', 'c');
		jest.mocked(registerQuickSale)
			.mockResolvedValueOnce(registered)
			.mockRejectedValueOnce(new Error('boom'));
		const result = await applyPastSalesBatch(plan, 'admin-id');
		expect(result).toEqual({
			applied: 1,
			remaining: 2,
			failure: { line: 3, key: 'xv/s1', message: 'boom' },
		});
		expect(registerQuickSale).toHaveBeenCalledTimes(2);
	});

	it('records nothing while a row has an error', async () => {
		jest.mocked(listInvitationsForSale).mockResolvedValue([invitation('ana')] as never);
		const plan = await planPastSalesSheet(
			sheet(
				'ana,xv,Cliente Ana,,,1500,500,2026-11-20,,',
				'zoe,xv,Cliente Zoe,,,1,1,2026-11-20,,',
			),
		);
		expect(countPlannedRows(plan).error).toBe(1);
		const result = await applyPastSalesBatch(plan, 'admin-id');
		expect(result).toEqual({ applied: 0, remaining: 1, failure: null });
		expect(registerQuickSale).not.toHaveBeenCalled();
	});
});

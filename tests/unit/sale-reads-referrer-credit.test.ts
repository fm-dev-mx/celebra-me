/** @jest-environment node */
import { listQuickSales } from '@/lib/commercial/quick-sale/sale-reads.service';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';

jest.mock('@/lib/tracking/commercial-pagination.server', () => ({ readAllPages: jest.fn() }));
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

const row = (id: string, referrer_credit_awarded: string | null) => ({
	id,
	order_number: `CMO-${id}`,
	status: 'confirmed',
	total_amount: '1600.00',
	referrer_credit_awarded,
});

it('reads the referral credit each sale gave, zero when the column is empty', async () => {
	jest.mocked(readAllPages).mockImplementation(async (path: string) =>
		path.startsWith('sales_orders')
			? ([row('a', '200.00'), row('b', null)] as never)
			: ([] as never),
	);

	const sales = await listQuickSales();

	expect(sales.map((sale) => sale.referrerCreditAwarded)).toEqual([200, 0]);
	expect(readAllPages).toHaveBeenCalledWith(expect.stringContaining('referrer_credit_awarded'));
});

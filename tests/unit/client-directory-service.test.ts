/** @jest-environment node */
import { loadClientDetail, loadClientList } from '@/lib/commercial/client-directory.service';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';

jest.mock('@/lib/tracking/commercial-pagination.server', () => ({ readAllPages: jest.fn() }));
jest.mock('@/lib/tracking/commercial-test-records.server', () => ({ loadTestRecords: jest.fn() }));

const NOW = new Date('2026-12-21T18:00:00Z');
const created_at = '2026-12-20T18:00:00Z';
const leadRow = (id: string, customer_id: string | null = null) => ({
	id,
	lead_code: `CM-${id.toUpperCase()}`,
	customer_id,
	name: `Persona ${id}`,
	stage: 'new',
	created_at,
});
const customerRow = (id: string) => ({ id, display_name: `Cliente ${id}`, created_at });
const orderRow = (id: string, customer_id: string, extra: object = {}) => ({
	id,
	order_number: `CMO-${id.toUpperCase()}`,
	customer_id,
	lead_id: null,
	status: 'paid',
	event_date: '2027-02-20',
	total_amount: '1600.00',
	amount_paid: '1600.00',
	created_at,
	invitation_id: 'inv',
	invitations: { status: 'published', access: null },
	...extra,
});

function answer(rows: Record<string, unknown[]>) {
	jest.mocked(readAllPages).mockImplementation(
		async (path: string) => (rows[path.split('?')[0]] ?? []) as never,
	);
}

const input = { filter: 'todas', query: '', offset: 0 } as const;

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(loadTestRecords).mockResolvedValue([]);
});

it('leaves out test records and the customers known only through them', async () => {
	jest.mocked(loadTestRecords).mockResolvedValue([
		{ id: '1', record_type: 'lead', record_id: 'qalead' },
		{ id: '2', record_type: 'sales_order', record_id: 'qaorder' },
		{ id: '3', record_type: 'customer', record_id: 'qacustomer' },
	] as never);
	answer({
		leads: [leadRow('qalead'), leadRow('real')],
		customers: [customerRow('qacustomer'), customerRow('onlytests'), customerRow('ana')],
		sales_orders: [orderRow('qaorder', 'onlytests'), orderRow('sale', 'ana')],
	});
	const list = await loadClientList(input, NOW);
	expect(list.items.map((item) => item.key).sort()).toEqual(['ana', 'real']);
	expect(list.currentPrice).toBeGreaterThan(0);
});

it('counts an invitation without an access row as not delivered', async () => {
	answer({
		customers: [customerRow('ana')],
		sales_orders: [orderRow('sale', 'ana')],
		invitation_data_requests: [
			{ order_id: 'sale', status: 'submitted', submitted_at: created_at },
		],
	});
	expect((await loadClientDetail('ana', NOW)).client.action?.kind).toBe('deliver');

	answer({
		customers: [customerRow('ana')],
		sales_orders: [
			orderRow('sale', 'ana', {
				invitations: [
					{
						status: 'published',
						access: { payment_status: 'paid', public_access: 'enabled' },
					},
				],
			}),
		],
	});
	expect((await loadClientDetail('ana', NOW)).client.action).toBeNull();
});

it('answers 404 for an unknown client and fails when a table cannot be read', async () => {
	answer({});
	await expect(loadClientDetail('CM-ZZZZZZ', NOW)).rejects.toMatchObject({ status: 404 });
	jest.mocked(readAllPages).mockRejectedValue(new Error('down'));
	await expect(loadClientList(input, NOW)).rejects.toThrow('down');
});

it('reads what a client has in favor for recommending someone', async () => {
	answer({ customers: [{ ...customerRow('ana'), referral_credit_mxn: '200.00' }] });
	expect((await loadClientDetail('ana', NOW)).referralCredit).toBe(200);
	expect(readAllPages).toHaveBeenCalledWith(expect.stringContaining('referral_credit_mxn'));

	answer({ leads: [leadRow('prospect')] });
	expect((await loadClientDetail('prospect', NOW)).referralCredit).toBe(0);
});

it('reads the referral credit each order gave', async () => {
	answer({
		customers: [customerRow('ana')],
		sales_orders: [orderRow('sale', 'ana', { referrer_credit_awarded: '200.00' })],
	});
	const detail = await loadClientDetail('ana', NOW);
	expect(detail.orders[0].referrerCreditAwarded).toBe(200);
	expect(readAllPages).toHaveBeenCalledWith(expect.stringContaining('referrer_credit_awarded'));
});

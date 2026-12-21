jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	findCommercialLeadByCode,
	listCustomersWithConfirmedSales,
} from '@/lib/commercial/customer.repository';
import { selectAwareRest } from '../helpers/select-aware-rest';

const rest = jest.mocked(supabaseRestRequest);

function customer(id: string) {
	return {
		id,
		display_name: `Cliente ${id}`,
		email: null,
		phone_e164: null,
		referral_code: null,
		city: null,
		country: 'MX',
		is_past_client: false,
		referral_credit_mxn: 0,
	};
}

function order(id: string, customerId: string) {
	return { id, customer_id: customerId, customers: customer(customerId) };
}

function mockReads(orders: unknown[], classifications: unknown[]) {
	rest.mockImplementation((async ({ pathWithQuery }: { pathWithQuery: string }) =>
		pathWithQuery.startsWith('sales_orders') ? orders : classifications) as never);
}

describe('listCustomersWithConfirmedSales', () => {
	beforeEach(() => rest.mockReset());

	it('leaves out a customer whose only sale is marked as a QA test', async () => {
		mockReads(
			[order('o-test', 'c-test'), order('o-real', 'c-real')],
			[{ record_type: 'sales_order', record_id: 'o-test' }],
		);
		const customers = await listCustomersWithConfirmedSales();
		expect(customers.map((c) => c.id)).toEqual(['c-real']);
	});

	it('keeps a customer who also has a real sale', async () => {
		mockReads(
			[order('o-test', 'c-1'), order('o-real', 'c-1')],
			[{ record_type: 'sales_order', record_id: 'o-test' }],
		);
		const customers = await listCustomersWithConfirmedSales();
		expect(customers.map((c) => c.id)).toEqual(['c-1']);
	});

	it('leaves out a customer marked as a QA test', async () => {
		mockReads(
			[order('o-1', 'c-test'), order('o-2', 'c-real')],
			[{ record_type: 'customer', record_id: 'c-test' }],
		);
		const customers = await listCustomersWithConfirmedSales();
		expect(customers.map((c) => c.id)).toEqual(['c-real']);
	});

	it('lists each customer once', async () => {
		mockReads([order('o-1', 'c-1'), order('o-2', 'c-1')], []);
		const customers = await listCustomersWithConfirmedSales();
		expect(customers).toHaveLength(1);
	});
});

it('reads the stage of a lead, not only the status that never changes', async () => {
	rest.mockImplementation(
		selectAwareRest({
			leads: [{ id: 'lead-1', lead_code: 'CM-ABC123', status: 'new', stage: 'qualified' }],
		}) as never,
	);
	await expect(findCommercialLeadByCode('CM-ABC123')).resolves.toMatchObject({
		stage: 'qualified',
	});
});

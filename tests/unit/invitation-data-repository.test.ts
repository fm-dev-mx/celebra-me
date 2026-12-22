/** @jest-environment node */
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

import {
	findInvitationDataOrder,
	findInvitationDataRequestByTokenHash,
	listSubmittedInvitationData,
} from '@/lib/invitation-data/repository';
import { supabaseRestRequest } from '@/lib/server/supabase';

const rest = jest.mocked(supabaseRestRequest);

beforeEach(() => {
	jest.clearAllMocks();
	rest.mockResolvedValue([] as never);
});

describe('invitation data reads', () => {
	// sales_orders has two foreign keys to customers (customer_id, referred_by_customer_id);
	// an unhinted embed is ambiguous in PostgREST (PGRST201) and answers a 500.
	it.each([
		['the list to review', () => listSubmittedInvitationData()],
		['the order behind a new link', () => findInvitationDataOrder('order-1')],
		['the form behind a link', () => findInvitationDataRequestByTokenHash('a'.repeat(64))],
	])('names the customer foreign key when reading %s', async (_label, read) => {
		await read();
		const [[request]] = rest.mock.calls;
		expect(request.pathWithQuery).toContain(
			'customers!sales_orders_customer_id_fkey(display_name,phone_e164)',
		);
		expect(request.pathWithQuery).not.toContain('customers(');
	});
});

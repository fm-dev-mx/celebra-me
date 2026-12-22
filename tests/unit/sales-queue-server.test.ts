/** @jest-environment node */
import { assertDemoFollowupsReadable, loadSalesQueue } from '@/lib/commercial/sales-queue.server';
import { findRecentCommercialLeads } from '@/lib/commercial/customer.repository';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/commercial/customer.repository', () => ({
	findRecentCommercialLeads: jest.fn(),
}));
jest.mock('@/lib/tracking/commercial-test-records.server', () => ({ loadTestRecords: jest.fn() }));

const recent = jest.mocked(findRecentCommercialLeads);
const lead = (id: string, customerId: string | null = null) => ({ id, customerId });
const answer = (leads: ReturnType<typeof lead>[]) => recent.mockResolvedValue(leads as never);

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(loadTestRecords).mockResolvedValue([
		{ id: 'c1', record_type: 'lead', record_id: 'lead-qa' },
		{ id: 'c2', record_type: 'customer', record_id: 'customer-qa' },
	] as never);
});

describe('loadSalesQueue', () => {
	it('keeps the latest ten real leads in order, without QA leads or QA customers', async () => {
		answer([
			lead('lead-qa'),
			lead('lead-of-qa-customer', 'customer-qa'),
			...Array.from({ length: 12 }, (_, index) => lead(`lead-${index + 1}`)),
		]);

		const queue = await loadSalesQueue();

		expect(queue.map(({ id }) => id)).toEqual(
			Array.from({ length: 10 }, (_, index) => `lead-${index + 1}`),
		);
		expect(recent).toHaveBeenCalledWith({ withoutPastSales: true, limit: 50 });
	});

	it('fails when the leads cannot be read, so an empty queue always means no leads', async () => {
		recent.mockRejectedValue(new Error('down'));
		await expect(loadSalesQueue()).rejects.toThrow('down');
	});
});

it('reads a single follow-up to know the table answers', async () => {
	jest.mocked(supabaseRestRequest).mockResolvedValue([]);
	await assertDemoFollowupsReadable();
	expect(supabaseRestRequest).toHaveBeenCalledWith({
		pathWithQuery: 'commercial_demo_followups?select=id&limit=1',
		useServiceRole: true,
	});
});

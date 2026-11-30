jest.mock('@/lib/rsvp/repositories/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/rsvp/repositories/supabase';
import { findTestQaClassification } from '@/lib/commercial/meta-capi/test-qa-guard';

const request = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

function lastPath(): string {
	const call = request.mock.calls.at(-1);
	if (!call) throw new Error('No request was made.');
	return (call[0] as { pathWithQuery: string }).pathWithQuery;
}

describe('findTestQaClassification', () => {
	beforeEach(() => request.mockReset());

	it('asks for an active test_qa mark on the event, order, lead or customer', async () => {
		request.mockResolvedValue([]);
		await findTestQaClassification({
			id: 'event-1',
			order_id: 'order-1',
			lead_id: 'lead-1',
			customer_id: 'customer-1',
		});
		const path = lastPath();
		expect(path).toContain('commercial_record_classifications?');
		expect(path).toContain('classification=eq.test_qa');
		expect(path).toContain('revoked_at=is.null');
		expect(path).toContain('and(record_type.eq.meta_conversion_event,record_id.eq.event-1)');
		expect(path).toContain('and(record_type.eq.sales_order,record_id.eq.order-1)');
		expect(path).toContain('and(record_type.eq.lead,record_id.eq.lead-1)');
		expect(path).toContain('and(record_type.eq.customer,record_id.eq.customer-1)');
		expect(request.mock.calls[0]?.[0]).toMatchObject({ method: 'GET', useServiceRole: true });
	});

	it('leaves out the links the event does not have', async () => {
		request.mockResolvedValue([]);
		await findTestQaClassification({ id: 'event-1', order_id: null });
		const path = lastPath();
		expect(path).toContain('record_type.eq.meta_conversion_event');
		expect(path).not.toContain('record_type.eq.sales_order');
		expect(path).not.toContain('record_type.eq.lead');
	});

	it('returns nothing when no mark exists', async () => {
		request.mockResolvedValue([]);
		await expect(findTestQaClassification({ id: 'event-1' })).resolves.toBeUndefined();
	});

	it('blocks the event when any linked record is a QA test', async () => {
		request.mockResolvedValue([{ id: 'classification-1' }]);
		await expect(
			findTestQaClassification({ id: 'event-1', order_id: 'order-1' }),
		).resolves.toEqual({
			errorCode: 'TEST_QA',
			errorMessage: expect.stringContaining('QA test'),
		});
	});

	it('encodes ids so they cannot change the filter', async () => {
		request.mockResolvedValue([]);
		await findTestQaClassification({ id: 'a,b)' });
		expect(lastPath()).toContain('record_id.eq.a%2Cb)');
	});
});

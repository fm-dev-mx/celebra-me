jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import { findLeadOrderAttribution, upsertLead } from '@/lib/tracking/lead.repository';

const mockRestRequest = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

describe('upsertLead', () => {
	beforeEach(() => jest.clearAllMocks());

	it('does not regress status or erase identity when an existing lead is resubmitted with blanks', async () => {
		mockRestRequest
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([{ id: 'lead-id', lead_code: 'CM-ABC123', status: 'quoted' }]);

		const result = await upsertLead({
			leadCode: 'CM-ABC123',
			sessionId: 'session-1',
			channel: 'contact_form',
			status: 'new',
			name: '   ',
			email: '',
			phone: '',
			consentContact: true,
			consentMarketing: true,
		});

		expect(result.status).toBe('quoted');
		expect(mockRestRequest).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				method: 'PATCH',
				body: {
					consent_contact: true,
					consent_marketing: true,
					session_id: 'session-1',
				},
			}),
		);
	});
});

describe('findLeadOrderAttribution', () => {
	it("reads only the customer's leads created before the given instant", async () => {
		mockRestRequest.mockResolvedValue([]);
		await expect(
			findLeadOrderAttribution({
				customerId: 'customer-1',
				createdBefore: '2026-03-15T07:00:00.000Z',
			}),
		).resolves.toBeNull();
		expect(mockRestRequest.mock.calls.at(-1)?.[0].pathWithQuery).toContain(
			'leads?customer_id=eq.customer-1&created_at=lt.2026-03-15T07%3A00%3A00.000Z&order=created_at.desc',
		);
	});
});

jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));
jest.mock('@/lib/commercial/meta-capi/lead-stage-events', () => ({
	enqueueMetaCrmLeadSalesStageEvents: jest.fn(),
}));

import { updateLeadStage } from '@/lib/commercial/lead-record.service';
import { enqueueMetaCrmLeadSalesStageEvents } from '@/lib/commercial/meta-capi/lead-stage-events';
import { supabaseRestRequest } from '@/lib/server/supabase';

const mockEnqueueStageEvents = jest.mocked(enqueueMetaCrmLeadSalesStageEvents);
const mockRestRequest = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;
const LEAD_ID = '6c0a8f5e-2b1d-4c3a-9e7f-1a2b3c4d5e6f';

function row(overrides: Record<string, unknown> = {}) {
	return {
		id: LEAD_ID,
		lead_code: 'CM-AB3CD4',
		created_at: '2026-10-30T18:00:00.000Z',
		channel: 'whatsapp',
		route: 'chat',
		name: 'Ana',
		phone: '6561234567',
		phone_e164: '+526561234567',
		event_type: 'xv',
		event_date: '2027-03-12',
		utm_source: 'meta',
		utm_medium: null,
		utm_campaign: 'XV otoño',
		utm_content: 'Video 1',
		ad_code: 'A07',
		fbc: null,
		fbp: null,
		fbclid: null,
		ttclid: null,
		ctwa_clid: null,
		stage: 'new',
		lost_reason: null,
		package_value: '1490.00',
		stage_changed_at: null,
		qualified_at: '2026-10-30T19:00:00.000Z',
		order_confirmed_at: null,
		order_cancelled_at: null,
		paid_delivered_at: null,
		lost_at: null,
		...overrides,
	};
}

function pathOf(call: number): string {
	return (mockRestRequest.mock.calls[call][0] as { pathWithQuery: string }).pathWithQuery;
}

describe('lead record service', () => {
	beforeEach(() => jest.clearAllMocks());

	it('maps the stored row to a lead record', async () => {
		mockRestRequest.mockResolvedValueOnce([{ stage: 'new' }]).mockResolvedValueOnce([row()]);
		const record = await updateLeadStage({ leadId: LEAD_ID, stage: 'new' });
		expect(record).toMatchObject({
			leadCode: 'CM-AB3CD4',
			phone: '+526561234567',
			campaign: 'XV otoño',
			ad: 'Video 1',
			packageValue: 1490,
			stageDates: { qualified: '2026-10-30T19:00:00.000Z' },
		});
	});

	it('stamps the new stage from the stored one', async () => {
		mockRestRequest
			.mockResolvedValueOnce([{ stage: 'new' }])
			.mockResolvedValueOnce([row({ stage: 'lost', lost_reason: 'price' })]);
		const record = await updateLeadStage({
			leadId: LEAD_ID,
			stage: 'lost',
			lostReason: 'price',
		});
		const patch = mockRestRequest.mock.calls[1][0] as { method: string; body: object };
		expect(patch.method).toBe('PATCH');
		expect(patch.body).toMatchObject({ stage: 'lost', lost_reason: 'price' });
		expect(patch.body).toHaveProperty('lost_at');
		expect(record.lostReason).toBe('price');
	});

	it('queues the Meta sales-stage events from the updated lead', async () => {
		mockRestRequest
			.mockResolvedValueOnce([{ stage: 'qualified' }])
			.mockResolvedValueOnce([row({ route: 'landing', stage: 'order_confirmed' })]);

		await updateLeadStage({ leadId: LEAD_ID, stage: 'order_confirmed' });

		expect(mockEnqueueStageEvents).toHaveBeenCalledWith(
			expect.objectContaining({
				id: LEAD_ID,
				route: 'landing',
				stage: 'order_confirmed',
				packageValue: 1490,
			}),
		);
	});

	it('still saves the stage when the Meta event cannot be queued', async () => {
		const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		mockEnqueueStageEvents.mockRejectedValueOnce(new Error('outbox down'));
		mockRestRequest
			.mockResolvedValueOnce([{ stage: 'new' }])
			.mockResolvedValueOnce([row({ route: 'landing', stage: 'qualified' })]);

		await expect(
			updateLeadStage({ leadId: LEAD_ID, stage: 'qualified' }),
		).resolves.toMatchObject({ stage: 'qualified' });
		expect(consoleError).toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it('changes nothing when the card already left the expected stage', async () => {
		mockRestRequest.mockResolvedValueOnce([{ stage: 'paid_delivered' }]);
		await expect(
			updateLeadStage(
				{ leadId: LEAD_ID, stage: 'order_confirmed' },
				{ expectedStage: 'new' },
			),
		).rejects.toMatchObject({ status: 409 });
		expect(mockRestRequest).toHaveBeenCalledTimes(1);
	});

	it('reports a card that changed between the read and the write', async () => {
		mockRestRequest.mockResolvedValueOnce([{ stage: 'new' }]).mockResolvedValueOnce([]);
		await expect(
			updateLeadStage(
				{ leadId: LEAD_ID, stage: 'order_confirmed' },
				{ expectedStage: 'new' },
			),
		).rejects.toMatchObject({ status: 409 });
		expect(pathOf(1)).toContain('&stage=eq.new&');
		expect(mockEnqueueStageEvents).not.toHaveBeenCalled();
	});

	it('moves the card without telling Meta when asked to', async () => {
		mockRestRequest
			.mockResolvedValueOnce([{ stage: 'new' }])
			.mockResolvedValueOnce([row({ route: 'landing', stage: 'order_confirmed' })]);
		await expect(
			updateLeadStage(
				{ leadId: LEAD_ID, stage: 'order_confirmed' },
				{ suppressEvents: true },
			),
		).resolves.toMatchObject({ stage: 'order_confirmed' });
		expect(mockEnqueueStageEvents).not.toHaveBeenCalled();
	});

	it('returns 404 for an unknown lead', async () => {
		mockRestRequest.mockResolvedValueOnce([]);
		await expect(
			updateLeadStage({ leadId: LEAD_ID, stage: 'qualified' }),
		).rejects.toMatchObject({
			status: 404,
		});
	});
});

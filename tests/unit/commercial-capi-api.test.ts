jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
	requireAdminStrongSession: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/service', () => ({
	processPendingMetaConversionEvents: jest.fn(),
	deliverMetaConversionEvent: jest.fn(),
}));

jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import {
	processPendingMetaConversionEvents,
	deliverMetaConversionEvent,
} from '@/lib/commercial/meta-capi/service';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { POST, GET } from '@/pages/api/dashboard/commercial/meta-conversions/process';
import { createApiContext } from '../helpers/api-mocks';

const mockRequireAdminMutationAccess = requireAdminMutationAccess as jest.MockedFunction<
	typeof requireAdminMutationAccess
>;
const mockRequireAdminStrongSession = requireAdminStrongSession as jest.MockedFunction<
	typeof requireAdminStrongSession
>;
const mockProcessPending = processPendingMetaConversionEvents as jest.MockedFunction<
	typeof processPendingMetaConversionEvents
>;
const mockDeliverMetaConversionEvent = deliverMetaConversionEvent as jest.MockedFunction<
	typeof deliverMetaConversionEvent
>;
const mockRestRequest = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

beforeEach(() => {
	jest.clearAllMocks();
	mockRequireAdminMutationAccess.mockResolvedValue({
		userId: 'admin-user-id',
		isSuperAdmin: true,
	} as never);
	mockRequireAdminStrongSession.mockResolvedValue({
		userId: 'admin-user-id',
		isSuperAdmin: true,
	} as never);
	mockProcessPending.mockResolvedValue({
		processed: 5,
		failed: 1,
		skipped: 0,
		ambiguous: 0,
	});
	mockRestRequest.mockResolvedValue([
		{
			id: 'conv-id-1',
			event_name: 'Purchase',
			event_id: 'purchase:123',
			value: 899,
			currency: 'MXN',
			status: 'sent',
			created_at: '2026-07-08T12:00:00.000Z',
		},
	]);
});

describe('/api/dashboard/commercial/meta-conversions/process', () => {
	describe('POST', () => {
		it('runs batch process of pending conversions as an admin mutation', async () => {
			const request = new Request(
				'https://www.celebra-me.com/api/dashboard/commercial/meta-conversions/process',
				{ method: 'POST' },
			);

			const response = await POST(createApiContext(request) as never);
			const body = await response.json();

			expect(response.status).toBe(200);
			expect(mockRequireAdminMutationAccess).toHaveBeenCalledWith(
				request,
				{},
				'commercial:meta-conversions:process',
			);
			expect(mockProcessPending).toHaveBeenCalledTimes(1);
			expect(body.data).toEqual({ processed: 5, failed: 1, skipped: 0, ambiguous: 0 });
		});

		it('manually requeues and retries a specific conversion event when action is requeue', async () => {
			mockDeliverMetaConversionEvent.mockResolvedValue('sent');
			mockRestRequest.mockResolvedValueOnce([{ id: 'target-event-id', status: 'pending' }]);
			const request = new Request(
				'https://www.celebra-me.com/api/dashboard/commercial/meta-conversions/process',
				{
					method: 'POST',
					body: JSON.stringify({
						action: 'requeue',
						eventId: 'target-event-id',
						reason: 'Revisión operativa aprobada',
					}),
				},
			);

			const response = await POST(createApiContext(request) as never);
			const body = await response.json();

			expect(response.status).toBe(200);
			expect(mockRequireAdminMutationAccess).toHaveBeenCalledWith(
				request,
				{},
				'commercial:meta-conversions:requeue',
			);
			expect(mockRestRequest).toHaveBeenCalledWith(
				expect.objectContaining({
					method: 'POST',
					pathWithQuery: 'rpc/recover_meta_conversion_event',
					body: expect.objectContaining({
						p_event_id: 'target-event-id',
						p_reason: 'Revisión operativa aprobada',
					}),
				}),
			);
			expect(mockDeliverMetaConversionEvent).not.toHaveBeenCalled();
			expect(body.data).toEqual({ eventId: 'target-event-id', status: 'pending' });
		});
	});

	describe('GET', () => {
		it('returns recent conversion logs under admin session', async () => {
			const request = new Request(
				'https://www.celebra-me.com/api/dashboard/commercial/meta-conversions/process',
				{ method: 'GET' },
			);

			const response = await GET(createApiContext(request) as never);
			const body = await response.json();

			expect(response.status).toBe(200);
			expect(mockRequireAdminStrongSession).toHaveBeenCalledWith(request);
			expect(mockRestRequest).toHaveBeenCalledWith(
				expect.objectContaining({
					pathWithQuery: expect.stringContaining('meta_conversion_events'),
				}),
			);
			expect(body.data[0].id).toBe('conv-id-1');
		});

		it('returns the events Meta has not received with what was tried on each one', async () => {
			mockRestRequest.mockImplementation(async ({ pathWithQuery }) => {
				if (pathWithQuery.startsWith('meta_conversion_delivery_attempts'))
					return [
						{ conversion_event_id: 'conv-id-1', attempt_number: 1 },
						{ conversion_event_id: 'conv-id-2', attempt_number: 1 },
					] as never;
				if (pathWithQuery.startsWith('meta_conversion_recoveries'))
					throw new Error('history unavailable');
				return [{ id: 'conv-id-1', event_name: 'Purchase' }] as never;
			});
			const request = new Request(
				'https://www.celebra-me.com/api/dashboard/commercial/meta-conversions/process',
				{ method: 'GET' },
			);

			const response = await GET(createApiContext(request) as never);

			expect((await response.json()).data).toEqual([
				{
					id: 'conv-id-1',
					event_name: 'Purchase',
					attempt_history: [{ conversion_event_id: 'conv-id-1', attempt_number: 1 }],
					recovery_history: [],
				},
			]);
			expect(mockRestRequest.mock.calls[0][0].pathWithQuery).toContain('status=neq.sent');
		});
	});
});

/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/commercial/demo-followup.service', () => ({
	recordDemoFollowup: jest.fn(),
}));

import { POST } from '@/pages/api/dashboard/commercial/demo-followups';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { recordDemoFollowup } from '@/lib/commercial/demo-followup.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockMutationAccess = jest.mocked(requireAdminMutationAccess);
const mockRecordFollowup = jest.mocked(recordDemoFollowup);

const VALID_INPUT = {
	idempotencyKey: '11111111-1111-4111-8111-111111111111',
	leadCode: 'CM-AB1234',
	demoSlug: 'demo-boda-clasica',
	action: 'demo_shared' as const,
	lossReason: 'not_reported' as const,
	occurredAt: '2026-09-10T12:00:00.000Z',
};

describe('POST /api/dashboard/commercial/demo-followups', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockMutationAccess.mockResolvedValue({ userId: 'admin-1' } as never);
	});

	it.each([
		[401, 'unauthorized'],
		[403, 'forbidden'],
	] as const)('rejects non-admin with %d before calling service', async (status, code) => {
		mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

		const response = await POST(createApiContext(createMockRequest(VALID_INPUT)) as never);

		expect(response.status).toBe(status);
		expect(mockMutationAccess).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			'commercial:demo-followups:write',
		);
		expect(mockRecordFollowup).not.toHaveBeenCalled();
	});

	it('rejects malformed payload with 400', async () => {
		const response = await POST(
			createApiContext(createMockRequest({ ...VALID_INPUT, leadCode: 'invalid' })) as never,
		);

		expect(response.status).toBe(400);
		expect(mockRecordFollowup).not.toHaveBeenCalled();
	});

	it('records a demo followup for an authenticated admin', async () => {
		const saved = { id: 'fu-1', demo_slug: VALID_INPUT.demoSlug };
		mockRecordFollowup.mockResolvedValue(saved as never);

		const response = await POST(createApiContext(createMockRequest(VALID_INPUT)) as never);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true, data: saved });
		expect(mockRecordFollowup).toHaveBeenCalledWith(VALID_INPUT, 'admin-1');
	});
});

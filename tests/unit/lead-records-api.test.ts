/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/commercial/lead-record.service', () => ({
	updateLeadStage: jest.fn(),
}));

import { PATCH } from '@/pages/api/dashboard/commercial/lead-records';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { updateLeadStage } from '@/lib/commercial/lead-record.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockMutationAccess = jest.mocked(requireAdminMutationAccess);
const mockUpdateStage = jest.mocked(updateLeadStage);

const PATCH_INPUT = {
	leadId: '11111111-1111-4111-8111-111111111111',
	stage: 'qualified' as const,
};

describe('/api/dashboard/commercial/lead-records', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockMutationAccess.mockResolvedValue({ userId: 'admin-1' } as never);
	});

	it.each([
		[401, 'unauthorized'],
		[403, 'forbidden'],
	] as const)('rejects non-admin with %d before updating lead stage', async (status, code) => {
		mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

		const response = await PATCH(createApiContext(createMockRequest(PATCH_INPUT)) as never);

		expect(response.status).toBe(status);
		expect(mockMutationAccess).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			'commercial:lead-records:write',
		);
		expect(mockUpdateStage).not.toHaveBeenCalled();
	});

	it('rejects lost stage without lostReason with 400', async () => {
		const response = await PATCH(
			createApiContext(createMockRequest({ ...PATCH_INPUT, stage: 'lost' })) as never,
		);

		expect(response.status).toBe(400);
		expect(mockUpdateStage).not.toHaveBeenCalled();
	});

	it('updates lead stage for an authenticated admin', async () => {
		const updated = { id: PATCH_INPUT.leadId, stage: 'qualified' };
		mockUpdateStage.mockResolvedValue(updated as never);

		const response = await PATCH(createApiContext(createMockRequest(PATCH_INPUT)) as never);

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true, data: updated });
		expect(mockUpdateStage).toHaveBeenCalledWith(PATCH_INPUT);
	});
});

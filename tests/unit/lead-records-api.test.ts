/** @jest-environment node */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({
	requireAdminRateLimit: jest.fn(),
}));

jest.mock('@/lib/server/authorization', () => ({
	requireAdminStrongSession: jest.fn(),
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/commercial/lead-record.service', () => ({
	createChatLead: jest.fn(),
	searchLeadRecords: jest.fn(),
	updateLeadStage: jest.fn(),
}));

import { GET, PATCH, POST } from '@/pages/api/dashboard/commercial/lead-records';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import {
	createChatLead,
	searchLeadRecords,
	updateLeadStage,
} from '@/lib/commercial/lead-record.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockRateLimit = jest.mocked(requireAdminRateLimit);
const mockStrongSession = jest.mocked(requireAdminStrongSession);
const mockMutationAccess = jest.mocked(requireAdminMutationAccess);
const mockSearchLeads = jest.mocked(searchLeadRecords);
const mockCreateLead = jest.mocked(createChatLead);
const mockUpdateStage = jest.mocked(updateLeadStage);

const CREATE_INPUT = {
	adCode: 'A07',
	name: 'Laura Méndez',
	phone: '5512345678',
};

const PATCH_INPUT = {
	leadId: '11111111-1111-4111-8111-111111111111',
	stage: 'qualified' as const,
};

describe('/api/dashboard/commercial/lead-records', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockRateLimit.mockResolvedValue(undefined as never);
		mockStrongSession.mockResolvedValue({ userId: 'admin-1' } as never);
		mockMutationAccess.mockResolvedValue({ userId: 'admin-1' } as never);
	});

	describe('GET', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before searching leads', async (status, code) => {
			mockStrongSession.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await GET(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/commercial/lead-records?q=laura',
					),
				) as never,
			);

			expect(response.status).toBe(status);
			expect(mockRateLimit).toHaveBeenCalledWith(
				expect.anything(),
				'commercial:lead-records:read',
			);
			expect(mockSearchLeads).not.toHaveBeenCalled();
		});

		it('searches lead records for an authenticated admin', async () => {
			mockSearchLeads.mockResolvedValue([{ id: 'lead-1' }] as never);

			const response = await GET(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/commercial/lead-records?q=laura',
					),
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				success: true,
				data: [{ id: 'lead-1' }],
			});
			expect(mockSearchLeads).toHaveBeenCalledWith('laura');
		});
	});

	describe('POST', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before creating chat lead', async (status, code) => {
			mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await POST(createApiContext(createMockRequest(CREATE_INPUT)) as never);

			expect(response.status).toBe(status);
			expect(mockMutationAccess).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				'commercial:lead-records:write',
			);
			expect(mockCreateLead).not.toHaveBeenCalled();
		});

		it('creates a chat lead with status 201 for an authenticated admin', async () => {
			const created = { id: 'lead-2', adCode: 'A07' };
			mockCreateLead.mockResolvedValue(created as never);

			const response = await POST(createApiContext(createMockRequest(CREATE_INPUT)) as never);

			expect(response.status).toBe(201);
			await expect(response.json()).resolves.toEqual({ success: true, data: created });
			expect(mockCreateLead).toHaveBeenCalledWith(
				expect.objectContaining({
					adCode: 'A07',
					name: 'Laura Méndez',
					phone: '5512345678',
				}),
			);
		});
	});

	describe('PATCH', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects non-admin with %d before updating lead stage',
			async (status, code) => {
				mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await PATCH(
					createApiContext(createMockRequest(PATCH_INPUT)) as never,
				);

				expect(response.status).toBe(status);
				expect(mockMutationAccess).toHaveBeenCalledWith(
					expect.anything(),
					expect.anything(),
					'commercial:lead-records:write',
				);
				expect(mockUpdateStage).not.toHaveBeenCalled();
			},
		);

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
});

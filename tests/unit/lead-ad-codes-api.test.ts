/** @jest-environment node */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({
	requireAdminRateLimit: jest.fn(),
}));

jest.mock('@/lib/server/authorization', () => ({
	requireAdminStrongSession: jest.fn(),
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/commercial/lead-record.service', () => ({
	listAdCodes: jest.fn(),
	upsertAdCode: jest.fn(),
}));

import { GET, POST } from '@/pages/api/dashboard/commercial/lead-ad-codes';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { listAdCodes, upsertAdCode } from '@/lib/commercial/lead-record.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockRateLimit = jest.mocked(requireAdminRateLimit);
const mockStrongSession = jest.mocked(requireAdminStrongSession);
const mockMutationAccess = jest.mocked(requireAdminMutationAccess);
const mockListAdCodes = jest.mocked(listAdCodes);
const mockUpsertAdCode = jest.mocked(upsertAdCode);

const VALID_INPUT = {
	code: 'a-07',
	label: 'Campaña Otoño',
	platform: 'meta' as const,
	active: true,
};

describe('/api/dashboard/commercial/lead-ad-codes', () => {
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
		] as const)('rejects non-admin with %d before listing ad codes', async (status, code) => {
			mockStrongSession.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await GET(createApiContext(createMockRequest()) as never);

			expect(response.status).toBe(status);
			expect(mockRateLimit).toHaveBeenCalledWith(
				expect.anything(),
				'commercial:lead-records:read',
			);
			expect(mockListAdCodes).not.toHaveBeenCalled();
		});

		it('lists ad codes for an authenticated admin', async () => {
			mockListAdCodes.mockResolvedValue([{ code: 'A07', label: 'Campaña Otoño' }] as never);

			const response = await GET(createApiContext(createMockRequest()) as never);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				success: true,
				data: [{ code: 'A07', label: 'Campaña Otoño' }],
			});
		});
	});

	describe('POST', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before upserting ad code', async (status, code) => {
			mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await POST(createApiContext(createMockRequest(VALID_INPUT)) as never);

			expect(response.status).toBe(status);
			expect(mockMutationAccess).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				'commercial:lead-ad-codes:write',
			);
			expect(mockUpsertAdCode).not.toHaveBeenCalled();
		});

		it('rejects invalid ad code with 400', async () => {
			const response = await POST(
				createApiContext(createMockRequest({ ...VALID_INPUT, code: '123456' })) as never,
			);

			expect(response.status).toBe(400);
			expect(mockUpsertAdCode).not.toHaveBeenCalled();
		});

		it('upserts a normalized ad code for an authenticated admin', async () => {
			const saved = { code: 'A07', label: 'Campaña Otoño', platform: 'meta', active: true };
			mockUpsertAdCode.mockResolvedValue(saved as never);

			const response = await POST(createApiContext(createMockRequest(VALID_INPUT)) as never);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ success: true, data: saved });
			expect(mockUpsertAdCode).toHaveBeenCalledWith(
				expect.objectContaining({
					code: 'A07',
					label: 'Campaña Otoño',
					platform: 'meta',
					active: true,
				}),
			);
		});
	});
});

/** @jest-environment node */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({
	requireAdminRateLimit: jest.fn(),
}));

jest.mock('@/lib/server/authorization', () => ({
	requireAdminStrongSession: jest.fn(),
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/intake/services/draft-generation.service', () => ({
	getDraft: jest.fn(),
	createDraftRevision: jest.fn(),
	updateDraftContentByInvitation: jest.fn(),
}));

jest.mock('@/lib/intake/services/publishing.service', () => ({
	getPublicationPreflight: jest.fn(),
	publishDraft: jest.fn(),
}));

jest.mock('@/lib/dashboard/dto/intake-mapper', () => ({
	toInvitationContentDraftDTO: jest.fn(),
}));

jest.mock('@/lib/server/runtime-mutation-context', () => ({
	createRuntimeMutationCommandContext: jest.fn(),
}));

jest.mock('@/lib/commercial/lead-card-sync.service', () => ({
	syncLeadCardsForInvitation: jest.fn(),
}));

import { syncLeadCardsForInvitation } from '@/lib/commercial/lead-card-sync.service';
import { GET, PATCH, POST } from '@/pages/api/dashboard/intake/[id]/draft';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import {
	createDraftRevision,
	getDraft,
	updateDraftContentByInvitation,
} from '@/lib/intake/services/draft-generation.service';
import { getPublicationPreflight, publishDraft } from '@/lib/intake/services/publishing.service';
import { toInvitationContentDraftDTO } from '@/lib/dashboard/dto/intake-mapper';
import { createRuntimeMutationCommandContext } from '@/lib/server/runtime-mutation-context';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockRateLimit = jest.mocked(requireAdminRateLimit);
const mockStrongSession = jest.mocked(requireAdminStrongSession);
const mockMutationAccess = jest.mocked(requireAdminMutationAccess);
const mockGetDraft = jest.mocked(getDraft);
const mockCreateRevision = jest.mocked(createDraftRevision);
const mockUpdateDraft = jest.mocked(updateDraftContentByInvitation);
const mockPreflight = jest.mocked(getPublicationPreflight);
const mockPublishDraft = jest.mocked(publishDraft);
const mockToDraftDTO = jest.mocked(toInvitationContentDraftDTO);
const mockCommandContext = jest.mocked(createRuntimeMutationCommandContext);

const INVITATION_ID = '11111111-1111-4111-8111-111111111111';
const URL_STR = `http://localhost/api/dashboard/intake/${INVITATION_ID}/draft`;
const ADMIN_SESSION = { userId: 'admin-1', isSuperAdmin: true };
const COMMAND_CONTEXT = { operationId: 'op-1', environment: 'local' };

describe('/api/dashboard/intake/[id]/draft', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockRateLimit.mockResolvedValue(undefined as never);
		mockStrongSession.mockResolvedValue(ADMIN_SESSION as never);
		mockMutationAccess.mockResolvedValue(ADMIN_SESSION as never);
		mockCommandContext.mockResolvedValue(COMMAND_CONTEXT as never);
		mockToDraftDTO.mockImplementation((draft) => ({ id: draft.id, mapped: true }) as never);
	});

	describe('GET', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects non-admin read with %d before fetching draft',
			async (status, code) => {
				mockStrongSession.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await GET(
					createApiContext(createMockRequest(undefined, undefined, URL_STR), {
						id: INVITATION_ID,
					}) as never,
				);

				expect(response.status).toBe(status);
				expect(mockRateLimit).toHaveBeenCalledWith(expect.anything(), 'intake:draft');
				expect(mockGetDraft).not.toHaveBeenCalled();
			},
		);

		it('returns the mapped draft for an authenticated admin', async () => {
			mockGetDraft.mockResolvedValue({ id: 'draft-1' } as never);

			const response = await GET(
				createApiContext(createMockRequest(undefined, undefined, URL_STR), {
					id: INVITATION_ID,
				}) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				draft: { id: 'draft-1', mapped: true },
			});
			expect(mockGetDraft).toHaveBeenCalledWith(INVITATION_ID);
		});
	});

	describe('POST', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects non-admin POST with %d before calling services',
			async (status, code) => {
				mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await POST(
					createApiContext(createMockRequest({ action: 'revise' }, undefined, URL_STR), {
						id: INVITATION_ID,
					}) as never,
				);

				expect(response.status).toBe(status);
				expect(mockCreateRevision).not.toHaveBeenCalled();
				expect(mockPublishDraft).not.toHaveBeenCalled();
			},
		);

		it('creates a draft revision for an authenticated admin', async () => {
			mockCreateRevision.mockResolvedValue({ id: 'draft-2' } as never);

			const response = await POST(
				createApiContext(createMockRequest({ action: 'revise' }, undefined, URL_STR), {
					id: INVITATION_ID,
				}) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				draft: { id: 'draft-2', mapped: true },
			});
			expect(mockCreateRevision).toHaveBeenCalledWith(INVITATION_ID);
			expect(syncLeadCardsForInvitation).not.toHaveBeenCalled();
		});

		it('publishes a draft for an authenticated admin', async () => {
			mockPreflight.mockResolvedValue({
				expectedDraftUpdatedAt: '2026-09-10T12:00:00.000Z',
			} as never);
			mockPublishDraft.mockResolvedValue({
				draft: { id: 'draft-3' },
				publishedContent: { slug: 'boda-demo' },
				outcome: 'published',
			} as never);

			const response = await POST(
				createApiContext(createMockRequest({ action: 'publish' }, undefined, URL_STR), {
					id: INVITATION_ID,
				}) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				draft: { id: 'draft-3', mapped: true },
				publishedContent: { slug: 'boda-demo' },
				outcome: 'published',
			});
			expect(mockPublishDraft).toHaveBeenCalledWith(
				INVITATION_ID,
				expect.objectContaining({
					expectedDraftUpdatedAt: '2026-09-10T12:00:00.000Z',
					idempotencyKey: expect.any(String),
				}),
				COMMAND_CONTEXT,
			);
			expect(syncLeadCardsForInvitation).toHaveBeenCalledWith(INVITATION_ID);
		});
	});

	describe('PATCH', () => {
		const validBody = {
			expectedUpdatedAt: '2026-09-10T12:00:00.000Z',
			content: { eventType: 'boda' },
		};

		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects non-admin PATCH with %d before updating draft',
			async (status, code) => {
				mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await PATCH(
					createApiContext(createMockRequest(validBody, undefined, URL_STR), {
						id: INVITATION_ID,
					}) as never,
				);

				expect(response.status).toBe(status);
				expect(mockUpdateDraft).not.toHaveBeenCalled();
			},
		);

		it('updates draft content for an authenticated admin', async () => {
			mockUpdateDraft.mockResolvedValue({ id: 'draft-4' } as never);

			const response = await PATCH(
				createApiContext(createMockRequest(validBody, undefined, URL_STR), {
					id: INVITATION_ID,
				}) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				draft: { id: 'draft-4', mapped: true },
			});
			expect(mockUpdateDraft).toHaveBeenCalledWith(
				INVITATION_ID,
				{
					expectedUpdatedAt: validBody.expectedUpdatedAt,
					content: validBody.content,
				},
				COMMAND_CONTEXT,
			);
		});
	});
});

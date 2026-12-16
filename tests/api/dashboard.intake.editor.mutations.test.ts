/** @jest-environment node */
jest.mock('@/lib/intake/editor-api', () => ({
	requireEditorMutationAccess: jest.fn(),
	requireInvitationId: (id: string | undefined) => id ?? '',
}));

jest.mock('@/lib/intake/services/invitation-editor.service', () => ({
	getInvitationEditorContext: jest.fn(),
	reconcileInvitationRsvp: jest.fn(),
	restoreInvitationEditorSection: jest.fn(),
	saveInvitationEditorMetadata: jest.fn(),
	saveInvitationEditorSection: jest.fn(),
}));

jest.mock('@/lib/server/runtime-mutation-context', () => ({
	createRuntimeMutationCommandContext: jest.fn(),
}));

import { PATCH as patchMetadata } from '@/pages/api/dashboard/intake/[id]/editor/metadata';
import { POST as postReconcileRsvp } from '@/pages/api/dashboard/intake/[id]/editor/reconcile-rsvp';
import { POST as postRestoreSection } from '@/pages/api/dashboard/intake/[id]/editor/restore-section';
import { PATCH as patchSection } from '@/pages/api/dashboard/intake/[id]/editor/sections/[section]';
import { requireEditorMutationAccess } from '@/lib/intake/editor-api';
import {
	getInvitationEditorContext,
	reconcileInvitationRsvp,
	restoreInvitationEditorSection,
	saveInvitationEditorMetadata,
	saveInvitationEditorSection,
} from '@/lib/intake/services/invitation-editor.service';
import { createRuntimeMutationCommandContext } from '@/lib/server/runtime-mutation-context';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockEditorAuth = jest.mocked(requireEditorMutationAccess);
const mockCommandContext = jest.mocked(createRuntimeMutationCommandContext);
const mockGetContext = jest.mocked(getInvitationEditorContext);
const mockReconcile = jest.mocked(reconcileInvitationRsvp);
const mockRestoreSection = jest.mocked(restoreInvitationEditorSection);
const mockSaveMetadata = jest.mocked(saveInvitationEditorMetadata);
const mockSaveSection = jest.mocked(saveInvitationEditorSection);

const INVITATION_ID = '11111111-1111-4111-8111-111111111111';
const OPERATION_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_SESSION = { userId: 'admin-1', isSuperAdmin: true };
const COMMAND_CONTEXT = { operationId: OPERATION_ID, environment: 'local' };

const METADATA_BODY = {
	operationId: OPERATION_ID,
	expectedUpdatedAt: '2026-09-10T12:00:00.000Z',
	value: {
		title: 'Boda Ana y Luis',
		slug: 'ana-y-luis',
		status: 'draft',
		clientName: 'Ana López',
		clientEmail: 'ana@example.com',
		clientWhatsapp: '5512345678',
		photosReceived: true,
	},
};

describe('intake editor mutation endpoints', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockEditorAuth.mockResolvedValue(ADMIN_SESSION as never);
		mockCommandContext.mockResolvedValue(COMMAND_CONTEXT as never);
	});

	describe('PATCH /api/dashboard/intake/[id]/editor/metadata', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before saving metadata', async (status, code) => {
			mockEditorAuth.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await patchMetadata(
				createApiContext(
					createMockRequest(
						METADATA_BODY,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/metadata`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(status);
			expect(mockSaveMetadata).not.toHaveBeenCalled();
		});

		it('saves invitation metadata for an authenticated admin', async () => {
			mockSaveMetadata.mockResolvedValue({ updated: true } as never);

			const response = await patchMetadata(
				createApiContext(
					createMockRequest(
						METADATA_BODY,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/metadata`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ updated: true });
			expect(mockCommandContext).toHaveBeenCalledWith(ADMIN_SESSION, 'editor', OPERATION_ID);
			expect(mockSaveMetadata).toHaveBeenCalledWith(
				INVITATION_ID,
				METADATA_BODY,
				COMMAND_CONTEXT,
			);
		});
	});

	describe('POST /api/dashboard/intake/[id]/editor/reconcile-rsvp', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before reconciling RSVP', async (status, code) => {
			mockEditorAuth.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await postReconcileRsvp(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/reconcile-rsvp`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(status);
			expect(mockReconcile).not.toHaveBeenCalled();
		});

		it('reconciles RSVP for an authenticated admin', async () => {
			mockReconcile.mockResolvedValue({ reconciled: true } as never);

			const response = await postReconcileRsvp(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/reconcile-rsvp`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ reconciled: true });
			expect(mockReconcile).toHaveBeenCalledWith(INVITATION_ID);
		});
	});

	describe('POST /api/dashboard/intake/[id]/editor/restore-section', () => {
		const body = {
			section: 'family',
			expectedDraftUpdatedAt: '2026-09-10T12:00:00.000Z',
		};

		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before restoring section', async (status, code) => {
			mockEditorAuth.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await postRestoreSection(
				createApiContext(
					createMockRequest(
						body,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/restore-section`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(status);
			expect(mockRestoreSection).not.toHaveBeenCalled();
			expect(mockGetContext).not.toHaveBeenCalled();
		});

		it('restores the requested section and returns refreshed editor context', async () => {
			mockRestoreSection.mockResolvedValue(undefined as never);
			mockGetContext.mockResolvedValue({ invitation: { id: INVITATION_ID } } as never);

			const response = await postRestoreSection(
				createApiContext(
					createMockRequest(
						body,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/restore-section`,
					),
					{ id: INVITATION_ID },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({
				context: { invitation: { id: INVITATION_ID } },
			});
			expect(mockRestoreSection).toHaveBeenCalledWith(INVITATION_ID, body);
			expect(mockGetContext).toHaveBeenCalledWith(INVITATION_ID);
		});
	});

	describe('PATCH /api/dashboard/intake/[id]/editor/sections/[section]', () => {
		const body = {
			expectedUpdatedAt: '2026-09-10T12:00:00.000Z',
			value: { heading: 'Nuestra historia' },
		};

		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)('rejects non-admin with %d before saving section', async (status, code) => {
			mockEditorAuth.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

			const response = await patchSection(
				createApiContext(
					createMockRequest(
						body,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/sections/messages`,
					),
					{ id: INVITATION_ID, section: 'messages' },
				) as never,
			);

			expect(response.status).toBe(status);
			expect(mockSaveSection).not.toHaveBeenCalled();
		});

		it('returns 404 for an unknown section key', async () => {
			const response = await patchSection(
				createApiContext(
					createMockRequest(
						body,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/sections/unknown`,
					),
					{ id: INVITATION_ID, section: 'unknown' },
				) as never,
			);

			expect(response.status).toBe(404);
			expect(mockSaveSection).not.toHaveBeenCalled();
		});

		it('saves a valid section for an authenticated admin', async () => {
			mockSaveSection.mockResolvedValue({ saved: true } as never);

			const response = await patchSection(
				createApiContext(
					createMockRequest(
						body,
						undefined,
						`http://localhost/api/dashboard/intake/${INVITATION_ID}/editor/sections/messages`,
					),
					{ id: INVITATION_ID, section: 'messages' },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ saved: true });
			expect(mockCommandContext).toHaveBeenCalledWith(ADMIN_SESSION, 'editor');
			expect(mockSaveSection).toHaveBeenCalledWith(
				INVITATION_ID,
				'messages',
				body,
				COMMAND_CONTEXT,
			);
		});
	});
});

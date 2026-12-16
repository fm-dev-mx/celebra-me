/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/server/runtime-mutation-context', () => ({
	createRuntimeMutationCommandContext: jest.fn(),
}));

jest.mock('@/lib/intake/services/invitation-lifecycle.service', () => ({
	mutateInvitationLifecycle: jest.fn(),
}));

import { POST } from '@/pages/api/dashboard/intake/[id]/delete';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { createRuntimeMutationCommandContext } from '@/lib/server/runtime-mutation-context';
import { mutateInvitationLifecycle } from '@/lib/intake/services/invitation-lifecycle.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockAuth = jest.mocked(requireAdminMutationAccess);
const mockCommandContext = jest.mocked(createRuntimeMutationCommandContext);
const mockMutateLifecycle = jest.mocked(mutateInvitationLifecycle);

const INVITATION_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_SESSION = {
	userId: 'admin-1',
	email: 'admin@example.com',
	accessToken: 'token-1',
	role: 'super_admin' as const,
	isSuperAdmin: true,
};
const COMMAND_CONTEXT = { operationId: 'op-1', environment: 'local' };

function invoke(body: unknown, id: string | null = INVITATION_ID) {
	return POST(
		createApiContext(
			createMockRequest(
				body,
				undefined,
				`http://localhost/api/dashboard/intake/${id ?? ''}/delete`,
			),
			id === null ? {} : { id },
		) as never,
	);
}

describe('POST /api/dashboard/intake/[id]/delete', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockAuth.mockResolvedValue(ADMIN_SESSION as never);
		mockCommandContext.mockResolvedValue(COMMAND_CONTEXT as never);
		mockMutateLifecycle.mockResolvedValue({ success: true } as never);
	});

	it('returns 401 for unauthenticated requests with permanent_delete', async () => {
		mockAuth.mockRejectedValue(new ApiError(401, 'unauthorized', 'No autorizado.'));

		const response = await invoke({ action: 'permanent_delete' });

		expect(response.status).toBe(401);
		expect(mockAuth).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			'intake:delete',
		);
		expect(mockMutateLifecycle).not.toHaveBeenCalled();
	});

	it('returns 403 for non-admin requests with permanent_delete', async () => {
		mockAuth.mockRejectedValue(new ApiError(403, 'forbidden', 'Sin acceso administrativo.'));

		const response = await invoke({ action: 'permanent_delete' });

		expect(response.status).toBe(403);
		expect(mockMutateLifecycle).not.toHaveBeenCalled();
	});

	it('returns 400 when invitation id is missing', async () => {
		const response = await invoke({ action: 'permanent_delete' }, null);

		expect(response.status).toBe(400);
		expect(mockMutateLifecycle).not.toHaveBeenCalled();
	});

	it('returns 400 for an invalid lifecycle action', async () => {
		const response = await invoke({ action: 'purge_all' });

		expect(response.status).toBe(400);
		expect(mockMutateLifecycle).not.toHaveBeenCalled();
	});

	it.each(['archive', 'restore', 'permanent_delete'] as const)(
		'allows admin to execute %s lifecycle action',
		async (action) => {
			mockMutateLifecycle.mockResolvedValue({ success: true, action } as never);

			const response = await invoke({ action });

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual({ success: true, action });
			expect(mockAuth).toHaveBeenCalledWith(
				expect.anything(),
				expect.anything(),
				'intake:delete',
			);
			expect(mockCommandContext).toHaveBeenCalledWith(ADMIN_SESSION, 'legacy_dashboard');
			expect(mockMutateLifecycle).toHaveBeenCalledWith(
				INVITATION_ID,
				action,
				COMMAND_CONTEXT,
			);
		},
	);
});

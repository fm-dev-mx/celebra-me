/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
}));

jest.mock('@/lib/intake/services/invitation.service', () => ({
	assignInvitationOwnerService: jest.fn(),
}));

import { POST } from '@/pages/api/dashboard/intake/[id]/assign-owner';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { assignInvitationOwnerService } from '@/lib/intake/services/invitation.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockAuth = jest.mocked(requireAdminMutationAccess);
const mockAssignOwner = jest.mocked(assignInvitationOwnerService);

const INVITATION_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_SESSION = {
	userId: 'admin-1',
	email: 'admin@example.com',
	accessToken: 'token-1',
	role: 'super_admin' as const,
	isSuperAdmin: true,
};

function invoke(id: string | null = INVITATION_ID) {
	return POST(
		createApiContext(
			createMockRequest(
				undefined,
				undefined,
				`http://localhost/api/dashboard/intake/${id ?? ''}/assign-owner`,
			),
			id === null ? {} : { id },
		) as never,
	);
}

describe('POST /api/dashboard/intake/[id]/assign-owner', () => {
	let warnSpy: jest.SpyInstance;
	let infoSpy: jest.SpyInstance;

	beforeEach(() => {
		jest.resetAllMocks();
		warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
		infoSpy = jest.spyOn(console, 'info').mockImplementation(() => {});
		mockAuth.mockResolvedValue(ADMIN_SESSION as never);
	});

	afterEach(() => {
		warnSpy.mockRestore();
		infoSpy.mockRestore();
	});

	it('returns 401 when unauthenticated', async () => {
		mockAuth.mockRejectedValue(new ApiError(401, 'unauthorized', 'No autorizado.'));

		const response = await invoke();

		expect(response.status).toBe(401);
		expect(mockAuth).toHaveBeenCalledWith(
			expect.anything(),
			expect.anything(),
			'intake:assign-owner',
		);
		expect(mockAssignOwner).not.toHaveBeenCalled();
	});

	it('returns 403 for non-admin callers', async () => {
		mockAuth.mockRejectedValue(new ApiError(403, 'forbidden', 'Sin acceso administrativo.'));

		const response = await invoke();

		expect(response.status).toBe(403);
		expect(mockAssignOwner).not.toHaveBeenCalled();
	});

	it('returns 400 when invitation id is missing', async () => {
		const response = await invoke(null);

		expect(response.status).toBe(400);
		expect(mockAssignOwner).not.toHaveBeenCalled();
	});

	it('assigns the authenticated admin as invitation owner', async () => {
		const invitation = { id: INVITATION_ID, ownerUserId: ADMIN_SESSION.userId };
		mockAssignOwner.mockResolvedValue(invitation as never);

		const response = await invoke();

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ invitation });
		expect(mockAssignOwner).toHaveBeenCalledWith(INVITATION_ID, ADMIN_SESSION.userId);
	});
});

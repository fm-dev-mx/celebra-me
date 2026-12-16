/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireDashboardMutationAccess: jest.fn(),
}));

jest.mock('@/lib/rsvp/core/dashboard-guests-lib', () => ({
	requireDashboardRateLimit: jest.fn(),
}));

jest.mock('@/lib/rsvp/services/dashboard-guests.service', () => ({
	recordGuestReminderSent: jest.fn(),
	recordGuestMemoriesReminderSent: jest.fn(),
}));

import { POST as postReminder } from '@/pages/api/dashboard/guests/[guestId]/record-reminder';
import { POST as postMemoriesReminder } from '@/pages/api/dashboard/guests/[guestId]/record-memories-reminder';
import { requireDashboardMutationAccess } from '@/lib/server/authorization';
import { requireDashboardRateLimit } from '@/lib/rsvp/core/dashboard-guests-lib';
import {
	recordGuestMemoriesReminderSent,
	recordGuestReminderSent,
} from '@/lib/rsvp/services/dashboard-guests.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const mockMutationAccess = jest.mocked(requireDashboardMutationAccess);
const mockRateLimit = jest.mocked(requireDashboardRateLimit);
const mockRecordReminder = jest.mocked(recordGuestReminderSent);
const mockRecordMemoriesReminder = jest.mocked(recordGuestMemoriesReminderSent);

const HOST_SESSION = {
	userId: 'user-1',
	email: 'host@example.com',
	accessToken: 'token-1',
	role: 'host_client' as const,
	isSuperAdmin: false,
};

describe('dashboard guest reminder endpoints', () => {
	beforeEach(() => {
		jest.resetAllMocks();
		mockMutationAccess.mockResolvedValue(HOST_SESSION as never);
		mockRateLimit.mockResolvedValue(undefined as never);
	});

	describe('POST /api/dashboard/guests/[guestId]/record-reminder', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects unauthorized caller with %d before recording reminder',
			async (status, code) => {
				mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await postReminder(
					createApiContext(
						createMockRequest(
							undefined,
							undefined,
							'http://localhost/api/dashboard/guests/guest-1/record-reminder',
						),
						{ guestId: 'guest-1' },
					) as never,
				);

				expect(response.status).toBe(status);
				expect(mockRateLimit).not.toHaveBeenCalled();
				expect(mockRecordReminder).not.toHaveBeenCalled();
			},
		);

		it('returns 400 when guestId is empty', async () => {
			const response = await postReminder(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/guests//record-reminder',
					),
					{ guestId: '   ' },
				) as never,
			);

			expect(response.status).toBe(400);
			expect(mockRecordReminder).not.toHaveBeenCalled();
		});

		it('records reminder for an authenticated host or admin', async () => {
			const result = { item: { guestId: 'guest-1', reminderCount: 1 } };
			mockRecordReminder.mockResolvedValue(result as never);

			const response = await postReminder(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/guests/guest-1/record-reminder',
					),
					{ guestId: 'guest-1' },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual(result);
			expect(mockRateLimit).toHaveBeenCalledWith('reminder:user-1', expect.anything());
			expect(mockRecordReminder).toHaveBeenCalledWith({
				guestId: 'guest-1',
				hostAccessToken: 'token-1',
				origin: 'http://localhost',
				actorUserId: 'user-1',
				isSuperAdmin: false,
			});
		});
	});

	describe('POST /api/dashboard/guests/[guestId]/record-memories-reminder', () => {
		it.each([
			[401, 'unauthorized'],
			[403, 'forbidden'],
		] as const)(
			'rejects unauthorized caller with %d before recording memories reminder',
			async (status, code) => {
				mockMutationAccess.mockRejectedValue(new ApiError(status, code, 'Sin acceso.'));

				const response = await postMemoriesReminder(
					createApiContext(
						createMockRequest(
							undefined,
							undefined,
							'http://localhost/api/dashboard/guests/guest-1/record-memories-reminder',
						),
						{ guestId: 'guest-1' },
					) as never,
				);

				expect(response.status).toBe(status);
				expect(mockRateLimit).not.toHaveBeenCalled();
				expect(mockRecordMemoriesReminder).not.toHaveBeenCalled();
			},
		);

		it('returns 400 when guestId is empty', async () => {
			const response = await postMemoriesReminder(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/guests//record-memories-reminder',
					),
					{ guestId: '   ' },
				) as never,
			);

			expect(response.status).toBe(400);
			expect(mockRecordMemoriesReminder).not.toHaveBeenCalled();
		});

		it('records memories reminder for an authenticated host or admin', async () => {
			const result = { item: { guestId: 'guest-1', memoriesReminderCount: 1 } };
			mockRecordMemoriesReminder.mockResolvedValue(result as never);

			const response = await postMemoriesReminder(
				createApiContext(
					createMockRequest(
						undefined,
						undefined,
						'http://localhost/api/dashboard/guests/guest-1/record-memories-reminder',
					),
					{ guestId: 'guest-1' },
				) as never,
			);

			expect(response.status).toBe(200);
			await expect(response.json()).resolves.toEqual(result);
			expect(mockRateLimit).toHaveBeenCalledWith('reminder:user-1', expect.anything());
			expect(mockRecordMemoriesReminder).toHaveBeenCalledWith({
				guestId: 'guest-1',
				hostAccessToken: 'token-1',
				origin: 'http://localhost',
				actorUserId: 'user-1',
				isSuperAdmin: false,
			});
		});
	});
});

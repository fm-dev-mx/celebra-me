import { authBridgeApi } from '@/lib/client/auth/auth-bridge-api';
import { logoutAndRedirect, authLogoutHelper } from '@/lib/client/auth/logout-client';

jest.mock('@/lib/client/auth/auth-bridge-api', () => ({
	authBridgeApi: {
		logout: jest.fn(),
	},
}));

describe('logoutAndRedirect', () => {
	const logoutMock = authBridgeApi.logout as jest.MockedFunction<typeof authBridgeApi.logout>;
	const assignMock = jest.fn();
	const removeItemMock = jest.fn();

	beforeEach(() => {
		jest.clearAllMocks();
		jest.spyOn(authLogoutHelper, 'redirect').mockImplementation(assignMock);
		jest.spyOn(Storage.prototype, 'removeItem').mockImplementation(removeItemMock);
	});

	it('clears what the browser kept and redirects to /login after a successful logout', async () => {
		logoutMock.mockResolvedValueOnce();

		await logoutAndRedirect();

		expect(removeItemMock).toHaveBeenCalledWith('celebra:order-draft');
		expect(removeItemMock).toHaveBeenCalledWith('rsvp-dashboard-event-id');
		expect(assignMock).toHaveBeenCalledWith('/login');
	});

	it('does not redirect when logout fails', async () => {
		logoutMock.mockRejectedValueOnce(new Error('Unable to sign out.'));

		await expect(logoutAndRedirect()).rejects.toThrow('Unable to sign out.');
		expect(removeItemMock).not.toHaveBeenCalled();
		expect(assignMock).not.toHaveBeenCalled();
	});
});

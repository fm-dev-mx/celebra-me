import { DELETE, GET, POST } from '@/pages/api/dashboard/door-access';
import { disableDoorAccess, enableDoorAccess, getDoorAccessStatus } from '@/lib/door/door.service';
import { isDoorCheckInAvailable } from '@/lib/door/door-availability';
import {
	requireDashboardMutationAccess,
	requireDashboardSessionFromLocals,
} from '@/lib/server/authorization';
import { requireDashboardRateLimit } from '@/lib/rsvp/core/dashboard-guests-lib';
import { ApiError } from '@/lib/rsvp/core/errors';

jest.mock('@/lib/server/authorization', () => ({
	requireDashboardSessionFromLocals: jest.fn(),
	requireDashboardMutationAccess: jest.fn(),
}));
jest.mock('@/lib/rsvp/core/dashboard-guests-lib', () => ({ requireDashboardRateLimit: jest.fn() }));
jest.mock('@/lib/door/door.service', () => ({
	disableDoorAccess: jest.fn(),
	enableDoorAccess: jest.fn(),
	getDoorAccessStatus: jest.fn(),
}));
jest.mock('@/lib/door/door-availability', () => ({ isDoorCheckInAvailable: jest.fn() }));

const SESSION = { userId: 'host-1', accessToken: 'token' } as never;

function call(route: typeof GET, query = '?eventId=e1') {
	const url = new URL(`https://celebra-me.com/api/dashboard/door-access${query}`);
	return route({
		url,
		request: new Request(url),
		locals: {},
		cookies: {},
	} as unknown as Parameters<typeof GET>[0]) as Promise<Response>;
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireDashboardSessionFromLocals).mockReturnValue(SESSION);
	jest.mocked(requireDashboardMutationAccess).mockResolvedValue(SESSION);
});

describe('/api/dashboard/door-access', () => {
	it('tells the status and whether the invitation prints door QR codes', async () => {
		jest.mocked(getDoorAccessStatus).mockResolvedValue({ enabled: false, createdAt: null });
		jest.mocked(isDoorCheckInAvailable).mockResolvedValue(true);
		expect(await (await call(GET)).json()).toEqual({
			enabled: false,
			createdAt: null,
			available: true,
		});
	});

	it('returns the new door link once, with its QR', async () => {
		jest.mocked(enableDoorAccess).mockResolvedValue({ token: 'secret', createdAt: 'c' });
		const response = await call(POST);
		const body = await response.json();
		expect(body.url).toBe('https://celebra-me.com/puerta/secret');
		expect(body.qr.size).toBeGreaterThan(0);
		expect(response.headers.get('Cache-Control')).toContain('private');
		expect(requireDashboardRateLimit).toHaveBeenCalledWith(
			'door-access:host-1',
			expect.anything(),
		);
	});

	it('turns the link off', async () => {
		expect(await (await call(DELETE)).json()).toEqual({ enabled: false, createdAt: null });
		expect(disableDoorAccess).toHaveBeenCalledWith({
			eventId: 'e1',
			hostAccessToken: 'token',
		});
	});

	it.each([
		['GET', GET],
		['POST', POST],
		['DELETE', DELETE],
	])('%s needs an event id', async (_method, route) => {
		expect((await call(route, '')).status).toBe(400);
	});

	it.each([
		['POST', POST],
		['DELETE', DELETE],
	])('%s changes nothing without access or past the limit', async (_method, route) => {
		jest.mocked(requireDashboardMutationAccess).mockRejectedValueOnce(
			new ApiError(403, 'forbidden', 'No.'),
		);
		expect((await call(route)).status).toBe(403);
		jest.mocked(requireDashboardRateLimit).mockRejectedValueOnce(
			new ApiError(429, 'rate_limited', 'No.'),
		);
		expect((await call(route)).status).toBe(429);
		expect(enableDoorAccess).not.toHaveBeenCalled();
		expect(disableDoorAccess).not.toHaveBeenCalled();
	});
});

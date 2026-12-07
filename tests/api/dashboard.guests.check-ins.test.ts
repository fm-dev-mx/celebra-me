/**
 * @jest-environment node
 */
jest.mock('@/lib/rsvp/security/rate-limit-provider', () => ({
	checkRateLimit: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/lib/server/authorization', () => {
	const { ApiError } = jest.requireActual(
		'@/lib/rsvp/core/errors',
	) as typeof import('@/lib/rsvp/core/errors');
	const fromLocals = (locals: { session?: unknown }) => {
		if (!locals?.session) throw new ApiError(401, 'unauthorized', 'No autorizado.');
		return locals.session;
	};
	return {
		requireDashboardSessionFromLocals: jest.fn(fromLocals),
		requireDashboardMutationAccess: jest.fn(
			async (_request: Request, _cookies: unknown, locals: { session?: unknown }) =>
				fromLocals(locals),
		),
	};
});

jest.mock('@/lib/door/door.service', () => ({
	listHostGuestCheckIns: jest.fn(),
	voidHostGuestCheckIn: jest.fn(),
}));

import { listHostGuestCheckIns, voidHostGuestCheckIn } from '@/lib/door/door.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { GET, POST } from '@/pages/api/dashboard/guests/[guestId]/check-ins';

const CHECK_IN = '22222222-2222-4222-8222-222222222222';
const URL_BASE = 'http://localhost/api/dashboard/guests/guest-1/check-ins';

const authorizedLocals = {
	session: {
		userId: 'user-1',
		email: 'user@test.com',
		accessToken: 'token-1',
		role: 'host_client' as const,
		isSuperAdmin: false,
	},
};

function context(locals: object, body?: unknown, method = 'POST') {
	const request = new Request(URL_BASE, {
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { request, params: { guestId: 'guest-1' }, url: new URL(URL_BASE), locals } as never;
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe('GET /api/dashboard/guests/[guestId]/check-ins', () => {
	it('answers 401 without a host session and reads nothing', async () => {
		const response = await GET(context({}, undefined, 'GET'));
		expect(response.status).toBe(401);
		expect(listHostGuestCheckIns).not.toHaveBeenCalled();
	});

	it('lists the entries with the host token', async () => {
		const payload = { entries: [], checkedInCount: 0, maxAllowedAttendees: 2 };
		jest.mocked(listHostGuestCheckIns).mockResolvedValue(payload);
		const response = await GET(context(authorizedLocals, undefined, 'GET'));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual(payload);
		expect(listHostGuestCheckIns).toHaveBeenCalledWith({
			guestId: 'guest-1',
			hostAccessToken: 'token-1',
		});
	});
});

describe('POST /api/dashboard/guests/[guestId]/check-ins', () => {
	it('answers 401 without a host session and voids nothing', async () => {
		const response = await POST(context({}, { checkInId: CHECK_IN }));
		expect(response.status).toBe(401);
		expect(voidHostGuestCheckIn).not.toHaveBeenCalled();
	});

	it('answers 400 without an entry id', async () => {
		const response = await POST(context(authorizedLocals, {}));
		expect(response.status).toBe(400);
		expect(voidHostGuestCheckIn).not.toHaveBeenCalled();
	});

	it('voids the entry with the host token', async () => {
		jest.mocked(voidHostGuestCheckIn).mockResolvedValue({
			status: 'ok',
			checkInId: CHECK_IN,
			inviteId: 'i1',
			fullName: 'Fam. Prueba',
			maxAllowedAttendees: 2,
			checkedInCount: 0,
			attendanceStatus: 'confirmed',
			attendeeCount: 2,
			firstCheckedInAt: null,
			lastCheckedInAt: null,
		});
		const response = await POST(context(authorizedLocals, { checkInId: CHECK_IN }));
		expect(response.status).toBe(200);
		expect((await response.json()).checkedInCount).toBe(0);
		expect(voidHostGuestCheckIn).toHaveBeenCalledWith({
			guestId: 'guest-1',
			checkInId: CHECK_IN,
			hostAccessToken: 'token-1',
		});
	});

	it('passes on a guest of another host as 403', async () => {
		jest.mocked(voidHostGuestCheckIn).mockRejectedValue(
			new ApiError(403, 'forbidden', 'Access to the requested guest is denied.'),
		);
		const response = await POST(context(authorizedLocals, { checkInId: CHECK_IN }));
		expect(response.status).toBe(403);
	});
});

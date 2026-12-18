import { POST as checkIn } from '@/pages/api/puerta/check-in';
import { GET as getGuest } from '@/pages/api/puerta/guest';
import { GET as getGuests } from '@/pages/api/puerta/guests';
import { GET as getStats } from '@/pages/api/puerta/stats';
import { POST as undo } from '@/pages/api/puerta/undo';
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import {
	checkInGuest,
	getDoorStats,
	listDoorGuests,
	lookupDoorGuest,
	lookupDoorGuestByLink,
	undoDoorCheckIn,
} from '@/lib/door/door.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createMockRequest } from '../helpers/api-mocks';

jest.mock('@/lib/door/door-session', () => ({
	requireDoorSession: jest.fn(),
	requireDoorRateLimit: jest.fn(),
}));
jest.mock('@/lib/door/door.service', () => ({
	...jest.requireActual<object>('@/lib/door/door.service'),
	checkInGuest: jest.fn(),
	getDoorStats: jest.fn(),
	listDoorGuests: jest.fn(),
	lookupDoorGuest: jest.fn(),
	lookupDoorGuestByLink: jest.fn(),
	undoDoorCheckIn: jest.fn(),
}));

const session = jest.mocked(requireDoorSession);
const rateLimit = jest.mocked(requireDoorRateLimit);
const INVITE = '11111111-1111-4111-8111-111111111111';
const DOOR = { eventId: 'e1', title: 'XV', slug: 'naomi', eventType: 'xv' };

type Route = typeof checkIn;
function call(route: Route, body?: unknown, query = '', headers?: Record<string, string>) {
	const url = `http://localhost/api/puerta${query}`;
	return route({
		request: createMockRequest(body, headers, url),
		url: new URL(url),
		cookies: {},
	} as unknown as Parameters<Route>[0]) as Promise<Response>;
}

const ROUTES: [string, () => Promise<Response>][] = [
	['check-in', () => call(checkIn, { inviteId: INVITE, people: 1 })],
	['guest', () => call(getGuest, undefined, `/guest?inviteId=${INVITE}`)],
	['guests', () => call(getGuests)],
	['stats', () => call(getStats)],
	['undo', () => call(undo, { checkInId: INVITE })],
];

function expectNoDataRead() {
	for (const read of [
		checkInGuest,
		getDoorStats,
		listDoorGuests,
		lookupDoorGuest,
		lookupDoorGuestByLink,
		undoDoorCheckIn,
	]) {
		expect(read).not.toHaveBeenCalled();
	}
}

beforeEach(() => {
	jest.resetAllMocks();
	session.mockResolvedValue(DOOR);
});

describe.each(ROUTES)('/api/puerta/%s access', (_name, run) => {
	it('answers 401 to an expired or rotated link and reads nothing', async () => {
		session.mockRejectedValue(new ApiError(401, 'unauthorized', 'Expiró.'));
		expect((await run()).status).toBe(401);
		expectNoDataRead();
	});
});

describe.each(ROUTES)('/api/puerta/%s rate limit', (_name, run) => {
	it('answers 429 and reads nothing', async () => {
		rateLimit.mockRejectedValue(new ApiError(429, 'rate_limited', 'Too many requests.'));
		expect((await run()).status).toBe(429);
		expectNoDataRead();
	});
});

describe('/api/puerta/check-in', () => {
	it('registers on the door event and keeps the answer private', async () => {
		jest.mocked(checkInGuest).mockResolvedValue({ status: 'ok' } as never);
		const response = await call(checkIn, { inviteId: ` ${INVITE} `, people: 2 });
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toContain('private');
		expect(checkInGuest).toHaveBeenCalledWith('e1', INVITE, 2);
		expect(rateLimit).toHaveBeenCalledWith(DOOR, 'check-in', expect.any(String));
	});

	it('answers 404 for a guest of another event', async () => {
		jest.mocked(checkInGuest).mockResolvedValue({ status: 'not_found' });
		expect((await call(checkIn, { inviteId: INVITE, people: 1 })).status).toBe(404);
	});

	it.each([
		['a malformed invite id', { inviteId: 'nope', people: 1 }],
		['a missing invite id', { people: 1 }],
		['people as text', { inviteId: INVITE, people: '2' }],
		['a body that is not JSON', '{'],
	])('answers 400 to %s', async (_label, body) => {
		expect((await call(checkIn, body)).status).toBe(400);
		expect(checkInGuest).not.toHaveBeenCalled();
	});

	it('answers 400 to a form post', async () => {
		const response = await call(checkIn, { inviteId: INVITE, people: 1 }, '', {
			'Content-Type': 'application/x-www-form-urlencoded',
		});
		expect(response.status).toBe(400);
		expect(checkInGuest).not.toHaveBeenCalled();
	});

	it('hides the cause of a server failure', async () => {
		jest.spyOn(console, 'error').mockImplementation(() => {});
		jest.mocked(checkInGuest).mockRejectedValue(new Error('secret detail'));
		const response = await call(checkIn, { inviteId: INVITE, people: 1 });
		expect(response.status).toBe(500);
		expect(await response.text()).not.toContain('secret detail');
	});
});

describe('/api/puerta/undo', () => {
	it('voids on the door event and keeps the answer private', async () => {
		jest.mocked(undoDoorCheckIn).mockResolvedValue({ status: 'ok' } as never);
		const response = await call(undo, { checkInId: ` ${INVITE} ` });
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toContain('private');
		expect(undoDoorCheckIn).toHaveBeenCalledWith('e1', INVITE);
	});

	it('answers 404 for an entry of another event', async () => {
		jest.mocked(undoDoorCheckIn).mockResolvedValue({ status: 'not_found' });
		expect((await call(undo, { checkInId: INVITE })).status).toBe(404);
	});

	it('answers 409 once the undo window is over', async () => {
		jest.mocked(undoDoorCheckIn).mockRejectedValue(new ApiError(409, 'conflict', 'Tarde.'));
		expect((await call(undo, { checkInId: INVITE })).status).toBe(409);
	});

	it('answers 400 without an entry id', async () => {
		expect((await call(undo, {})).status).toBe(400);
		expect(undoDoorCheckIn).not.toHaveBeenCalled();
	});
});

describe('/api/puerta reads', () => {
	it('returns the guest of the door event', async () => {
		jest.mocked(lookupDoorGuest).mockResolvedValue({ inviteId: INVITE } as never);
		const response = await call(getGuest, undefined, `/guest?inviteId=${INVITE}`);
		expect(await response.json()).toEqual({ guest: { inviteId: INVITE } });
		expect(lookupDoorGuest).toHaveBeenCalledWith('e1', INVITE);
	});

	it('answers 400 to a malformed id and 404 to an unknown one', async () => {
		expect((await call(getGuest, undefined, '/guest?inviteId=1')).status).toBe(400);
		expect((await call(getGuest, undefined, '/guest')).status).toBe(400);
		jest.mocked(lookupDoorGuest).mockResolvedValue(null);
		expect((await call(getGuest, undefined, `/guest?inviteId=${INVITE}`)).status).toBe(404);
	});

	it('finds the guest of a printed card by their invitation link', async () => {
		jest.mocked(lookupDoorGuestByLink).mockResolvedValue({ inviteId: INVITE } as never);
		const response = await call(getGuest, undefined, '/guest?slug=naomi&code=k7q2');
		expect(await response.json()).toEqual({ guest: { inviteId: INVITE } });
		expect(lookupDoorGuestByLink).toHaveBeenCalledWith(DOOR, { slug: 'naomi', code: 'k7q2' });
		await call(getGuest, undefined, '/guest?shortId=AB12CD34');
		expect(lookupDoorGuestByLink).toHaveBeenLastCalledWith(DOOR, { shortId: 'AB12CD34' });
		expect((await call(getGuest, undefined, '/guest?slug=naomi')).status).toBe(400);
	});

	it('lists the guests of the door event', async () => {
		jest.mocked(listDoorGuests).mockResolvedValue([]);
		const response = await call(getGuests);
		expect(await response.json()).toEqual({ guests: [] });
		expect(response.headers.get('Cache-Control')).toContain('private');
		expect(listDoorGuests).toHaveBeenCalledWith('e1');
	});

	it('returns counters with the event name and no ids', async () => {
		const stats = { expectedPeople: 3, checkedInPeople: 1, guests: 2 };
		jest.mocked(getDoorStats).mockResolvedValue(stats);
		expect(await (await call(getStats)).json()).toEqual({
			event: { title: 'XV', slug: 'naomi' },
			stats,
		});
	});
});

import type { AstroCookies } from 'astro';
import {
	readDoorSession,
	requireDoorRateLimit,
	requireDoorSession,
	setDoorCookie,
} from '@/lib/door/door-session';
import { resolveDoorEvent } from '@/lib/door/door.service';
import { checkRateLimit } from '@/lib/rsvp/security/rate-limit-provider';

jest.mock('@/lib/server/deploy-identity', () => ({ isLocalProcess: jest.fn(() => false) }));
jest.mock('@/lib/door/door.service', () => ({ resolveDoorEvent: jest.fn() }));
jest.mock('@/lib/rsvp/security/rate-limit-provider', () => ({ checkRateLimit: jest.fn() }));

const resolve = jest.mocked(resolveDoorEvent);
const limit = jest.mocked(checkRateLimit);
const DOOR = { eventId: 'e1', title: 'XV', slug: 'naomi', eventType: 'xv' };

function cookies(value?: string) {
	return {
		get: jest.fn(() => (value === undefined ? undefined : { value })),
		set: jest.fn(),
	} as unknown as AstroCookies;
}

beforeEach(() => {
	jest.resetAllMocks();
});

describe('door session', () => {
	it('keeps the token in an http-only cookie for two weeks', () => {
		const jar = cookies();
		setDoorCookie(jar, 'token');
		expect(jar.set).toHaveBeenCalledWith(
			'cm_door',
			'token',
			expect.objectContaining({
				httpOnly: true,
				secure: true,
				sameSite: 'lax',
				path: '/',
				maxAge: 1209600,
			}),
		);
	});

	it('does not look anything up without a cookie', async () => {
		expect(await readDoorSession(cookies())).toBeNull();
		expect(resolve).not.toHaveBeenCalled();
	});

	it('answers 401 for a rotated or disabled link', async () => {
		resolve.mockResolvedValue(null);
		await expect(requireDoorSession(cookies('old'))).rejects.toMatchObject({ status: 401 });
	});

	it('returns the event of a live link', async () => {
		resolve.mockResolvedValue(DOOR);
		expect(await requireDoorSession(cookies('live'))).toEqual(DOOR);
	});
});

describe('door rate limit', () => {
	it.each([
		['check-in', 60],
		['lookup', 120],
		['stats', 120],
	] as const)('limits %s per event and IP to %s a minute', async (action, maxHits) => {
		limit.mockResolvedValue(true);
		await requireDoorRateLimit(DOOR, action, '1.2.3.4');
		expect(limit).toHaveBeenCalledWith({
			namespace: 'dashboard',
			entityId: `door-${action}:e1`,
			ip: '1.2.3.4',
			maxHits,
			windowSec: 60,
		});
	});

	it('answers 429 once the budget is spent', async () => {
		limit.mockResolvedValue(false);
		await expect(requireDoorRateLimit(DOOR, 'check-in', 'ip')).rejects.toMatchObject({
			status: 429,
			code: 'rate_limited',
		});
	});
});

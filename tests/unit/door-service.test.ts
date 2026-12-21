import {
	checkInGuest,
	disableDoorAccess,
	enableDoorAccess,
	getDoorAccessStatus,
	getDoorStats,
	isDoorInviteId,
	listHostGuestCheckIns,
	lookupDoorGuest,
	lookupDoorGuestByLink,
	listDoorGuests,
	resolveDoorEvent,
	undoDoorCheckIn,
	voidHostGuestCheckIn,
} from '@/lib/door/door.service';
import * as repo from '@/lib/door/door.repository';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';
import { getGuestAccessOrThrow } from '@/lib/rsvp/services/shared/dashboard-guest-context';
import { ApiError } from '@/lib/rsvp/core/errors';
import { generateDoorToken, hashDoorToken } from '@/lib/door/door-token';

jest.mock('@/lib/door/door.repository');
jest.mock('@/lib/rsvp/repositories/event.repository', () => ({ findEventById: jest.fn() }));
jest.mock('@/lib/rsvp/services/shared/dashboard-guest-context', () => ({
	getGuestAccessOrThrow: jest.fn(),
}));

const repoMock = jest.mocked(repo);
const findEventByIdMock = jest.mocked(findEventById);
const guestAccessMock = jest.mocked(getGuestAccessOrThrow);
const INVITE = '11111111-1111-4111-8111-111111111111';
const CHECK_IN = '22222222-2222-4222-8222-222222222222';

beforeEach(() => {
	jest.resetAllMocks();
});

describe('door access management', () => {
	it('refuses hosts who cannot see the event', async () => {
		findEventByIdMock.mockResolvedValue(null);
		await expect(
			enableDoorAccess({ eventId: 'e1', hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			disableDoorAccess({ eventId: 'e1', hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 404 });
		expect(repoMock.setEventDoorAccessHash).not.toHaveBeenCalled();
	});

	it('stores only the hash of the returned token', async () => {
		findEventByIdMock.mockResolvedValue({ id: 'e1' } as never);
		const { token } = await enableDoorAccess({ eventId: 'e1', hostAccessToken: 't' });
		const [, hash, createdAt] = repoMock.setEventDoorAccessHash.mock.calls[0];
		expect(hash).toBe(await hashDoorToken(token));
		expect(hash).not.toBe(token);
		expect(createdAt).toEqual(expect.any(String));
	});

	it('disables by clearing the hash', async () => {
		findEventByIdMock.mockResolvedValue({ id: 'e1' } as never);
		await disableDoorAccess({ eventId: 'e1', hostAccessToken: 't' });
		expect(repoMock.setEventDoorAccessHash).toHaveBeenCalledWith('e1', null, null);
	});
});

describe('resolveDoorEvent', () => {
	it('does not query for malformed tokens', async () => {
		expect(await resolveDoorEvent('nope')).toBeNull();
		expect(repoMock.findEventByDoorHash).not.toHaveBeenCalled();
	});

	it('maps the event found by token hash', async () => {
		const token = generateDoorToken();
		repoMock.findEventByDoorHash.mockResolvedValue({
			id: 'e1',
			title: 'XV',
			slug: 'naomi',
			event_type: 'xv',
		});
		expect(await resolveDoorEvent(token)).toEqual({
			eventId: 'e1',
			title: 'XV',
			slug: 'naomi',
			eventType: 'xv',
		});
		expect(repoMock.findEventByDoorHash).toHaveBeenCalledWith(await hashDoorToken(token));
	});

	it('returns null for an unknown or rotated token', async () => {
		repoMock.findEventByDoorHash.mockResolvedValue(null);
		expect(await resolveDoorEvent(generateDoorToken())).toBeNull();
	});
});

describe('listDoorGuests', () => {
	it('maps every row of the event', async () => {
		repoMock.listDoorGuestRows.mockResolvedValue([
			{
				invite_id: INVITE,
				full_name: 'Ana',
				max_allowed_attendees: 2,
				checked_in_count: 1,
				attendance_status: 'confirmed',
				attendee_count: 2,
				first_checked_in_at: 'a',
				last_checked_in_at: 'b',
			},
		]);
		expect(await listDoorGuests('e1')).toEqual([
			{
				inviteId: INVITE,
				fullName: 'Ana',
				maxAllowedAttendees: 2,
				checkedInCount: 1,
				attendanceStatus: 'confirmed',
				attendeeCount: 2,
				firstCheckedInAt: 'a',
				lastCheckedInAt: 'b',
			},
		]);
		expect(repoMock.listDoorGuestRows).toHaveBeenCalledWith('e1');
	});
});

describe('getDoorStats', () => {
	it('expects confirmed attendees, whole passes still unanswered and nobody after a decline', async () => {
		repoMock.listDoorStatsRows.mockResolvedValue([
			{
				attendance_status: 'confirmed',
				attendee_count: 3,
				checked_in_count: 2,
				max_allowed_attendees: 4,
			},
			{
				attendance_status: 'pending',
				attendee_count: 0,
				checked_in_count: 1,
				max_allowed_attendees: 2,
			},
			{
				attendance_status: 'declined',
				attendee_count: 0,
				checked_in_count: 0,
				max_allowed_attendees: 4,
			},
		]);
		expect(await getDoorStats('e1')).toEqual({
			expectedPeople: 5,
			checkedInPeople: 3,
			guests: 3,
		});
	});

	it('never expects fewer people than already came in', async () => {
		repoMock.listDoorStatsRows.mockResolvedValue([
			{
				attendance_status: 'confirmed',
				attendee_count: 1,
				checked_in_count: 3,
				max_allowed_attendees: 3,
			},
			{
				attendance_status: 'declined',
				attendee_count: 0,
				checked_in_count: 2,
				max_allowed_attendees: 2,
			},
		]);
		const stats = await getDoorStats('e1');
		expect(stats.checkedInPeople).toBe(5);
		expect(stats.expectedPeople).toBe(5);
	});
});

describe('checkInGuest', () => {
	it('validates input before calling the database', async () => {
		await expect(checkInGuest('e1', 'bad', 1)).rejects.toMatchObject({ status: 400 });
		await expect(checkInGuest('e1', INVITE, 0)).rejects.toMatchObject({ status: 400 });
		await expect(checkInGuest('e1', INVITE, 1.5)).rejects.toMatchObject({ status: 400 });
		await expect(checkInGuest('e1', INVITE, 21)).rejects.toMatchObject({ status: 400 });
		expect(repoMock.doorCheckInRpc).not.toHaveBeenCalled();
	});

	it('returns not_found without guest data', async () => {
		repoMock.doorCheckInRpc.mockResolvedValue({ status: 'not_found' });
		expect(await checkInGuest('e1', INVITE, 1)).toEqual({ status: 'not_found' });
	});

	it.each(['ok', 'full', 'over_capacity'] as const)('maps the %s RPC result', async (status) => {
		repoMock.doorCheckInRpc.mockResolvedValue({
			status,
			checkInId: status === 'ok' ? CHECK_IN : null,
			fullName: 'Ana',
			maxAllowedAttendees: 4,
			checkedInCount: 2,
			attendanceStatus: 'confirmed',
			attendeeCount: 3,
			firstCheckedInAt: 'a',
			lastCheckedInAt: 'b',
		});
		expect(await checkInGuest('e1', INVITE, 2)).toEqual({
			status,
			checkInId: status === 'ok' ? CHECK_IN : null,
			inviteId: INVITE,
			fullName: 'Ana',
			maxAllowedAttendees: 4,
			checkedInCount: 2,
			attendanceStatus: 'confirmed',
			attendeeCount: 3,
			firstCheckedInAt: 'a',
			lastCheckedInAt: 'b',
		});
		expect(repoMock.doorCheckInRpc).toHaveBeenCalledWith('e1', INVITE, 2);
	});
});

describe('door access status', () => {
	it('is read only for an event the host can see', async () => {
		findEventByIdMock.mockResolvedValue(null);
		await expect(
			getDoorAccessStatus({ eventId: 'e1', hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 404 });
		expect(repoMock.getEventDoorAccess).not.toHaveBeenCalled();

		findEventByIdMock.mockResolvedValue({ id: 'e1' } as never);
		repoMock.getEventDoorAccess.mockResolvedValue({ enabled: true, createdAt: 'c' });
		expect(await getDoorAccessStatus({ eventId: 'e1', hostAccessToken: 't' })).toEqual({
			enabled: true,
			createdAt: 'c',
		});
	});
});

describe('lookupDoorGuest', () => {
	it('does not query for a malformed invite id', async () => {
		expect(isDoorInviteId(42)).toBe(false);
		expect(await lookupDoorGuest('e1', "x' or 1=1")).toBeNull();
		expect(repoMock.findDoorGuest).not.toHaveBeenCalled();
	});

	it('returns null for a guest outside the event', async () => {
		repoMock.findDoorGuest.mockResolvedValue(null);
		expect(await lookupDoorGuest('e1', INVITE)).toBeNull();
		expect(repoMock.findDoorGuest).toHaveBeenCalledWith('e1', INVITE);
	});
});

describe('lookupDoorGuestByLink', () => {
	const door = { eventId: 'e1', slug: 'america' };

	it('looks a guest code up inside the door event', async () => {
		repoMock.findDoorGuest.mockResolvedValue({ invite_id: INVITE, full_name: 'Ana' } as never);
		expect(await lookupDoorGuestByLink(door, { slug: 'america', code: 'k7q2' })).toMatchObject({
			inviteId: INVITE,
			fullName: 'Ana',
		});
		expect(repoMock.findDoorGuest).toHaveBeenCalledWith('e1', 'k7q2', 'guest_code');
	});

	it('looks a short id up inside the door event', async () => {
		repoMock.findDoorGuest.mockResolvedValue(null);
		expect(await lookupDoorGuestByLink(door, { shortId: 'AB12CD34' })).toBeNull();
		expect(repoMock.findDoorGuest).toHaveBeenCalledWith('e1', 'AB12CD34', 'short_id');
	});

	it.each([
		['the same code on a card of another event', { slug: 'otra-fiesta', code: 'k7q2' }],
		['a malformed code', { slug: 'america', code: 'K7Q2' }],
		['a malformed short id', { shortId: 'a&b' }],
	])('does not query for %s', async (_label, link) => {
		expect(await lookupDoorGuestByLink(door, link)).toBeNull();
		expect(repoMock.findDoorGuest).not.toHaveBeenCalled();
	});
});

describe('checkInGuest limits', () => {
	it.each([1, 20])('accepts %s people', async (people) => {
		repoMock.doorCheckInRpc.mockResolvedValue({ status: 'not_found' });
		await checkInGuest('e1', INVITE, people);
		expect(repoMock.doorCheckInRpc).toHaveBeenCalledWith('e1', INVITE, people);
	});

	it.each([-1, NaN, Infinity])('refuses %s people', async (people) => {
		await expect(checkInGuest('e1', INVITE, people)).rejects.toMatchObject({ status: 400 });
		expect(repoMock.doorCheckInRpc).not.toHaveBeenCalled();
	});
});

const VOIDED = {
	status: 'ok' as const,
	checkInId: CHECK_IN,
	inviteId: INVITE,
	fullName: 'Fam. Prueba',
	maxAllowedAttendees: 2,
	checkedInCount: 0,
	attendanceStatus: 'confirmed' as const,
	attendeeCount: 2,
	firstCheckedInAt: null,
	lastCheckedInAt: null,
};

function checkInRow(createdAt: string, guestId = 'g1') {
	return {
		id: CHECK_IN,
		guest_invitation_id: guestId,
		people: 2,
		created_at: createdAt,
		voided_at: null,
	};
}

describe('undoDoorCheckIn (the door, last 2 minutes)', () => {
	const NOW = new Date('2026-12-18T20:00:00Z');

	it('voids an entry recorded a moment ago', async () => {
		repoMock.findCheckInRow.mockResolvedValue(checkInRow('2026-12-18T19:59:00Z'));
		repoMock.doorVoidCheckInRpc.mockResolvedValue(VOIDED);
		expect(await undoDoorCheckIn('e1', CHECK_IN, NOW)).toEqual(VOIDED);
		expect(repoMock.findCheckInRow).toHaveBeenCalledWith('e1', CHECK_IN);
		expect(repoMock.doorVoidCheckInRpc).toHaveBeenCalledWith('e1', CHECK_IN);
	});

	it('refuses an entry older than the window, leaving it to the host', async () => {
		repoMock.findCheckInRow.mockResolvedValue(checkInRow('2026-12-18T19:55:00Z'));
		await expect(undoDoorCheckIn('e1', CHECK_IN, NOW)).rejects.toMatchObject({ status: 409 });
		expect(repoMock.doorVoidCheckInRpc).not.toHaveBeenCalled();
	});

	it('does not find an entry of another event', async () => {
		repoMock.findCheckInRow.mockResolvedValue(null);
		expect(await undoDoorCheckIn('e2', CHECK_IN, NOW)).toEqual({ status: 'not_found' });
		expect(repoMock.doorVoidCheckInRpc).not.toHaveBeenCalled();
	});

	it('rejects a malformed id before reading', async () => {
		await expect(undoDoorCheckIn('e1', 'nope', NOW)).rejects.toMatchObject({ status: 400 });
		expect(repoMock.findCheckInRow).not.toHaveBeenCalled();
	});
});

describe('host check-ins', () => {
	const GUEST = { id: 'g1', eventId: 'e1', checkedInCount: 2, maxAllowedAttendees: 2 };

	it('lists the entries of a guest the host can see', async () => {
		guestAccessMock.mockResolvedValue(GUEST as never);
		repoMock.listGuestCheckInRows.mockResolvedValue([checkInRow('2026-12-05T22:21:00Z')]);
		expect(await listHostGuestCheckIns({ guestId: 'g1', hostAccessToken: 't' })).toEqual({
			entries: [
				{
					checkInId: CHECK_IN,
					people: 2,
					createdAt: '2026-12-05T22:21:00Z',
					voidedAt: null,
				},
			],
			checkedInCount: 2,
			maxAllowedAttendees: 2,
		});
		expect(repoMock.listGuestCheckInRows).toHaveBeenCalledWith('e1', 'g1');
	});

	it('voids an entry of that guest at any time', async () => {
		guestAccessMock.mockResolvedValue(GUEST as never);
		repoMock.findCheckInRow.mockResolvedValue(checkInRow('2026-12-05T22:21:00Z'));
		repoMock.doorVoidCheckInRpc.mockResolvedValue(VOIDED);
		expect(
			await voidHostGuestCheckIn({
				guestId: 'g1',
				checkInId: CHECK_IN,
				hostAccessToken: 't',
			}),
		).toEqual(VOIDED);
		expect(repoMock.doorVoidCheckInRpc).toHaveBeenCalledWith('e1', CHECK_IN);
	});

	it('refuses an entry that belongs to another guest', async () => {
		guestAccessMock.mockResolvedValue(GUEST as never);
		repoMock.findCheckInRow.mockResolvedValue(checkInRow('2026-12-05T22:21:00Z', 'g2'));
		await expect(
			voidHostGuestCheckIn({ guestId: 'g1', checkInId: CHECK_IN, hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 404 });
		expect(repoMock.doorVoidCheckInRpc).not.toHaveBeenCalled();
	});

	it('stops before any read when the guest is not the host’s', async () => {
		guestAccessMock.mockRejectedValue(new ApiError(403, 'forbidden', 'denied'));
		await expect(
			voidHostGuestCheckIn({ guestId: 'g9', checkInId: CHECK_IN, hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 403 });
		await expect(
			listHostGuestCheckIns({ guestId: 'g9', hostAccessToken: 't' }),
		).rejects.toMatchObject({ status: 403 });
		expect(repoMock.findCheckInRow).not.toHaveBeenCalled();
		expect(repoMock.listGuestCheckInRows).not.toHaveBeenCalled();
	});
});

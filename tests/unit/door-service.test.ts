import {
	checkInGuest,
	disableDoorAccess,
	enableDoorAccess,
	getDoorStats,
	listDoorGuests,
	resolveDoorEvent,
} from '@/lib/door/door.service';
import * as repo from '@/lib/door/door.repository';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';
import { generateDoorToken, hashDoorToken } from '@/lib/door/door-token';

jest.mock('@/lib/door/door.repository');
jest.mock('@/lib/rsvp/repositories/event.repository', () => ({ findEventById: jest.fn() }));

const repoMock = jest.mocked(repo);
const findEventByIdMock = jest.mocked(findEventById);
const INVITE = '11111111-1111-4111-8111-111111111111';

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

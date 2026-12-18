import { isGuestCodeFormat, isShortIdFormat } from '@/lib/invitation/guest-code';
import { ApiError } from '@/lib/rsvp/core/errors';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';
import { getGuestAccessOrThrow } from '@/lib/rsvp/services/shared/dashboard-guest-context';
import {
	doorCheckInRpc,
	doorVoidCheckInRpc,
	findCheckInRow,
	findDoorGuest,
	findEventByDoorHash,
	getEventDoorAccess,
	listDoorGuestRows,
	listDoorStatsRows,
	listGuestCheckInRows,
	setEventDoorAccessHash,
	type DoorGuestRow,
	type DoorStatsRow,
} from '@/lib/door/door.repository';
import { generateDoorToken, hashDoorToken, isWellFormedDoorToken } from '@/lib/door/door-token';
import type {
	DoorAccessStatus,
	DoorCheckInEntry,
	DoorCheckInResult,
	DoorEvent,
	DoorGuest,
	DoorStats,
	DoorVoidResult,
	DoorVoidRpcResult,
} from '@/lib/door/door.types';

const DOOR_MAX_PEOPLE = 20;

/** The door may take back its own entry for 2 minutes; 30 s of slack covers a slow network. */
const DOOR_UNDO_WINDOW_MS = 2 * 60 * 1000;
const DOOR_UNDO_SLACK_MS = 30 * 1000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: unknown): value is string {
	return typeof value === 'string' && UUID_PATTERN.test(value);
}

export function isDoorInviteId(value: unknown): value is string {
	return isUuid(value);
}

function toDoorGuest(row: DoorGuestRow): DoorGuest {
	return {
		inviteId: row.invite_id,
		fullName: row.full_name,
		maxAllowedAttendees: row.max_allowed_attendees,
		checkedInCount: row.checked_in_count,
		attendanceStatus: row.attendance_status,
		attendeeCount: row.attendee_count,
		firstCheckedInAt: row.first_checked_in_at,
		lastCheckedInAt: row.last_checked_in_at,
	};
}

/** The host token runs under RLS, so only an event the host can see passes. */
async function requireHostEvent(eventId: string, hostAccessToken: string): Promise<void> {
	const event = await findEventById(eventId, hostAccessToken);
	if (!event) throw new ApiError(404, 'not_found', 'Evento no encontrado.');
}

export async function enableDoorAccess(input: {
	eventId: string;
	hostAccessToken: string;
}): Promise<{ token: string; createdAt: string }> {
	await requireHostEvent(input.eventId, input.hostAccessToken);
	const token = generateDoorToken();
	const createdAt = new Date().toISOString();
	await setEventDoorAccessHash(input.eventId, await hashDoorToken(token), createdAt);
	return { token, createdAt };
}

export async function disableDoorAccess(input: {
	eventId: string;
	hostAccessToken: string;
}): Promise<void> {
	await requireHostEvent(input.eventId, input.hostAccessToken);
	await setEventDoorAccessHash(input.eventId, null, null);
}

export async function getDoorAccessStatus(input: {
	eventId: string;
	hostAccessToken: string;
}): Promise<DoorAccessStatus> {
	await requireHostEvent(input.eventId, input.hostAccessToken);
	return await getEventDoorAccess(input.eventId);
}

export async function resolveDoorEvent(token: string): Promise<DoorEvent | null> {
	if (!isWellFormedDoorToken(token)) return null;
	const row = await findEventByDoorHash(await hashDoorToken(token));
	if (!row) return null;
	return { eventId: row.id, title: row.title, slug: row.slug, eventType: row.event_type };
}

export async function lookupDoorGuest(
	eventId: string,
	inviteId: string,
): Promise<DoorGuest | null> {
	if (!isDoorInviteId(inviteId)) return null;
	const row = await findDoorGuest(eventId, inviteId);
	return row ? toDoorGuest(row) : null;
}

/**
 * Guest named by their own invitation link, the code printed on paper cards. A guest code only
 * counts with the slug of this event: another event may hold the same four characters.
 */
export async function lookupDoorGuestByLink(
	door: Pick<DoorEvent, 'eventId' | 'slug'>,
	link: { slug: string; code: string } | { shortId: string },
): Promise<DoorGuest | null> {
	if ('shortId' in link) {
		if (!isShortIdFormat(link.shortId)) return null;
		const row = await findDoorGuest(door.eventId, link.shortId, 'short_id');
		return row ? toDoorGuest(row) : null;
	}
	if (link.slug !== door.slug || !isGuestCodeFormat(link.code)) return null;
	const row = await findDoorGuest(door.eventId, link.code, 'guest_code');
	return row ? toDoorGuest(row) : null;
}

/** The whole guest list by name: the door browses and filters it on the device. */
export async function listDoorGuests(eventId: string): Promise<DoorGuest[]> {
	const rows = await listDoorGuestRows(eventId);
	return rows.map(toDoorGuest);
}

/**
 * People a pass is expected to bring: who confirmed, the whole pass while the guest has not
 * answered, nobody after a decline. Never below who already came in, so the door counter cannot
 * read «5 de 4».
 */
function expectedForRow(row: DoorStatsRow): number {
	if (row.attendance_status === 'confirmed') return row.attendee_count;
	if (row.attendance_status === 'declined') return 0;
	return row.max_allowed_attendees;
}

export async function getDoorStats(eventId: string): Promise<DoorStats> {
	const rows = await listDoorStatsRows(eventId);
	let expectedPeople = 0;
	let checkedInPeople = 0;
	for (const row of rows) {
		expectedPeople += Math.max(expectedForRow(row), row.checked_in_count);
		checkedInPeople += row.checked_in_count;
	}
	return { expectedPeople, checkedInPeople, guests: rows.length };
}

export async function checkInGuest(
	eventId: string,
	inviteId: string,
	people: number,
): Promise<DoorCheckInResult> {
	if (!isDoorInviteId(inviteId)) {
		throw new ApiError(400, 'bad_request', 'inviteId is invalid.');
	}
	if (!Number.isInteger(people) || people < 1 || people > DOOR_MAX_PEOPLE) {
		throw new ApiError(400, 'bad_request', 'people must be an integer between 1 and 20.');
	}
	const result = await doorCheckInRpc(eventId, inviteId, people);
	if (result.status === 'not_found') return { status: 'not_found' };
	return {
		status: result.status,
		checkInId: result.checkInId ?? null,
		inviteId,
		fullName: result.fullName ?? '',
		maxAllowedAttendees: result.maxAllowedAttendees ?? 0,
		checkedInCount: result.checkedInCount ?? 0,
		attendanceStatus: result.attendanceStatus ?? 'pending',
		attendeeCount: result.attendeeCount ?? 0,
		firstCheckedInAt: result.firstCheckedInAt ?? null,
		lastCheckedInAt: result.lastCheckedInAt ?? null,
	};
}

function toVoidResult(result: DoorVoidRpcResult, checkInId: string): DoorVoidResult {
	if (result.status === 'not_found') return { status: 'not_found' };
	return {
		status: result.status,
		checkInId,
		inviteId: result.inviteId ?? '',
		fullName: result.fullName ?? '',
		maxAllowedAttendees: result.maxAllowedAttendees ?? 0,
		checkedInCount: result.checkedInCount ?? 0,
		attendanceStatus: result.attendanceStatus ?? 'pending',
		attendeeCount: result.attendeeCount ?? 0,
		firstCheckedInAt: result.firstCheckedInAt ?? null,
		lastCheckedInAt: result.lastCheckedInAt ?? null,
	};
}

/**
 * The door takes back an entry it just recorded. Only entries younger than the undo window
 * qualify, so a door link cannot rewrite the night's log; older ones are the host's to void.
 */
export async function undoDoorCheckIn(
	eventId: string,
	checkInId: string,
	now: Date = new Date(),
): Promise<DoorVoidResult> {
	if (!isUuid(checkInId)) {
		throw new ApiError(400, 'bad_request', 'checkInId is invalid.');
	}
	const row = await findCheckInRow(eventId, checkInId);
	if (!row) return { status: 'not_found' };
	const ageMs = now.getTime() - Date.parse(row.created_at);
	if (!(ageMs <= DOOR_UNDO_WINDOW_MS + DOOR_UNDO_SLACK_MS)) {
		throw new ApiError(
			409,
			'conflict',
			'Ya pasó el tiempo para deshacer. La anfitriona puede quitarla desde su panel.',
		);
	}
	return toVoidResult(await doorVoidCheckInRpc(eventId, checkInId), checkInId);
}

/** Every entry of a host's guest, newest first; the guest must be visible to the host. */
export async function listHostGuestCheckIns(input: {
	guestId: string;
	hostAccessToken: string;
}): Promise<{ entries: DoorCheckInEntry[]; checkedInCount: number; maxAllowedAttendees: number }> {
	const guest = await getGuestAccessOrThrow(input.guestId, input.hostAccessToken);
	const rows = await listGuestCheckInRows(guest.eventId, guest.id);
	return {
		entries: rows.map((row) => ({
			checkInId: row.id,
			people: row.people,
			createdAt: row.created_at,
			voidedAt: row.voided_at,
		})),
		checkedInCount: guest.checkedInCount ?? 0,
		maxAllowedAttendees: guest.maxAllowedAttendees,
	};
}

/** The host takes back one entry of their guest, at any time. */
export async function voidHostGuestCheckIn(input: {
	guestId: string;
	checkInId: string;
	hostAccessToken: string;
}): Promise<DoorVoidResult> {
	if (!isUuid(input.checkInId)) {
		throw new ApiError(400, 'bad_request', 'checkInId is invalid.');
	}
	const guest = await getGuestAccessOrThrow(input.guestId, input.hostAccessToken);
	const row = await findCheckInRow(guest.eventId, input.checkInId);
	if (!row || row.guest_invitation_id !== guest.id) {
		throw new ApiError(404, 'not_found', 'Entrada no encontrada.');
	}
	const result = toVoidResult(
		await doorVoidCheckInRpc(guest.eventId, input.checkInId),
		input.checkInId,
	);
	if (result.status === 'not_found') {
		throw new ApiError(404, 'not_found', 'Entrada no encontrada.');
	}
	return result;
}

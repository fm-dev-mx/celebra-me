import { ApiError } from '@/lib/rsvp/core/errors';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';
import {
	doorCheckInRpc,
	findDoorGuest,
	findEventByDoorHash,
	getEventDoorAccess,
	listDoorStatsRows,
	searchDoorGuestRows,
	setEventDoorAccessHash,
	type DoorGuestRow,
	type DoorStatsRow,
} from '@/lib/door/door.repository';
import { generateDoorToken, hashDoorToken, isWellFormedDoorToken } from '@/lib/door/door-token';
import type {
	DoorAccessStatus,
	DoorCheckInResult,
	DoorEvent,
	DoorGuest,
	DoorStats,
} from '@/lib/door/door.types';

const DOOR_SEARCH_LIMIT = 20;
const DOOR_MAX_PEOPLE = 20;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isDoorInviteId(value: unknown): value is string {
	return typeof value === 'string' && UUID_PATTERN.test(value);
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

/** Strips PostgREST wildcard/separator characters so the term is always a plain substring. */
function toSearchPattern(raw: string): string {
	return raw
		.replace(/[*%,()\\:"']/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 80);
}

export async function searchDoorGuests(eventId: string, query: string): Promise<DoorGuest[]> {
	const pattern = toSearchPattern(query);
	if (pattern.length < 2) return [];
	const rows = await searchDoorGuestRows(eventId, pattern, DOOR_SEARCH_LIMIT);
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

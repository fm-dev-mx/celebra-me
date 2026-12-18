import { supabaseRestRequest } from '@/lib/server/supabase';
import type { DoorCheckInRpcResult, DoorVoidRpcResult } from '@/lib/door/door.types';

const PAGE_SIZE = 1000;

export interface DoorEventRow {
	id: string;
	title: string;
	slug: string;
	event_type: string;
}

export interface DoorGuestRow {
	invite_id: string;
	full_name: string;
	max_allowed_attendees: number;
	checked_in_count: number;
	attendance_status: 'pending' | 'confirmed' | 'declined';
	attendee_count: number;
	first_checked_in_at: string | null;
	last_checked_in_at: string | null;
}

export interface DoorStatsRow {
	attendance_status: string;
	attendee_count: number;
	checked_in_count: number;
	max_allowed_attendees: number;
}

const GUEST_COLUMNS =
	'invite_id,full_name,max_allowed_attendees,checked_in_count,attendance_status,attendee_count,first_checked_in_at,last_checked_in_at';

export async function setEventDoorAccessHash(
	eventId: string,
	hash: string | null,
	createdAt: string | null,
): Promise<void> {
	await supabaseRestRequest<unknown>({
		pathWithQuery: `events?id=eq.${encodeURIComponent(eventId)}&deleted_at=is.null`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=minimal',
		body: { door_access_token_hash: hash, door_access_created_at: createdAt },
	});
}

export async function getEventDoorAccess(
	eventId: string,
): Promise<{ enabled: boolean; createdAt: string | null }> {
	const rows = await supabaseRestRequest<
		{ door_access_token_hash: string | null; door_access_created_at: string | null }[]
	>({
		pathWithQuery: `events?select=door_access_token_hash,door_access_created_at&id=eq.${encodeURIComponent(eventId)}&deleted_at=is.null&limit=1`,
		useServiceRole: true,
	});
	const row = rows[0];
	return {
		enabled: Boolean(row?.door_access_token_hash),
		createdAt: row?.door_access_token_hash ? (row.door_access_created_at ?? null) : null,
	};
}

export async function findEventByDoorHash(hash: string): Promise<DoorEventRow | null> {
	const rows = await supabaseRestRequest<DoorEventRow[]>({
		pathWithQuery: `events?select=id,title,slug,event_type&door_access_token_hash=eq.${encodeURIComponent(hash)}&deleted_at=is.null&limit=1`,
		useServiceRole: true,
	});
	return rows[0] ?? null;
}

/** Columns that name one guest inside an event: the pass id and the two guest link codes. */
export type DoorGuestKey = 'invite_id' | 'guest_code' | 'short_id';

export async function findDoorGuest(
	eventId: string,
	value: string,
	key: DoorGuestKey = 'invite_id',
): Promise<DoorGuestRow | null> {
	const rows = await supabaseRestRequest<DoorGuestRow[]>({
		pathWithQuery: `guest_invitations?select=${GUEST_COLUMNS}&event_id=eq.${encodeURIComponent(eventId)}&${key}=eq.${encodeURIComponent(value)}&deleted_at=is.null&limit=1`,
		useServiceRole: true,
	});
	return rows[0] ?? null;
}

/** Every active guest of the event by name, paged to stay under the PostgREST row cap. */
export async function listDoorGuestRows(eventId: string): Promise<DoorGuestRow[]> {
	const all: DoorGuestRow[] = [];
	for (let offset = 0; ; offset += PAGE_SIZE) {
		const page = await supabaseRestRequest<DoorGuestRow[]>({
			pathWithQuery: `guest_invitations?select=${GUEST_COLUMNS}&event_id=eq.${encodeURIComponent(eventId)}&deleted_at=is.null&order=full_name.asc,invite_id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
			useServiceRole: true,
		});
		all.push(...page);
		if (page.length < PAGE_SIZE) return all;
	}
}

/** All active guests of the event, paged to stay under the PostgREST row cap. */
export async function listDoorStatsRows(eventId: string): Promise<DoorStatsRow[]> {
	const all: DoorStatsRow[] = [];
	for (let offset = 0; ; offset += PAGE_SIZE) {
		const page = await supabaseRestRequest<DoorStatsRow[]>({
			pathWithQuery: `guest_invitations?select=attendance_status,attendee_count,checked_in_count,max_allowed_attendees&event_id=eq.${encodeURIComponent(eventId)}&deleted_at=is.null&order=id.asc&limit=${PAGE_SIZE}&offset=${offset}`,
			useServiceRole: true,
		});
		all.push(...page);
		if (page.length < PAGE_SIZE) return all;
	}
}

export async function doorCheckInRpc(
	eventId: string,
	inviteId: string,
	people: number,
): Promise<DoorCheckInRpcResult> {
	return await supabaseRestRequest<DoorCheckInRpcResult>({
		pathWithQuery: 'rpc/door_check_in',
		method: 'POST',
		useServiceRole: true,
		body: { p_event_id: eventId, p_invite_id: inviteId, p_people: people },
	});
}

export async function doorVoidCheckInRpc(
	eventId: string,
	checkInId: string,
): Promise<DoorVoidRpcResult> {
	return await supabaseRestRequest<DoorVoidRpcResult>({
		pathWithQuery: 'rpc/door_void_check_in',
		method: 'POST',
		useServiceRole: true,
		body: { p_event_id: eventId, p_check_in_id: checkInId },
	});
}

export interface DoorCheckInRow {
	id: string;
	guest_invitation_id: string;
	people: number;
	created_at: string;
	voided_at: string | null;
}

const CHECK_IN_COLUMNS = 'id,guest_invitation_id,people,created_at,voided_at';

/** Entries of one pass, newest first. A pass holds at most 20 people, so it never pages. */
export async function listGuestCheckInRows(
	eventId: string,
	guestInvitationId: string,
): Promise<DoorCheckInRow[]> {
	return await supabaseRestRequest<DoorCheckInRow[]>({
		pathWithQuery: `guest_check_ins?select=${CHECK_IN_COLUMNS}&event_id=eq.${encodeURIComponent(eventId)}&guest_invitation_id=eq.${encodeURIComponent(guestInvitationId)}&order=created_at.desc,id.desc&limit=200`,
		useServiceRole: true,
	});
}

export async function findCheckInRow(
	eventId: string,
	checkInId: string,
): Promise<DoorCheckInRow | null> {
	const rows = await supabaseRestRequest<DoorCheckInRow[]>({
		pathWithQuery: `guest_check_ins?select=${CHECK_IN_COLUMNS}&event_id=eq.${encodeURIComponent(eventId)}&id=eq.${encodeURIComponent(checkInId)}&limit=1`,
		useServiceRole: true,
	});
	return rows[0] ?? null;
}

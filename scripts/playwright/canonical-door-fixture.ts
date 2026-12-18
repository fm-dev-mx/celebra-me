/**
 * Synthetic door event for browser tests: one generic event with an enabled door link and a few
 * passes, held in memory by the loopback fixture transport. It stands in for any event with a door,
 * never for a real invitation, and it holds no credentials (the token is a throwaway value).
 */
import { createHash, randomUUID } from 'node:crypto';

/** 43 base64url characters, the shape `isWellFormedDoorToken` accepts. */
export const CANONICAL_DOOR_TOKEN = 'canonical-door-fixture-not-a-credential-000';
export const CANONICAL_DOOR_EVENT_ID = 'dddddddd-0000-4000-8000-000000000001';
/** Slug of the event; a guest link with a short code only counts with it. */
export const CANONICAL_DOOR_SLUG = 'puerta-fixture';
export const CANONICAL_DOOR_RESET_PATH = '/__fixture/door/reset';

const DOOR_TOKEN_HASH = createHash('sha256').update(CANONICAL_DOOR_TOKEN).digest('hex');

export const CANONICAL_DOOR_PASSES = {
	/** Three places, nobody inside yet. */
	open: {
		inviteId: 'dddddddd-1111-4111-8111-000000000001',
		fullName: 'Familia Prueba Puerta',
		guestCode: 'k7q2',
		shortId: 'Ab12Cd34',
		max: 3,
	},
	/** Two places, both already used. */
	used: {
		inviteId: 'dddddddd-1111-4111-8111-000000000002',
		fullName: 'Familia Pase Usado',
		guestCode: 'm3xa',
		shortId: 'Ef56Gh78',
		max: 2,
	},
	/** A well-formed pass id that belongs to no guest of this event (another event's pass). */
	foreign: {
		inviteId: 'eeeeeeee-2222-4222-8222-000000000009',
		fullName: 'Pase de otro evento',
		max: 1,
	},
} as const;

interface Guest {
	invite_id: string;
	guest_code: string;
	short_id: string;
	full_name: string;
	max_allowed_attendees: number;
	checked_in_count: number;
	attendance_status: 'pending';
	attendee_count: number;
	first_checked_in_at: string | null;
	last_checked_in_at: string | null;
}

interface CheckIn {
	id: string;
	guest_invitation_id: string;
	people: number;
	created_at: string;
	voided_at: string | null;
}

let guests: Guest[] = [];
let checkIns: CheckIn[] = [];

function seedGuest(
	pass: { inviteId: string; fullName: string; guestCode: string; shortId: string; max: number },
	inside: number,
) {
	const now = inside > 0 ? new Date().toISOString() : null;
	return {
		invite_id: pass.inviteId,
		guest_code: pass.guestCode,
		short_id: pass.shortId,
		full_name: pass.fullName,
		max_allowed_attendees: pass.max,
		checked_in_count: inside,
		attendance_status: 'pending' as const,
		attendee_count: 0,
		first_checked_in_at: now,
		last_checked_in_at: now,
	};
}

export function resetCanonicalDoor(): void {
	guests = [
		seedGuest(CANONICAL_DOOR_PASSES.open, 0),
		seedGuest(CANONICAL_DOOR_PASSES.used, CANONICAL_DOOR_PASSES.used.max),
	];
	checkIns = [];
}
resetCanonicalDoor();

const eq = (url: URL, name: string) => url.searchParams.get(name)?.replace(/^eq\./, '');

function guestView(guest: Guest) {
	return {
		inviteId: guest.invite_id,
		fullName: guest.full_name,
		maxAllowedAttendees: guest.max_allowed_attendees,
		checkedInCount: guest.checked_in_count,
		attendanceStatus: guest.attendance_status,
		attendeeCount: guest.attendee_count,
		firstCheckedInAt: guest.first_checked_in_at,
		lastCheckedInAt: guest.last_checked_in_at,
	};
}

/** GET answers for the tables the door reads, or `undefined` when the request is not the door's. */
export function resolveDoorRead(url: URL): unknown {
	switch (url.pathname) {
		case '/rest/v1/events':
			if (eq(url, 'door_access_token_hash') === DOOR_TOKEN_HASH) {
				return [
					{
						id: CANONICAL_DOOR_EVENT_ID,
						title: 'Fiesta de prueba de la puerta',
						slug: CANONICAL_DOOR_SLUG,
						event_type: 'xv',
					},
				];
			}
			return undefined;
		case '/rest/v1/guest_invitations': {
			if (eq(url, 'event_id') !== CANONICAL_DOOR_EVENT_ID) return undefined;
			const guestCode = eq(url, 'guest_code');
			if (guestCode) return guests.filter((guest) => guest.guest_code === guestCode);
			const shortId = eq(url, 'short_id');
			if (shortId) return guests.filter((guest) => guest.short_id === shortId);
			const inviteId = eq(url, 'invite_id');
			return inviteId ? guests.filter((guest) => guest.invite_id === inviteId) : guests;
		}
		case '/rest/v1/guest_check_ins':
			return checkIns.filter((row) => row.id === eq(url, 'id'));
		default:
			return undefined;
	}
}

/** POST answers for the two door functions, or `undefined` when the request is not the door's. */
export function resolveDoorRpc(pathname: string, body: Record<string, unknown>): unknown {
	if (body.p_event_id !== CANONICAL_DOOR_EVENT_ID) return undefined;
	if (pathname === '/rest/v1/rpc/door_check_in') {
		const guest = guests.find((item) => item.invite_id === body.p_invite_id);
		if (!guest) return { status: 'not_found' };
		const people = Number(body.p_people);
		const free = guest.max_allowed_attendees - guest.checked_in_count;
		const view = { ...guestView(guest), checkInId: null as string | null };
		if (free <= 0) return { status: 'full', ...view };
		if (people > free) return { status: 'over_capacity', ...view };
		const at = new Date().toISOString();
		const row = {
			id: randomUUID(),
			guest_invitation_id: guest.invite_id,
			people,
			created_at: at,
			voided_at: null,
		};
		checkIns.push(row);
		guest.checked_in_count += people;
		guest.first_checked_in_at ??= at;
		guest.last_checked_in_at = at;
		return { status: 'ok', ...guestView(guest), checkInId: row.id };
	}
	if (pathname === '/rest/v1/rpc/door_void_check_in') {
		const row = checkIns.find((item) => item.id === body.p_check_in_id);
		const guest = guests.find((item) => item.invite_id === row?.guest_invitation_id);
		if (!row || !guest) return { status: 'not_found' };
		if (row.voided_at) return { status: 'already_voided', ...guestView(guest) };
		row.voided_at = new Date().toISOString();
		guest.checked_in_count -= row.people;
		if (guest.checked_in_count === 0) {
			guest.first_checked_in_at = null;
			guest.last_checked_in_at = null;
		}
		return { status: 'ok', ...guestView(guest) };
	}
	return undefined;
}

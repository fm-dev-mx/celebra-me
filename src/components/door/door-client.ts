/**
 * Browser-side contract of the door app: the `/api/puerta/*` shapes and the QR payload parser.
 * Pure helpers live here so they can be unit tested without a DOM.
 */

type DoorAttendanceStatus = 'pending' | 'confirmed' | 'declined';

export interface DoorGuest {
	inviteId: string;
	fullName: string;
	maxAllowedAttendees: number;
	checkedInCount: number;
	attendanceStatus: DoorAttendanceStatus;
	attendeeCount: number;
	firstCheckedInAt: string | null;
	lastCheckedInAt: string | null;
}

export type DoorCheckInStatus = 'ok' | 'full' | 'over_capacity' | 'not_found';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Invite id a scanned pass QR carries. Accepts the full door URL (any origin, so a Preview pass
 * scanned on Preview works) or a bare invite id; anything else is not a pass.
 */
export function parseDoorQrPayload(raw: string): string | null {
	const text = raw.trim();
	if (UUID_RE.test(text)) return text.toLowerCase();
	try {
		const url = new URL(text);
		const match = url.pathname.match(/^\/puerta\/p\/([^/]+)\/?$/);
		const id = match ? decodeURIComponent(match[1]) : '';
		return UUID_RE.test(id) ? id.toLowerCase() : null;
	} catch {
		return null;
	}
}

/** Most people one check-in may register; a larger pass enters in several turns. */
export const DOOR_MAX_PEOPLE_PER_ENTRY = 20;

/** Places still free on the pass. */
export function remainingPlaces(guest: DoorGuest): number {
	return Math.max(0, guest.maxAllowedAttendees - guest.checkedInCount);
}

/** How many people the stepper starts at: who confirmed, capped by what is still free. */
export function defaultPeople(guest: DoorGuest): number {
	const remaining = remainingPlaces(guest);
	if (remaining === 0) return 0;
	const confirmed =
		guest.attendanceStatus === 'confirmed' && guest.attendeeCount > 0
			? guest.attendeeCount - guest.checkedInCount
			: remaining;
	return Math.min(remaining, DOOR_MAX_PEOPLE_PER_ENTRY, Math.max(1, confirmed));
}

export function formatDoorTime(iso: string | null): string {
	if (!iso) return '';
	return new Intl.DateTimeFormat('es-MX', {
		hour: '2-digit',
		minute: '2-digit',
		timeZone: 'America/Mexico_City',
	}).format(new Date(iso));
}

export function describeRsvp(guest: DoorGuest): string {
	if (guest.attendanceStatus === 'confirmed') {
		return `Confirmó ${guest.attendeeCount} ${guest.attendeeCount === 1 ? 'persona' : 'personas'}`;
	}
	if (guest.attendanceStatus === 'declined') return 'Respondió que no asistiría';
	return 'No confirmó';
}

/** Where a pass stands at the door: nobody in yet, some of its people in, or all of them. */
export type DoorPassState = 'pending' | 'partial' | 'complete';

export function passState(guest: DoorGuest): DoorPassState {
	if (remainingPlaces(guest) === 0) return 'complete';
	return guest.checkedInCount > 0 ? 'partial' : 'pending';
}

/** Lowercase without accents, so «Hernandez» finds «Hernández». */
function foldName(text: string): string {
	return text
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.trim();
}

export type DoorListFilter = DoorPassState | 'all';

/** Guests matching every word typed (any order) and the chosen state; list order is kept. */
export function filterDoorGuests(
	guests: DoorGuest[],
	query: string,
	filter: DoorListFilter,
): DoorGuest[] {
	const words = foldName(query).split(/\s+/).filter(Boolean);
	return guests.filter((guest) => {
		if (filter !== 'all' && passState(guest) !== filter) return false;
		const name = foldName(guest.fullName);
		return words.every((word) => name.includes(word));
	});
}

export function countPassStates(guests: DoorGuest[]): Record<DoorListFilter, number> {
	const counts: Record<DoorListFilter, number> = {
		pending: 0,
		partial: 0,
		complete: 0,
		all: guests.length,
	};
	for (const guest of guests) counts[passState(guest)] += 1;
	return counts;
}

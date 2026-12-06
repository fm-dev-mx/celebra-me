import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';

/** One printed row per invitation: the pass is what reaches the door. No contact data. */
export interface DoorPrintRow {
	inviteId: string;
	fullName: string;
	passPeople: number;
	answer: string;
}

export interface DoorPrintList {
	rows: DoorPrintRow[];
	expectedPeople: number;
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

function answerFor(guest: DashboardGuestItem): string {
	if (guest.attendanceStatus === 'confirmed') {
		return guest.attendeeCount === 1 ? 'Confirmó 1' : `Confirmó ${guest.attendeeCount}`;
	}
	if (guest.attendanceStatus === 'declined') return 'No asistirá';
	return 'Sin respuesta';
}

/**
 * Same rule as the door counter (door.service expectedForRow): who confirmed, the whole pass
 * while the guest has not answered, nobody after a decline.
 */
function expectedFor(guest: DashboardGuestItem): number {
	if (guest.attendanceStatus === 'confirmed') return guest.attendeeCount;
	if (guest.attendanceStatus === 'declined') return 0;
	return guest.maxAllowedAttendees;
}

/** Alphabetical paper list for the entrance; test guests stay out like in every total. */
export function buildDoorPrintList(guests: readonly DashboardGuestItem[]): DoorPrintList {
	const real = guests.filter((guest) => !guest.isTest);
	const rows = real
		.map((guest) => ({
			inviteId: guest.inviteId,
			fullName: guest.fullName.trim(),
			passPeople: guest.maxAllowedAttendees,
			answer: answerFor(guest),
		}))
		.sort(
			(a, b) =>
				collator.compare(a.fullName, b.fullName) || a.inviteId.localeCompare(b.inviteId),
		);
	const expectedPeople = real.reduce((total, guest) => total + expectedFor(guest), 0);
	return { rows, expectedPeople };
}

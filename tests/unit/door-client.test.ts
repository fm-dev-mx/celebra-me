import {
	countPassStates,
	defaultPeople,
	describeRsvp,
	filterDoorGuests,
	formatDoorTime,
	parseDoorQrPayload,
	remainingPlaces,
	passState,
	type DoorGuest,
} from '@/components/door/door-client';

function guest(fullName: string, checkedInCount: number, maxAllowedAttendees = 4): DoorGuest {
	return {
		inviteId: fullName,
		fullName,
		maxAllowedAttendees,
		checkedInCount,
		attendanceStatus: 'confirmed',
		attendeeCount: maxAllowedAttendees,
		firstCheckedInAt: null,
		lastCheckedInAt: null,
	};
}

const LIST = [guest('Familia Hernández López', 0), guest('Ana Ruiz', 2), guest('Luis Pérez', 2, 2)];

describe('door guest list', () => {
	it('tells pending, partial and complete passes apart', () => {
		expect(LIST.map(passState)).toEqual(['pending', 'partial', 'complete']);
		expect(countPassStates(LIST)).toEqual({ pending: 1, partial: 1, complete: 1, all: 3 });
	});

	it('finds names without accents, by any word order', () => {
		expect(filterDoorGuests(LIST, 'lopez hernandez', 'all').map((g) => g.fullName)).toEqual([
			'Familia Hernández López',
		]);
		expect(filterDoorGuests(LIST, '  PÉREZ ', 'all')).toHaveLength(1);
	});

	it('shows every guest with no text, narrowed by the state filter', () => {
		expect(filterDoorGuests(LIST, '', 'all')).toHaveLength(3);
		expect(filterDoorGuests(LIST, '', 'complete').map((g) => g.fullName)).toEqual([
			'Luis Pérez',
		]);
		expect(filterDoorGuests(LIST, 'ana', 'pending')).toEqual([]);
	});
});

describe('parseDoorQrPayload', () => {
	const ID = '11111111-1111-4111-8111-11111111abcd';

	it.each([
		['a pass URL', `https://celebra-me.com/puerta/p/${ID}`],
		['another origin with a trailing slash', `http://localhost:4321/puerta/p/${ID}/`],
		['a bare id in capitals with spaces', `  ${ID.toUpperCase()}  `],
	])('accepts %s', (_label, raw) => {
		expect(parseDoorQrPayload(raw)).toBe(ID);
	});

	it.each([
		['empty text', ''],
		['free text', 'hola'],
		['another site', 'https://example.com/menu'],
		['the door link itself', 'https://celebra-me.com/puerta/abc'],
		['a malformed id', 'https://celebra-me.com/puerta/p/123'],
		['a broken escape', 'https://celebra-me.com/puerta/p/%E0%A4%A'],
		['a deeper path', `https://celebra-me.com/puerta/p/${ID}/extra`],
	])('rejects %s', (_label, raw) => {
		expect(parseDoorQrPayload(raw)).toBeNull();
	});
});

describe('door pass numbers', () => {
	it('never counts free places below zero', () => {
		expect(remainingPlaces(guest('A', 5, 4))).toBe(0);
		expect(defaultPeople(guest('A', 4, 4))).toBe(0);
	});

	it('starts the stepper at the confirmed people still outside', () => {
		expect(defaultPeople({ ...guest('A', 1), attendeeCount: 3 })).toBe(2);
		// Everyone who confirmed is in and there is still room: one more by default.
		expect(defaultPeople({ ...guest('A', 3), attendeeCount: 3 })).toBe(1);
		expect(defaultPeople({ ...guest('A', 1), attendanceStatus: 'pending' })).toBe(3);
		expect(defaultPeople({ ...guest('A', 0), attendanceStatus: 'declined' })).toBe(4);
	});

	it('never starts above what one check-in accepts', () => {
		expect(defaultPeople(guest('Mesa grande', 0, 25))).toBe(20);
	});

	it('words the RSVP and the entry time', () => {
		expect(describeRsvp({ ...guest('A', 0), attendeeCount: 1 })).toBe('Confirmó 1 persona');
		expect(describeRsvp(guest('A', 0))).toBe('Confirmó 4 personas');
		expect(describeRsvp({ ...guest('A', 0), attendanceStatus: 'declined' })).toBe(
			'Respondió que no asistiría',
		);
		expect(describeRsvp({ ...guest('A', 0), attendanceStatus: 'pending' })).toBe('No confirmó');
		expect(formatDoorTime(null)).toBe('');
		expect(formatDoorTime('2026-12-19T01:30:00Z')).toMatch(/^07:30/);
	});
});

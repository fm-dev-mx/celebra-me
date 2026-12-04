import {
	countPassStates,
	filterDoorGuests,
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

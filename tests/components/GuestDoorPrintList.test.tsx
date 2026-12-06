import { fireEvent, render, screen, within } from '@testing-library/react';
import GuestDoorPrintList from '@/components/dashboard/guests/GuestDoorPrintList';
import { buildDoorPrintList } from '@/components/dashboard/guests/door-print-list';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';

const guest = (overrides: Partial<DashboardGuestItem>): DashboardGuestItem =>
	({
		guestId: overrides.inviteId ?? 'g',
		inviteId: 'i',
		fullName: 'Invitado',
		phone: '5550001111',
		email: 'prueba@example.test',
		tags: [],
		maxAllowedAttendees: 2,
		attendanceStatus: 'pending',
		attendeeCount: 0,
		guestComment: '',
		deliveryStatus: 'generated',
		firstSharedAt: null,
		viewPercentage: 0,
		isViewed: false,
		firstViewedAt: null,
		respondedAt: null,
		waShareUrl: 'https://wa.me/525550001111',
		shareText: '',
		updatedAt: '2026-12-01T00:00:00.000Z',
		...overrides,
	}) as DashboardGuestItem;

const GUESTS = [
	guest({ inviteId: 'a', fullName: 'Óscar Ruiz', maxAllowedAttendees: 3 }),
	guest({
		inviteId: 'b',
		fullName: 'ana López',
		maxAllowedAttendees: 4,
		attendanceStatus: 'confirmed',
		attendeeCount: 3,
	}),
	guest({ inviteId: 'c', fullName: 'Beatriz Soto', attendanceStatus: 'declined' }),
	guest({ inviteId: 'd', fullName: 'Prueba Interna', isTest: true }),
];

describe('buildDoorPrintList', () => {
	it('sorts by name, skips test guests and counts people like the door', () => {
		const list = buildDoorPrintList(GUESTS);
		expect(list.rows.map((row) => row.fullName)).toEqual([
			'ana López',
			'Beatriz Soto',
			'Óscar Ruiz',
		]);
		expect(list.rows.map((row) => row.answer)).toEqual([
			'Confirmó 3',
			'No asistirá',
			'Sin respuesta',
		]);
		// confirmed 3 + declined 0 + pending whole pass 3
		expect(list.expectedPeople).toBe(6);
	});
});

describe('GuestDoorPrintList', () => {
	const renderList = (onClose = jest.fn()) =>
		render(<GuestDoorPrintList guests={GUESTS} eventTitle="XV de Prueba" onClose={onClose} />);

	it('shows name, pass people, answer and a box per invitation, without contact data', () => {
		renderList();
		const preview = within(screen.getByRole('dialog')).getByRole('table');
		const headers = within(preview)
			.getAllByRole('columnheader')
			.map((th) => th.textContent);
		expect(headers).toEqual(['Llegó', 'Nombre', 'Personas del pase', 'Respuesta']);
		const rows = within(preview).getAllByRole('row').slice(1);
		expect(rows.map((row) => within(row).getAllByRole('cell')[1].textContent)).toEqual([
			'ana López',
			'Beatriz Soto',
			'Óscar Ruiz',
		]);
		expect(within(rows[0]).getAllByRole('cell')[2]).toHaveTextContent('4');
		expect(screen.getByRole('dialog')).toHaveTextContent('XV de Prueba');
		expect(screen.getByRole('dialog')).toHaveTextContent('Personas esperadas: 6');

		const text = document.body.textContent ?? '';
		expect(text).not.toContain('5550001111');
		expect(text).not.toContain('prueba@example.test');
		expect(text).not.toContain('wa.me');
		expect(text).not.toContain('Prueba Interna');
	});

	it('keeps a paper copy outside the modal and prints it', () => {
		const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
		const onClose = jest.fn();
		renderList(onClose);
		const paper = document.body.querySelector(':scope > .guest-door-print--paper');
		expect(paper).not.toBeNull();
		expect(paper).toHaveTextContent('Óscar Ruiz');
		fireEvent.click(screen.getByRole('button', { name: 'Imprimir' }));
		expect(print).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
		expect(onClose).toHaveBeenCalled();
		print.mockRestore();
	});

	it('does not offer to print an empty list', () => {
		render(<GuestDoorPrintList guests={[]} onClose={jest.fn()} />);
		expect(screen.getByRole('dialog')).toHaveTextContent('Aún no hay invitados en la lista.');
		expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
	});
});

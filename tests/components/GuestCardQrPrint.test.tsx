import { fireEvent, render, screen, within } from '@testing-library/react';
import { doorLookupQuery } from '@/components/door/door-client';
import { buildCardQrSheet } from '@/components/dashboard/guests/card-qr-sheet';
import GuestCardQrPrint from '@/components/dashboard/guests/GuestCardQrPrint';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import { buildDoorPassQrPath } from '@/lib/door/door-pass-qr';

const BASE = 'https://www.celebra-me.com';
const guest = (overrides: Partial<DashboardGuestItem>): DashboardGuestItem =>
	({
		guestId: overrides.inviteId,
		phone: '5550001111',
		eventType: 'xv',
		eventSlug: 'prueba-celebra',
		...overrides,
	}) as DashboardGuestItem;

const GUESTS = [
	guest({ inviteId: 'a', fullName: 'Óscar Ruiz', guestCode: 'k7q2', shortId: 'AB12CD34' }),
	guest({ inviteId: 'b', fullName: 'ana López', shortId: 'EF56GH78' }),
	guest({ inviteId: 'c', fullName: 'Prueba Interna', guestCode: 'zzzz', isTest: true }),
];

describe('buildCardQrSheet', () => {
	it('gives each guest their own link, by name and without test guests', () => {
		const cards = buildCardQrSheet(GUESTS, BASE);
		expect(cards.map(({ fullName, address }) => [fullName, address])).toEqual([
			['ana López', 'www.celebra-me.com/i/EF56GH78'],
			['Óscar Ruiz', 'www.celebra-me.com/i/AB12CD34'],
		]);
		expect(cards[0].qr.path).not.toBe(cards[1].qr.path);
	});

	it('keeps the printed link when the event is renamed', () => {
		const renamed = GUESTS.map((item) => ({ ...item, eventSlug: 'otro-nombre' }));
		const addresses = (items: DashboardGuestItem[]) =>
			buildCardQrSheet(items, BASE).map(({ address }) => address);
		expect(addresses(renamed)).toEqual(addresses(GUESTS));
	});

	it('falls back to the shared link for a guest without a short id', () => {
		const [card] = buildCardQrSheet([{ ...GUESTS[0], shortId: undefined }], BASE);
		expect(card.address).toBe('www.celebra-me.com/prueba-celebra/k7q2');
	});

	it('draws the same address it writes, and the door reads it', () => {
		for (const { address, qr } of buildCardQrSheet(GUESTS, BASE)) {
			expect(qr).toEqual(buildDoorPassQrPath(`https://${address}`));
			expect(doorLookupQuery(`https://${address}`)).not.toBeNull();
		}
	});
});

describe('GuestCardQrPrint', () => {
	it('shows a QR with name and address per guest and prints the copy outside the modal', () => {
		const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
		render(<GuestCardQrPrint guests={GUESTS} inviteBaseUrl={BASE} onClose={jest.fn()} />);
		const dialog = within(screen.getByRole('dialog'));
		expect(dialog.getByRole('img', { name: 'Código QR de Óscar Ruiz' })).toBeInTheDocument();
		expect(dialog.getByText('www.celebra-me.com/i/AB12CD34')).toBeInTheDocument();
		expect(document.body).not.toHaveTextContent('5550001111');

		const paper = document.body.querySelector(':scope > .guest-card-qr--paper');
		expect(paper).toHaveTextContent('ana López');
		fireEvent.click(dialog.getByRole('button', { name: 'Imprimir' }));
		expect(print).toHaveBeenCalledTimes(1);
		print.mockRestore();
	});

	it('does not offer to print an empty sheet', () => {
		render(<GuestCardQrPrint guests={[]} inviteBaseUrl={BASE} onClose={jest.fn()} />);
		expect(screen.getByRole('dialog')).toHaveTextContent('Aún no hay invitados en la lista.');
		expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
	});
});

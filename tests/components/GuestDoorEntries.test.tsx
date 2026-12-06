import { fireEvent, render, screen } from '@testing-library/react';
import GuestDoorEntries from '@/components/dashboard/guests/GuestDoorEntries';
import GuestListRow from '@/components/dashboard/guests/GuestListRow';
import { guestsApi } from '@/lib/dashboard/guests-api';
import { makeGuest } from '@tests/helpers/guest-factory';

jest.mock('@/lib/dashboard/guests-api', () => ({
	guestsApi: {
		listCheckIns: jest.fn(),
		voidCheckIn: jest.fn(),
	},
}));

const api = jest.mocked(guestsApi);
const CHECK_IN = '22222222-2222-4222-8222-222222222222';
const ENTRY = {
	checkInId: CHECK_IN,
	people: 2,
	createdAt: '2026-12-06T04:21:00Z',
	voidedAt: null,
};

beforeEach(() => {
	jest.resetAllMocks();
});

describe('GuestDoorEntries', () => {
	it('shows nothing and reads nothing while nobody came in', () => {
		const { container } = render(
			<GuestDoorEntries
				item={makeGuest({ checkedInCount: 0 })}
				onCheckInsChanged={jest.fn()}
			/>,
		);
		expect(container).toBeEmptyDOMElement();
		expect(api.listCheckIns).not.toHaveBeenCalled();
	});

	it('voids an entry only after the host confirms', async () => {
		const onChanged = jest.fn();
		api.listCheckIns
			.mockResolvedValueOnce({ entries: [ENTRY], checkedInCount: 2, maxAllowedAttendees: 2 })
			.mockResolvedValueOnce({
				entries: [{ ...ENTRY, voidedAt: '2026-12-06T23:00:00Z' }],
				checkedInCount: 0,
				maxAllowedAttendees: 2,
			});
		api.voidCheckIn.mockResolvedValue({
			status: 'ok',
			checkInId: CHECK_IN,
			inviteId: 'invite-1',
			fullName: 'Fam. Prueba',
			maxAllowedAttendees: 2,
			checkedInCount: 0,
			attendanceStatus: 'confirmed',
			attendeeCount: 2,
			firstCheckedInAt: null,
			lastCheckedInAt: null,
		});
		render(
			<GuestDoorEntries
				item={makeGuest({ checkedInCount: 2, maxAllowedAttendees: 2 })}
				onCheckInsChanged={onChanged}
			/>,
		);

		expect(screen.getByRole('heading', { name: 'Entraron 2 de 2' })).toBeInTheDocument();
		fireEvent.click(
			await screen.findByRole('button', { name: 'Quitar entrada de 2 personas' }),
		);
		expect(api.voidCheckIn).not.toHaveBeenCalled();
		expect(screen.getByText(/El pase podrá volver a entrar/)).toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' }));
		expect(await screen.findByRole('status')).toHaveTextContent(
			'Entrada quitada. Ahora entraron 0 de 2',
		);
		expect(api.voidCheckIn).toHaveBeenCalledWith('guest-1', CHECK_IN);
		expect(onChanged).toHaveBeenCalledWith('guest-1', 0);
	});

	it('cancels without voiding', async () => {
		api.listCheckIns.mockResolvedValue({
			entries: [ENTRY],
			checkedInCount: 2,
			maxAllowedAttendees: 2,
		});
		render(
			<GuestDoorEntries
				item={makeGuest({ checkedInCount: 2 })}
				onCheckInsChanged={jest.fn()}
			/>,
		);
		fireEvent.click(
			await screen.findByRole('button', { name: 'Quitar entrada de 2 personas' }),
		);
		fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
		expect(api.voidCheckIn).not.toHaveBeenCalled();
		expect(
			screen.getByRole('button', { name: 'Quitar entrada de 2 personas' }),
		).toBeInTheDocument();
	});

	it('says so when the void fails', async () => {
		api.listCheckIns.mockResolvedValue({
			entries: [ENTRY],
			checkedInCount: 2,
			maxAllowedAttendees: 2,
		});
		api.voidCheckIn.mockRejectedValue(new Error('boom'));
		const onChanged = jest.fn();
		render(
			<GuestDoorEntries
				item={makeGuest({ checkedInCount: 2 })}
				onCheckInsChanged={onChanged}
			/>,
		);
		fireEvent.click(
			await screen.findByRole('button', { name: 'Quitar entrada de 2 personas' }),
		);
		fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' }));
		expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo quitar la entrada');
		expect(onChanged).not.toHaveBeenCalled();
	});
});

describe('guest row door chip', () => {
	it('reads «Entraron X de Y» once someone came in', () => {
		render(
			<GuestListRow
				item={makeGuest({ checkedInCount: 2, maxAllowedAttendees: 4 })}
				inviteUrl="https://example.test/i/x"
				onOpen={jest.fn()}
			/>,
		);
		expect(screen.getByText('Entraron 2 de 4')).toBeInTheDocument();
	});

	it('has no chip before anyone came in', () => {
		render(
			<GuestListRow
				item={makeGuest({ checkedInCount: 0 })}
				inviteUrl="https://example.test/i/x"
				onOpen={jest.fn()}
			/>,
		);
		expect(screen.queryByText(/^Entraron/)).not.toBeInTheDocument();
	});
});

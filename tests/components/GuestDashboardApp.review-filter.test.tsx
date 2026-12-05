import { fireEvent, render, screen } from '@testing-library/react';
import GuestDashboardApp from '@/components/dashboard/guests/GuestDashboardApp';
import { useGuestDashboardActions } from '@/components/dashboard/guests/use-guest-dashboard-actions';
import { useGuestDashboardRealtime } from '@/components/dashboard/guests/use-guest-dashboard-realtime';
import { makeGuest } from '@tests/helpers/guest-factory';
import {
	defaultShareDateContext,
	DEFAULT_REMINDER_SETTINGS_FIXTURE,
} from '@tests/helpers/test-fixtures';
import {
	DEFAULT_INVITATION_MESSAGE,
	DEFAULT_REMINDER_MESSAGE,
} from '@/lib/rsvp/services/shared/share-message-defaults';

// The door access card fetches its own status; it has no part in the review filter.
jest.mock('@/components/dashboard/guests/GuestDoorAccessCard', () => ({
	__esModule: true,
	default: () => null,
}));
jest.mock('@/components/dashboard/guests/use-guest-dashboard-realtime', () => ({
	useGuestDashboardRealtime: jest.fn(),
}));

jest.mock('@/components/dashboard/guests/use-guest-dashboard-actions', () => ({
	useGuestDashboardActions: jest.fn(),
}));

const mockedUseGuestDashboardRealtime = useGuestDashboardRealtime as jest.MockedFunction<
	typeof useGuestDashboardRealtime
>;
const mockedUseGuestDashboardActions = useGuestDashboardActions as jest.MockedFunction<
	typeof useGuestDashboardActions
>;

const guests = [
	makeGuest({
		guestId: 'guest-delivery',
		fullName: 'Delivery Pending Guest',
		deliveryStatus: 'generated',
		attendanceStatus: 'pending',
		guestComment: '',
	}),
	makeGuest({
		guestId: 'guest-rsvp',
		fullName: 'RSVP Pending Guest',
		deliveryStatus: 'shared',
		attendanceStatus: 'pending',
		guestComment: '',
	}),
	makeGuest({
		guestId: 'guest-message',
		fullName: 'Message Guest',
		deliveryStatus: 'shared',
		attendanceStatus: 'confirmed',
		guestComment: 'Gracias por invitarme',
	}),
];

const totals = {
	totalInvitations: guests.length,
	totalPeople: 12,
	generatedInvitations: 1,
	sharedInvitations: 2,
	pendingInvitations: 1,
	pendingPeople: 4,
	confirmedInvitations: 2,
	confirmedPeople: 2,
	declinedInvitations: 0,
	declinedPeople: 0,
	unconfirmedShared: 0,
	viewed: 0,
};

function setupDashboard() {
	mockedUseGuestDashboardRealtime.mockReturnValue({
		error: '',
		engagement: null,
		rsvpWindow: null,
		eventId: 'event-1',
		hostEvents: [
			{
				id: 'event-1',
				title: 'Evento',
				slug: 'evento',
				eventType: 'xv',
			},
		],
		inviteBaseUrl: 'https://example.com',
		items: guests,
		loading: false,
		loadGuests: jest.fn(),
		memoriesReminder: null,
		realtimeState: 'connected',
		setEventId: jest.fn(),
		setItems: jest.fn(),
		setShareTemplates: jest.fn(),
		setReminderSettings: jest.fn(),
		totals,
		shareTemplates: {
			invitation: DEFAULT_INVITATION_MESSAGE,
			reminder: DEFAULT_REMINDER_MESSAGE,
		},
		reminderSettings: DEFAULT_REMINDER_SETTINGS_FIXTURE,
		shareDateContext: defaultShareDateContext(),
		updatedAt: '2026-05-24T00:00:00.000Z',
	});

	mockedUseGuestDashboardActions.mockReturnValue({
		batchFlowKind: 'invitation',
		celebratingGuestId: null,
		closeDeleteConfirm: jest.fn(),
		closeModal: jest.fn(),
		deleteConfirmOpen: false,
		editFirstGuestShortcut: jest.fn(),
		editingGuest: null,
		guestToDelete: null,
		handleAdvanceFromGuest: jest.fn(),
		handleDeleteConfirm: jest.fn(),
		handleExport: jest.fn(),
		handleImport: jest.fn(),
		handleImportUpdate: jest.fn(),
		handleMarkShared: jest.fn(),
		handlePostpone: jest.fn(),
		handleRevertShared: jest.fn(),
		handleSaveInvitation: jest.fn(),
		handleSubmit: jest.fn(),
		handleToggleBrandingRemoval: jest.fn(),
		handleUpdateGroups: jest.fn(),
		importModalOpen: false,
		isNextActionActive: false,
		modalMode: 'create',
		modalOpen: false,
		notification: null,
		openCreateModal: jest.fn(),
		openEditModal: jest.fn(),
		openImportModal: jest.fn(),
		openNextGeneratedGuest: jest.fn(),
		openNextReminderGuest: jest.fn(),
		openNextMemoriesGuest: jest.fn(),
		openBatchForGuests: jest.fn(),
		pendingGuests: guests.filter((item) => item.deliveryStatus === 'generated'),
		queueGuestIds: null,
		requestDelete: jest.fn(),
		setImportModalOpen: jest.fn(),
		setNotification: jest.fn(),
	});
}

function expectVisibleGuestNames(names: string[]) {
	for (const guest of guests) {
		const matcher = names.includes(guest.fullName) ? expect.any(Array) : [];
		const matches = screen.queryAllByText(guest.fullName);
		if (Array.isArray(matcher)) {
			expect(matches).toHaveLength(0);
		} else {
			expect(matches.length).toBeGreaterThan(0);
		}
	}
}

describe('GuestDashboardApp overview filters', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		setupDashboard();
	});

	it('filters visible guests by pending delivery and restores all with Todos', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		fireEvent.click(screen.getByRole('button', { name: 'Por enviar, 1' }));
		expectVisibleGuestNames(['Delivery Pending Guest']);
		expect(screen.getByRole('button', { name: 'Por enviar, 1' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);

		fireEvent.click(screen.getByRole('button', { name: 'Ver todas (3)' }));
		expectVisibleGuestNames(['Delivery Pending Guest', 'RSVP Pending Guest', 'Message Guest']);
	});

	it('filters visible guests waiting for an answer', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		fireEvent.click(screen.getByRole('button', { name: 'Enviadas, sin abrir, 1' }));

		expectVisibleGuestNames(['RSVP Pending Guest']);
	});

	it('filters visible guests by existing guest message', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		fireEvent.click(
			screen.getByRole('button', { name: /^1 mensajes? (nuevo )?de sus invitados/ }),
		);

		expectVisibleGuestNames(['Message Guest']);
		// "Con mensaje" shows the message wall, with each message in full.
		expect(
			screen.getByRole('region', { name: /^Mensajes de sus invitados/ }),
		).toBeInTheDocument();
		expect(screen.getByRole('article', { name: 'Message Guest' })).toHaveTextContent(
			'Gracias por invitarme',
		);
	});
});

describe('GuestDashboardApp filter controls', () => {
	beforeEach(() => {
		jest.clearAllMocks();
		setupDashboard();
	});

	it('exposes the review filter only through the overview segments', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		expect(screen.queryByLabelText('Revisar')).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: /^Por recordar \(/ })).not.toBeInTheDocument();
		expect(
			screen.getByRole('group', { name: 'Filtrar invitaciones por etapa' }),
		).toBeInTheDocument();
	});

	it('keeps the overview totals while the search narrows the list', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		fireEvent.change(screen.getByLabelText('Buscar invitado'), {
			target: { value: 'Message' },
		});

		expectVisibleGuestNames(['Message Guest']);
		expect(screen.getByText('Mostrando 1 de 3 invitaciones')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Por enviar, 1' })).toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Respondidas, 1' })).toBeInTheDocument();
	});

	it('explains an empty search result and restores the full list', () => {
		render(<GuestDashboardApp initialEventId="event-1" />);

		fireEvent.change(screen.getByLabelText('Buscar invitado'), {
			target: { value: 'Nadie' },
		});
		expect(
			screen.getByText('Ninguna invitación coincide con la búsqueda o el filtro.'),
		).toBeInTheDocument();

		fireEvent.click(screen.getByRole('button', { name: 'Ver todas las invitaciones' }));
		expectVisibleGuestNames(['Delivery Pending Guest', 'RSVP Pending Guest', 'Message Guest']);
	});
});

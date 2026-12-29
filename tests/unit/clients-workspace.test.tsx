import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ClientsWorkspace from '@/components/dashboard/clients/ClientsWorkspace';
import {
	buildClientDirectory,
	findClient,
	listClients,
	toClientDetail,
	type DirectoryLead,
	type DirectoryOrder,
	type DirectoryRows,
} from '@/lib/commercial/client-directory';
import { parseClientFilter } from '@/lib/commercial/client-view';

const mockGet = jest.fn();
const mockPatch = jest.fn();
jest.mock('@/lib/dashboard/api-client', () => ({
	DashboardApiClient: class {
		get = (path: string) => mockGet(path);
		patch = (path: string, body: unknown) => mockPatch(path, body);
	},
	dashboardApi: {},
}));

const NOW = new Date('2026-12-21T19:00:00.000Z');
const PAGE = '/dashboard/ventas';

const prospect: DirectoryLead = {
	id: 'gaby',
	leadCode: 'CM-AB12CD',
	customerId: null,
	name: 'Gabriela Luna',
	email: null,
	phone: '6681234567',
	phoneE164: null,
	eventType: 'xv',
	eventDate: '2027-04-10',
	channel: 'whatsapp',
	source: 'facebook',
	stage: 'new',
	lostReason: null,
	isPastSale: false,
	createdAt: '2026-12-20T18:00:00.000Z',
	stageChangedAt: null,
	qualifiedAt: null,
	lostAt: null,
};

const published: DirectoryOrder = {
	id: 'order-1',
	orderNumber: 'CMO-20261201-AAAA',
	customerId: 'mariana',
	leadId: null,
	status: 'deposit_paid',
	eventType: 'boda',
	eventDate: '2027-02-20',
	packageName: 'Invitación Completa',
	totalAmount: 1600,
	amountPaid: 600,
	isCourtesy: false,
	isPastSale: false,
	createdAt: '2026-12-01T18:00:00.000Z',
	soldAt: null,
	cancelledAt: null,
	dataRequestStatus: 'submitted',
	dataSubmittedAt: '2026-12-05T18:00:00.000Z',
	invitationId: 'invitation-1',
	invitationStatus: 'published',
	invitationPaid: false,
	packageId: 'complete',
	saleSource: 'referral',
	cancelReason: null,
	refundedAmount: 0,
	updatedAt: '2026-12-05T18:00:00.000Z',
};

let rows: DirectoryRows;
let broken: { list: boolean; detail: boolean; payments: boolean };

const ok = (data: unknown) => ({ ok: true, status: 200, data: { data } });
const failed = (status = 500) => ({ ok: false, status, message: 'Falla simulada.' });

function answer(path: string) {
	if (path.includes('/orders/'))
		return broken.payments
			? failed()
			: ok({ payments: [{ id: 'p', kind: 'deposit', amount: 600, paidAt: NOW }] });
	const params = new URL(path, 'https://panel.test').searchParams;
	const originFolio = params.get('origen');
	if (originFolio) {
		return ok({
			status: 'found',
			origin: {
				leadCode: originFolio,
				hasNavigation: true,
				click: {
					label: 'Cotizar por WhatsApp',
					section: 'Hero',
					page: '/',
					demoSlug: null,
					promoCode: null,
					at: '2026-12-20T18:00:00.000Z',
				},
				arrival: {
					landingPath: '/demos',
					referrer: 'https://www.instagram.com/',
					utm: 'meta / cpc / xv-diciembre',
					metaAd: true,
					device: 'mobile',
					startedAt: '2026-12-20T17:40:00.000Z',
				},
				demos: [
					{
						slug: 'xv-aurora',
						title: 'XV Aurora',
						views: 2,
						maxDepth: 80,
						lastSeenAt: '2026-12-20T17:55:00.000Z',
						otherLinkOnly: false,
					},
				],
				packages: [],
				visits: 3,
				firstVisitAt: '2026-12-19T18:00:00.000Z',
				contactAt: '2026-12-20T18:00:00.000Z',
				sharedDemos: [],
			},
		});
	}
	const entries = buildClientDirectory(rows, NOW);
	const reference = params.get('cliente');
	if (reference) {
		if (broken.detail) return failed();
		const entry = findClient(entries, reference);
		return entry ? ok(toClientDetail(entry)) : failed(404);
	}
	if (broken.list) return failed();
	const list = listClients(entries, {
		filter: parseClientFilter(params.get('filtro')),
		query: params.get('q') ?? '',
		offset: Number(params.get('offset')),
		now: NOW,
	});
	return ok({ ...list, currentPrice: 999 });
}

function open(query = '') {
	window.history.replaceState(null, '', PAGE + query);
	render(<ClientsWorkspace userId="paco" />);
}

const panel = () => within(screen.getByRole('region', { name: 'Cliente' }));
const items = async () =>
	within(await screen.findByRole('list', { name: 'Clientes' })).getAllByRole('listitem');

beforeEach(() => {
	jest.clearAllMocks();
	rows = {
		leads: [{ ...prospect }],
		customers: [
			{
				id: 'mariana',
				name: 'Mariana Torres',
				email: null,
				phoneE164: null,
				createdFromLeadId: null,
				referralCredit: 0,
				createdAt: '2026-12-01T18:00:00.000Z',
			},
		],
		orders: [{ ...published }],
	};
	broken = { list: false, detail: false, payments: false };
	mockGet.mockImplementation(async (path: string) => answer(path));
	mockPatch.mockImplementation(async (_path: string, body: Partial<DirectoryLead>) => {
		Object.assign(rows.leads[0], { ...body, lostAt: NOW.toISOString() });
		return ok({});
	});
	window.scrollTo = jest.fn();
	Object.defineProperty(globalThis, 'CSS', {
		configurable: true,
		value: { escape: (value: string) => value },
	});
});

describe('ClientsWorkspace', () => {
	it('opens a client and comes back to the same filter, place and card', async () => {
		open('?filtro=todas');
		expect(await items()).toHaveLength(2);
		Object.defineProperty(window, 'scrollY', { configurable: true, value: 640 });

		fireEvent.click(screen.getByRole('button', { name: 'Ver a Mariana Torres' }));
		expect(window.location.search).toBe('?filtro=todas&cliente=mariana');
		expect(panel().getByRole('heading', { name: 'Mariana Torres' })).toHaveFocus();
		expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'instant' });

		fireEvent.click(screen.getByRole('button', { name: /Volver a la lista/ }));
		await waitFor(() => expect(window.location.search).toBe('?filtro=todas'));
		await waitFor(() =>
			expect(screen.getByRole('button', { name: 'Ver a Mariana Torres' })).toHaveFocus(),
		);
		expect(window.scrollTo).toHaveBeenLastCalledWith({
			top: 640,
			left: 0,
			behavior: 'instant',
		});
	});

	it('shows what is owed, and retries the payments without the rest', async () => {
		broken.payments = true;
		open('?filtro=por-cobrar&cliente=CMO-20261201-AAAA');
		await screen.findByRole('list', { name: 'Pasos del cliente' });
		expect(panel().getAllByText('Publicada, falta el pago').length).toBeGreaterThan(0);
		expect(
			panel()
				.getAllByRole('listitem')
				.find((step) => step.hasAttribute('aria-current')),
		).toHaveTextContent('Pagada');
		expect(panel().getByRole('link', { name: 'Registrar pago' })).toHaveAttribute(
			'href',
			'/dashboard/ventas?cliente=mariana&pago=order-1',
		);

		const retry = await panel().findByRole('button', { name: 'Reintentar los pagos' });
		broken.payments = false;
		const before = mockGet.mock.calls.length;
		fireEvent.click(retry);
		expect(await panel().findByRole('list', { name: 'Pagos' })).toHaveTextContent('Anticipo');
		expect(mockGet.mock.calls.length).toBe(before + 1);
	});

	it('saves «Le interesa» and «No compró» only with its reason', async () => {
		open('?cliente=gaby');
		fireEvent.click(await panel().findByRole('button', { name: 'Le interesa' }));
		await panel().findByText('Guardado: le interesa.');
		await waitFor(() =>
			expect(panel().queryByRole('button', { name: 'Le interesa' })).toBeNull(),
		);

		fireEvent.click(panel().getByRole('button', { name: 'No compró' }));
		fireEvent.click(panel().getByRole('button', { name: 'Guardar motivo' }));
		expect(panel().getByRole('alert')).toHaveTextContent('Seleccione el motivo.');
		expect(mockPatch).toHaveBeenCalledTimes(1);

		fireEvent.change(panel().getByLabelText('Motivo'), { target: { value: 'price' } });
		fireEvent.click(panel().getByRole('button', { name: 'Guardar motivo' }));
		await panel().findByText('No compró: Precio');
		expect(mockPatch.mock.calls.map(([, body]) => body)).toEqual([
			{ leadId: 'gaby', stage: 'qualified' },
			{ leadId: 'gaby', stage: 'lost', lostReason: 'price' },
		]);
	});

	it('keeps the filter and the client opened while a save was on its way', async () => {
		let release = () => {};
		mockPatch.mockImplementation(
			() => new Promise((resolve) => (release = () => resolve(ok({})))),
		);
		open('?cliente=gaby');
		fireEvent.click(await panel().findByRole('button', { name: 'Le interesa' }));
		fireEvent.click(screen.getByRole('button', { name: /^Por cobrar/ }));
		await waitFor(async () => expect(await items()).toHaveLength(1));
		const [mariana] = await items();
		fireEvent.click(within(mariana).getByRole('button'));
		const title = await panel().findByRole('heading', { name: 'Mariana Torres' });
		await panel().findByText(/^Anticipo/);
		screen.getByRole('searchbox').focus();

		mockGet.mockClear();
		release();
		await waitFor(() => expect(mockGet).toHaveBeenCalled());
		expect(mockGet.mock.calls.map(([path]) => path)).toEqual([
			expect.stringContaining('filtro=por-cobrar'),
		]);
		await waitFor(async () => expect(await items()).toHaveLength(1));
		expect((await items())[0]).toHaveTextContent('Mariana Torres');
		expect(title).not.toHaveFocus();
	});

	it('explains a search without results and never puts it in the address', async () => {
		open();
		await items();
		const search = screen.getByLabelText('Buscar cliente');
		fireEvent.change(search, { target: { value: 'CM-ZZZZZZ' } });
		await screen.findByText(/No existe el folio CM-ZZZZZZ/);
		fireEvent.change(search, { target: { value: '99 88' } });
		await screen.findByText(/Al teléfono le faltan números/);
		expect(window.location.search).toBe('');

		fireEvent.click(screen.getByRole('button', { name: /^Todas/ }));
		expect(search).toHaveValue('');
		await waitFor(async () => expect(await items()).toHaveLength(2));
	});

	it('says when everything is up to date and what comes next', async () => {
		rows.leads = [];
		rows.orders = [{ ...published, status: 'paid', amountPaid: 1600, invitationPaid: true }];
		open();
		expect(await screen.findByRole('heading', { name: 'Todo al día' })).toBeInTheDocument();
		expect(
			screen.getByText('Próximo evento: Mariana Torres, 20 feb 2027.'),
		).toBeInTheDocument();
	});

	it('retries the list and the client separately', async () => {
		broken = { list: true, detail: true, payments: false };
		open('?cliente=mariana');
		await screen.findByText('No se pudo cargar la lista.');
		await panel().findByText('No se pudo cargar a este cliente.');
		broken.detail = false;
		fireEvent.click(panel().getByRole('button', { name: 'Reintentar' }));
		await panel().findByRole('heading', { name: 'Mariana Torres' });
		expect(screen.getByText('No se pudo cargar la lista.')).toBeInTheDocument();
	});

	it('names a client that does not exist', async () => {
		open('?cliente=CM-NADIE0');
		await panel().findByText(/No existe «CM-NADIE0»/);
	});

	it('shows Origen del folio (button, ad, visits and demos) inside the client panel', async () => {
		open('?cliente=CM-AB12CD#origen-folio');
		await panel().findByRole('heading', { name: 'Gabriela Luna' });
		expect(await panel().findByText(/Cotizar por WhatsApp · Hero/)).toBeInTheDocument();
		expect(
			panel().getByText(/meta \/ cpc \/ xv-diciembre · anuncio de Meta/),
		).toBeInTheDocument();
		expect(panel().getByText(/3 · primera visita 24 h antes del contacto/)).toBeInTheDocument();
		expect(panel().getByText('XV Aurora')).toBeInTheDocument();
		window.location.hash = '';
	});
});

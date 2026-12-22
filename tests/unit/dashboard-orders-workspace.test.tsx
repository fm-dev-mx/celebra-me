import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import OrdersWorkspace from '@/components/dashboard/orders/OrdersWorkspace';
import { dashboardApi } from '@/lib/dashboard/api-client';
import { getActiveCampaign, getPackagePrice } from '@/data/promo-campaign.data';

jest.mock('@/lib/dashboard/api-client', () => ({
	dashboardApi: { get: jest.fn(), post: jest.fn() },
}));
jest.mock('@/components/dashboard/orders/OrderDetailPanel', () => ({
	__esModule: true,
	default: ({ orderId }: { orderId: string }) => <div>Pagos del pedido: {orderId}</div>,
}));
jest.mock('@/components/dashboard/commercial/InvitationDataPanel', () => ({
	__esModule: true,
	default: ({ orderId }: { orderId: string }) => <div>Datos de su invitación: {orderId}</div>,
}));
const customer = { id: 'customer-1', displayName: 'Cliente de prueba', phoneE164: '+526681234567' };
const order = {
	id: 'order-1',
	orderNumber: 'CMO-TEST',
	customerId: customer.id,
	eventType: 'xv',
	currency: 'MXN',
	totalAmount: 1000,
	amountPaid: 0,
	status: 'quoted',
};
const ok = (data: unknown) => ({ ok: true as const, status: 200, data: { data } });
const post = jest.mocked(dashboardApi.post);
const get = jest.mocked(dashboardApi.get);

beforeEach(() => {
	jest.clearAllMocks();
	get.mockResolvedValue(ok({ items: [], nextOffset: null }));
	post.mockImplementation(async (path) =>
		ok(
			path.endsWith('/customers')
				? { outcome: 'created', customer }
				: path.endsWith('/orders')
					? order
					: { order: { ...order, amountPaid: 1000, status: 'paid' } },
		),
	);
});
async function reachOrder() {
	fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: customer.displayName } });
	fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '6681234567' } });
	fireEvent.click(screen.getByText('Crear cliente y continuar'));
	await screen.findByText('Paso 2: Pedido');
	expect(screen.getByLabelText('Total (MXN)')).toHaveValue(
		getPackagePrice('completa', getActiveCampaign()),
	);
}
async function reachPayment() {
	await reachOrder();
	fireEvent.click(screen.getByText('Crear pedido y continuar'));
	await screen.findByText('Paso 3: Pago por transferencia');
}
test.each([1000, 250])(
	'creates customer, quoted order and first payment of %s without a suggested fraction',
	async (amount) => {
		render(<OrdersWorkspace />);
		await reachPayment();
		expect(screen.getByLabelText('Monto recibido (MXN)')).toHaveValue(1000);
		fireEvent.change(screen.getByLabelText('Monto recibido (MXN)'), {
			target: { value: String(amount) },
		});
		fireEvent.click(screen.getByText('Registrar anticipo'));
		await screen.findByText('Pago registrado');
		expect(post).toHaveBeenLastCalledWith(
			expect.stringContaining('/order-1/deposit-paid'),
			expect.objectContaining({
				amountPaid: amount,
				paidAt: expect.any(String),
				idempotencyKey: expect.any(String),
			}),
		);
		expect(post.mock.calls[1][1]).not.toHaveProperty('depositAmount');
		expect(screen.queryByText(/anticipo|50 %/i, { ignore: 'option' })).not.toBeInTheDocument();
	},
);
test.each(['server', 'network'])(
	'retries an uncertain %s payment with the exact request and no second order',
	async (failure) => {
		render(<OrdersWorkspace />);
		await reachPayment();
		if (failure === 'network') post.mockRejectedValueOnce(new TypeError('Error de conexión'));
		else
			post.mockResolvedValueOnce({
				ok: false,
				status: 503,
				code: 'service_unavailable',
				message: 'Servicio temporalmente no disponible',
			});
		fireEvent.click(screen.getByText('Registrar anticipo'));
		await screen.findByRole('alert');
		const first = post.mock.calls.at(-1);
		expect(screen.getByLabelText('Monto recibido (MXN)')).toBeDisabled();
		fireEvent.click(screen.getByText('Registrar anticipo'));
		await screen.findByText('Pago registrado');
		expect(post.mock.calls.at(-1)).toEqual(first);
		expect(post.mock.calls.filter(([path]) => path.endsWith('/orders'))).toHaveLength(1);
	},
);
test('confirms a new order without a payment and opens its invitation data', async () => {
	render(<OrdersWorkspace />);
	await reachPayment();
	post.mockResolvedValueOnce(
		ok({ order: { ...order, status: 'confirmed' }, leadCard: { status: 'failed' } }),
	);
	fireEvent.click(screen.getByText('Confirmar sin anticipo'));
	await screen.findByText('Pedido confirmado sin anticipo');
	expect(post).toHaveBeenLastCalledWith(expect.stringContaining('/order-1/confirm'), {});
	expect(screen.getByText(/CMO-TEST · Confirmado · Saldo pendiente/)).toBeInTheDocument();
	expect(screen.getByText('Datos de su invitación: order-1')).toBeInTheDocument();
	expect(screen.getByText('Reintentar')).toBeInTheDocument();
});

test('offers to confirm only quoted orders of the list', async () => {
	get.mockResolvedValue(
		ok({
			items: [order, { ...order, id: 'order-2', status: 'confirmed' }],
			nextOffset: null,
		}),
	);
	render(<OrdersWorkspace />);
	const buttons = await screen.findAllByText('Confirmar sin anticipo');
	expect(buttons).toHaveLength(1);
	fireEvent.click(buttons[0]);
	await waitFor(() =>
		expect(post).toHaveBeenCalledWith(expect.stringContaining('/order-1/confirm'), {}),
	);
	expect(screen.getByText('Paso 1: Cliente')).toBeInTheDocument();
});

test('searches a standalone customer and changes the server-side list filter', async () => {
	get.mockImplementation(async (path) =>
		ok(
			path.includes('/customers?')
				? [customer]
				: path.includes('/reconciliation?')
					? { byPhone: [], byEmail: [] }
					: { items: [], nextOffset: null },
		),
	);
	render(<OrdersWorkspace />);
	fireEvent.change(screen.getByLabelText('Teléfono, correo o código CM-'), {
		target: { value: '6681234567' },
	});
	fireEvent.click(screen.getByText('Buscar cliente'));
	fireEvent.click(await screen.findByText(/Cliente de prueba ·/));
	await screen.findByText('Paso 2: Pedido');
	fireEvent.change(screen.getByLabelText('Etapa del pedido'), { target: { value: 'draft' } });
	await waitFor(() => expect(get).toHaveBeenCalledWith(expect.stringContaining('stage=draft')));
	fireEvent.change(screen.getByLabelText('Saldo'), { target: { value: 'pending' } });
	fireEvent.change(screen.getByLabelText('Evento desde'), { target: { value: '2026-12-01' } });
	fireEvent.change(screen.getByLabelText('Evento hasta'), { target: { value: '2026-12-31' } });
	await waitFor(() =>
		expect(get).toHaveBeenCalledWith(
			expect.stringMatching(
				/stage=draft&eventFrom=2026-12-01&eventTo=2026-12-31&balance=pending/,
			),
		),
	);
});

test('offers every stage, including draft, confirmed and cancelled', async () => {
	render(<OrdersWorkspace />);
	await waitFor(() => expect(get).toHaveBeenCalled());
	const options = Array.from(
		(screen.getByLabelText('Etapa del pedido') as HTMLSelectElement).options,
	).map((option) => option.value);
	expect(options).toEqual(
		expect.arrayContaining(['draft', 'confirmed', 'cancelled', 'deposit_paid', 'paid']),
	);
});

test('opens an order detail with customer and event date', async () => {
	get.mockImplementation(async (path) =>
		ok(
			path.includes('/customers?')
				? customer
				: {
						items: [{ ...order, packageName: 'Esencial', eventDate: '2026-12-05' }],
						nextOffset: null,
					},
		),
	);
	render(<OrdersWorkspace />);
	fireEvent.click(await screen.findByText('Ver detalle y pagos'));
	expect(await screen.findByText(/Cliente: Cliente de prueba/)).toBeInTheDocument();
	expect(screen.getAllByText(/Fecha del evento/).length).toBeGreaterThan(0);
});

test('preselects the customer from the Comercial link', async () => {
	window.history.pushState({}, '', '/dashboard/pedidos?cliente=customer-1&lead=lead-9');
	get.mockImplementation(async (path) =>
		ok(path.includes('/customers?') ? customer : { items: [], nextOffset: null }),
	);
	render(<OrdersWorkspace />);
	await screen.findByText('Paso 2: Pedido');
	window.history.pushState({}, '', '/');
});

test('keeps the link lead for its own customer and drops it for another', async () => {
	window.history.pushState({}, '', '/dashboard/pedidos?cliente=customer-1&lead=lead-9');
	get.mockImplementation(async (path) =>
		ok(path.includes('/customers?') ? customer : { items: [], nextOffset: null }),
	);
	const other = { ...customer, id: 'customer-2', displayName: 'Otro cliente' };
	post.mockImplementation(async (path) =>
		ok(path.endsWith('/customers') ? { outcome: 'created', customer: other } : order),
	);
	render(<OrdersWorkspace />);
	await screen.findByText('Paso 2: Pedido');
	fireEvent.click(screen.getByText('Volver'));
	await reachOrder();
	fireEvent.click(screen.getByText('Crear pedido y continuar'));
	await screen.findByText('Paso 3: Pago por transferencia');
	const sent = post.mock.calls.find(([path]) => path.endsWith('/orders'))?.[1];
	expect(sent).toEqual(expect.objectContaining({ customerId: 'customer-2' }));
	expect(sent).not.toHaveProperty('leadId', 'lead-9');
	window.history.pushState({}, '', '/');
});

test('loads the authoritative customer for a CM code and preserves lead attribution', async () => {
	get.mockImplementation(async (path) =>
		ok(
			path.includes('/reconciliation?')
				? {
						byLeadCode: {
							id: 'lead-1',
							leadCode: 'CM-TEST',
							name: 'Prospecto',
							customerId: customer.id,
						},
					}
				: path.includes('/customers?')
					? customer
					: { items: [], nextOffset: null },
		),
	);
	render(<OrdersWorkspace />);
	fireEvent.change(screen.getByLabelText('Teléfono, correo o código CM-'), {
		target: { value: 'CM-TEST' },
	});
	fireEvent.click(screen.getByText('Buscar cliente'));
	fireEvent.click(await screen.findByText(/CM-TEST · Prospecto/));
	await screen.findByText('Paso 2: Pedido');
	expect(screen.getByText(`Cliente: ${customer.displayName}`)).toBeInTheDocument();
	fireEvent.click(screen.getByText('Crear pedido y continuar'));
	await screen.findByText('Paso 3: Pago por transferencia');
	expect(post).toHaveBeenCalledWith(
		expect.stringContaining('/orders'),
		expect.objectContaining({ customerId: customer.id, leadId: 'lead-1' }),
	);
});

test.each(['server', 'network'])(
	'retries %s order creation without changing its identity or payload',
	async (failure) => {
		render(<OrdersWorkspace />);
		await reachOrder();
		if (failure === 'network') post.mockRejectedValueOnce(new TypeError('Error de conexión'));
		else
			post.mockResolvedValueOnce({
				ok: false,
				status: 503,
				code: 'service_unavailable',
				message: 'Intente de nuevo.',
			});
		fireEvent.click(screen.getByText('Crear pedido y continuar'));
		await screen.findByRole('alert');
		const first = post.mock.calls.at(-1);
		expect(screen.getByLabelText('Total (MXN)')).toBeDisabled();
		expect(screen.getByText('Volver')).toBeDisabled();
		fireEvent.click(screen.getByText('Crear pedido y continuar'));
		await screen.findByText('Paso 3: Pago por transferencia');
		expect(post.mock.calls.at(-1)).toEqual(first);
	},
);

test.each([400, 409, 422])(
	'allows correcting a rejected %s order without replacing its retry key',
	async (status) => {
		render(<OrdersWorkspace />);
		await reachOrder();
		post.mockResolvedValueOnce({
			ok: false,
			status,
			code: 'validation_error',
			message: 'Revise los datos del pedido.',
		});
		fireEvent.click(screen.getByText('Crear pedido y continuar'));
		await screen.findByRole('alert');
		const first = post.mock.calls.at(-1)?.[1] as Record<string, unknown>;
		expect(screen.getByLabelText('Total (MXN)')).toBeEnabled();
		expect(screen.getByLabelText('Paquete')).toBeEnabled();
		expect(screen.getByText('Volver')).toBeEnabled();
		fireEvent.change(screen.getByLabelText('Total (MXN)'), { target: { value: '1250' } });
		fireEvent.click(screen.getByText('Crear pedido y continuar'));
		await screen.findByText('Paso 3: Pago por transferencia');
		expect(post.mock.calls.at(-1)?.[1]).toEqual({
			...first,
			packageId: 'completa',
			packageName: 'Invitación Completa',
			totalAmount: 1250,
		});
	},
);

test.each([400, 409, 422])(
	'allows correcting a rejected %s payment without creating another order',
	async (status) => {
		render(<OrdersWorkspace />);
		await reachPayment();
		post.mockResolvedValueOnce({
			ok: false,
			status,
			code: 'validation_error',
			message: 'Revise el pago.',
		});
		fireEvent.click(screen.getByText('Registrar anticipo'));
		await screen.findByRole('alert');
		const first = post.mock.calls.at(-1)?.[1] as Record<string, unknown>;
		expect(screen.getByLabelText('Monto recibido (MXN)')).toBeEnabled();
		expect(screen.getByLabelText('Fecha del pago')).toBeEnabled();
		fireEvent.change(screen.getByLabelText('Monto recibido (MXN)'), {
			target: { value: '250' },
		});
		fireEvent.change(screen.getByLabelText('Fecha del pago'), {
			target: { value: '2026-01-01' },
		});
		fireEvent.click(screen.getByText('Registrar anticipo'));
		await screen.findByText('Pago registrado');
		expect(post.mock.calls.at(-1)?.[1]).toEqual({
			...first,
			amountPaid: 250,
			paidAt: '2026-01-01T19:00:00.000Z',
		});
		expect(post.mock.calls.filter(([path]) => path.endsWith('/orders'))).toHaveLength(1);
	},
);

test('preserves focus through mount and initial reads, then focuses a user-triggered step', async () => {
	render(<button type="button">Menú del panel</button>);
	const menu = screen.getByText('Menú del panel');
	menu.focus();
	render(
		<StrictMode>
			<OrdersWorkspace />
		</StrictMode>,
	);
	expect(menu).toHaveFocus();
	await screen.findByText('No hay pedidos para este filtro.');
	expect(menu).toHaveFocus();
	await reachOrder();
	expect(screen.getByRole('heading', { name: 'Paso 2: Pedido' })).toHaveFocus();
});

test('shows invitation data controls for confirmed, deposit_paid and paid orders, but not quoted or cancelled', async () => {
	get.mockResolvedValue(
		ok({
			items: [
				{
					...order,
					id: 'o-confirmed',
					orderNumber: 'CMO-CONF',
					status: 'confirmed',
					amountPaid: 0,
				},
				{
					...order,
					id: 'o-deposit',
					orderNumber: 'CMO-DEP',
					status: 'deposit_paid',
					amountPaid: 500,
				},
				{
					...order,
					id: 'o-paid',
					orderNumber: 'CMO-PAID',
					status: 'paid',
					amountPaid: 1000,
				},
				{
					...order,
					id: 'o-quoted',
					orderNumber: 'CMO-QUOT',
					status: 'quoted',
					amountPaid: 0,
				},
				{
					...order,
					id: 'o-cancelled',
					orderNumber: 'CMO-CANC',
					status: 'cancelled',
					amountPaid: 0,
				},
			],
			nextOffset: null,
		}),
	);
	render(<OrdersWorkspace />);
	const buttons = await screen.findAllByRole('button', { name: 'Ver datos de invitación' });
	expect(buttons).toHaveLength(3);
	fireEvent.click(buttons[0]);
	expect(screen.getByText('Datos de su invitación: o-confirmed')).toBeInTheDocument();
});

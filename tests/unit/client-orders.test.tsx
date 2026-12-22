import { randomUUID } from 'node:crypto';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ClientsWorkspace from '@/components/dashboard/clients/ClientsWorkspace';
import {
	applyIdentity,
	contactKey,
	emptyOrderForm,
	orderFormFromDraft,
	validateOrderForm,
} from '@/components/dashboard/clients/order-form';
import { DESK_NOW, SalesDesk, type DeskAnswer } from '@tests/helpers/sales-desk';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/dashboard/api-client', () => {
	class DashboardApiClient {
		get = (path: string) => mockGet(path);
		post = (path: string, body: unknown) => mockPost(path, body);
	}
	return { DashboardApiClient, dashboardApi: new DashboardApiClient() };
});

const PAGE = '/dashboard/ventas/nueva';
const DRAFT = 'celebra:order-draft';
const TODAY = '2026-12-21';
const LOST_ANSWER = { ok: false, status: 500, code: 'internal_error', message: 'Failed to fetch' };

let desk: SalesDesk;

const reply = (answer: DeskAnswer) =>
	'data' in answer
		? { ok: true, status: 200, data: { data: answer.data } }
		: { ok: false, ...answer.error };

function open(query: string, userId = 'paco') {
	window.history.replaceState(null, '', PAGE + query);
	render(<ClientsWorkspace userId={userId} />);
}

const orderPanel = () => within(screen.getByRole('region', { name: 'Nuevo pedido' }));
const panel = () => within(screen.getByRole('region', { name: 'Cliente' }));
/** Waits for the client to take the place of the order form. */
const clientPanel = async () => within(await screen.findByRole('region', { name: 'Cliente' }));
const type = (label: string | RegExp, value: string) =>
	fireEvent.change(orderPanel().getByLabelText(label), { target: { value } });
const press = (name: string | RegExp) =>
	fireEvent.click(
		within(document.querySelector('.clients__detail')!).getByRole('button', { name }),
	);
const answerPaid = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

/** The form of a new person, ready to review except for what each test adds. */
async function fillNewPerson() {
	type('Folio o teléfono', '55 1234 5678');
	await screen.findByText(/es un cliente nuevo/);
	type('Nombre del cliente', 'Laura Ramírez');
	type('Precio', '899');
	answerPaid('Aún no');
}

async function saveOrder() {
	press('Revisar pedido');
	await screen.findByRole('heading', { name: 'Revise antes de guardar' });
	press('Guardar pedido');
}

beforeAll(() => {
	if (!globalThis.crypto.randomUUID)
		Object.defineProperty(globalThis.crypto, 'randomUUID', { value: randomUUID });
	Object.defineProperty(globalThis, 'CSS', {
		configurable: true,
		value: { escape: (value: string) => value },
	});
});

beforeEach(() => {
	jest.useFakeTimers({
		now: DESK_NOW,
		doNotFake: [
			'cancelAnimationFrame',
			'clearInterval',
			'clearTimeout',
			'nextTick',
			'queueMicrotask',
			'requestAnimationFrame',
			'setInterval',
			'setTimeout',
		],
	});
	jest.clearAllMocks();
	window.sessionStorage.clear();
	window.scrollTo = jest.fn();
	desk = new SalesDesk();
	mockGet.mockImplementation(async (path: string) => reply(desk.get(path)));
	mockPost.mockImplementation(async (path: string, body: unknown) =>
		reply(desk.post(path, body)),
	);
});
afterEach(() => jest.useRealTimers());

describe('order rules', () => {
	it.each([
		['cm-ab12cd', 'CM-AB12CD'],
		['+52 55 1234 5678', '5512345678'],
		['55 1234', null],
		['', null],
	])('reads the contact %j as %j', (contact, key) => expect(contactKey(contact)).toBe(key));

	it('asks whether it was paid, and never takes an ambiguous price', () => {
		const form = { ...emptyOrderForm(TODAY), customerName: 'Laura' };
		expect(validateOrderForm(form, TODAY)).toEqual({ payment: 'Indique si ya pagó.' });
		const errors = validateOrderForm(
			{ ...form, payment: 'full', chargedAmount: '1,89' },
			TODAY,
		);
		expect(Object.keys(errors)).toEqual(['chargedAmount']);
	});

	it('does not take a past sale without a price as fully paid', () =>
		expect(
			validateOrderForm(
				{
					...emptyOrderForm(TODAY),
					customerName: 'Laura',
					chargedAmount: '',
					isRetroactive: true,
					payment: 'full',
				},
				TODAY,
			),
		).toEqual({ chargedAmount: 'Escriba el precio para registrar el pago.' }));

	it('takes back only the days that were written, and the price of today', () => {
		const written = emptyOrderForm('2026-12-20');
		const draft = {
			userId: 'paco',
			client: null,
			idempotencyKey: 'key',
			isRetroactive: false,
			fields: { ...written, chargedAmount: '1' },
		};
		expect(orderFormFromDraft({ ...draft, edited: ['contact'] }, TODAY)).toMatchObject({
			quotedOn: TODAY,
			soldAt: TODAY,
			chargedAmount: emptyOrderForm(TODAY).chargedAmount,
		});
		expect(
			orderFormFromDraft(
				{ ...draft, edited: ['soldAt', 'quotedOn', 'chargedAmount'] },
				TODAY,
			),
		).toMatchObject({ quotedOn: '2026-12-20', soldAt: '2026-12-20', chargedAmount: '1' });
	});

	it('fills in and takes out a client without touching what was written', () => {
		const form = { ...emptyOrderForm(TODAY), customerName: 'Escrito a mano' };
		const filled = applyIdentity(form, { customerName: 'Ficha', customerEmail: 'a@b.mx' }, [
			'customerName',
		]);
		expect(filled).toMatchObject({ customerName: 'Escrito a mano', customerEmail: 'a@b.mx' });
		expect(applyIdentity(filled, {}, ['customerName'])).toEqual(form);
	});
});

describe('new order', () => {
	it('takes a prospect from no payment to paid without leaving the screen', async () => {
		open('?cliente=gaby');
		fireEvent.click(
			await (await clientPanel()).findByRole('link', { name: 'Registrar pedido' }),
		);
		expect(window.location.search).toBe('?cliente=gaby&pedido=nuevo');
		expect(orderPanel().getByRole('heading', { name: 'Nuevo pedido' })).toHaveFocus();

		await screen.findByText(/^Prospecto CM-AB12CD: Gabriela Luna/);
		expect(orderPanel().getByLabelText('Folio o teléfono')).toHaveValue('CM-AB12CD');
		expect(orderPanel().getByLabelText('Nombre del cliente')).toHaveValue('Gabriela Luna');
		for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
		press('Revisar pedido');
		expect(orderPanel().getByText('Indique si ya pagó.')).toBeInTheDocument();
		expect(screen.getByRole('radio', { name: 'Aún no' })).toHaveFocus();

		type('Precio', '1600');
		answerPaid('Aún no');
		press('Revisar pedido');
		const summary = await screen.findByRole('heading', { name: 'Revise antes de guardar' });
		expect(summary).toHaveFocus();
		expect(orderPanel().getByText('Ninguno. Queda debiendo $1,600.')).toBeInTheDocument();
		expect(desk.sales).toHaveLength(0);
		press('Guardar pedido');

		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(window.location.search).toBe('?cliente=CMO-20261221-0002');
		expect(desk.sales).toEqual([
			expect.objectContaining({
				leadCode: 'CM-AB12CD',
				chargedAmount: 1600,
				amountPaid: 0,
				eventType: 'boda',
				saleSource: 'meta_whatsapp',
			}),
		]);

		fireEvent.click(await (await clientPanel()).findByRole('link', { name: 'Registrar pago' }));
		const amount = panel().getByLabelText('Monto del pago');
		expect(amount).toHaveFocus();
		expect(amount).toHaveValue('1600');
		fireEvent.change(amount, { target: { value: '1601' } });
		press('Guardar pago');
		expect(amount).toHaveAccessibleDescription(/rebasa lo que falta por cobrar: \$1,600/);
		expect(desk.payments).toHaveLength(0);

		fireEvent.change(amount, { target: { value: '1600' } });
		press('Guardar pago');
		await (await clientPanel()).findByText('Pago de $1,600 registrado en CMO-20261221-0002.');
		expect(desk.payments).toMatchObject([{ amount: 1600, paidAt: TODAY }]);
		await waitFor(() => expect(window.location.search).not.toContain('pago'));
		await waitFor(() =>
			expect(panel().queryByRole('link', { name: 'Registrar pago' })).toBeNull(),
		);
	});

	it('records an early payment and says what is left', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		answerPaid('Una parte');
		type('¿Cuánto pagó?', '900');
		press('Revisar pedido');
		expect(orderPanel().getByLabelText('¿Cuánto pagó?')).toBeInvalid();
		type('¿Cuánto pagó?', '300');
		press('Revisar pedido');
		await screen.findByText('Se registran $300. Faltan $599.');
		press('Guardar pedido');
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(desk.sales[0]).toMatchObject({ customerPhone: '55 1234 5678', amountPaid: 300 });
	});

	it('finds an existing prospect by phone and closes its folio', async () => {
		open('?pedido=nuevo');
		type('Folio o teléfono', '668 123 4567');
		await screen.findByText(/^Prospecto CM-AB12CD/);
		answerPaid('Sí, todo');
		await saveOrder();
		await (await clientPanel()).findByText(/registrado\.$/);
		expect(desk.sales[0]).toMatchObject({ leadCode: 'CM-AB12CD' });
		expect(desk.rows.customers).toHaveLength(2);
	});

	it('refuses a folio that already has an order, next to the folio', async () => {
		desk.rows.orders[0].leadId = 'gaby';
		open('?pedido=nuevo');
		type('Folio o teléfono', 'CM-AB12CD');
		await screen.findByText('El folio CM-AB12CD ya tiene el pedido CMO-20261201-AAAA.');
		answerPaid('Aún no');
		press('Revisar pedido');
		expect(orderPanel().getByLabelText('Folio o teléfono')).toHaveFocus();
		expect(orderPanel().getByLabelText('Folio o teléfono')).toBeInvalid();
		expect(desk.sales).toHaveLength(0);
	});

	it('asks whose order it is when the phone and the email are of different people', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		desk.refuseNext = {
			status: 409,
			code: 'customer_conflict',
			message: 'Son de personas distintas.',
			details: {
				customers: [
					{ id: 'mariana', name: 'Mariana Torres', matchedBy: 'email' },
					{ id: 'beto', name: 'Beto Ruiz', matchedBy: 'phone' },
				],
			},
		};
		await saveOrder();
		await screen.findByText('Este teléfono es de Beto Ruiz.');
		expect(screen.getByText('Este correo es de Mariana Torres.')).toBeInTheDocument();
		expect(orderPanel().getByLabelText('Folio o teléfono')).toHaveFocus();

		press('Revisar pedido');
		expect(desk.sales).toHaveLength(1);
		answerPaid('Mariana Torres, tiene el correo');
		press('Revisar pedido');
		await screen.findByText('El pedido se agrega a la ficha de Mariana Torres.');
		press('Guardar pedido');
		await (await clientPanel()).findByText(/registrado\.$/);
		expect(desk.sales[1]).toMatchObject({ customerId: 'mariana' });
	});

	it.each([
		[
			'Mariana Torres, tiene el correo',
			'El pedido se agrega a la ficha de Mariana Torres.',
			{ customerId: 'mariana', leadCode: undefined },
		],
		[
			'Beto Ruiz, tiene el teléfono',
			'El pedido se agrega a la ficha de Beto Ruiz.',
			{ customerId: 'beto', leadCode: 'CM-AB12CD' },
		],
	])('closes the prospect of the phone only for its owner: %s', async (choice, text, sent) => {
		open('?pedido=nuevo');
		type('Folio o teléfono', '668 123 4567');
		await screen.findByText(/^Prospecto CM-AB12CD/);
		answerPaid('Aún no');
		desk.refuseNext = {
			status: 409,
			code: 'customer_conflict',
			message: 'Son de personas distintas.',
			details: {
				customers: [
					{ id: 'mariana', name: 'Mariana Torres', matchedBy: 'email' },
					{ id: 'beto', name: 'Beto Ruiz', matchedBy: 'phone' },
				],
			},
		};
		await saveOrder();
		await screen.findByText('Este teléfono es de Beto Ruiz.');
		answerPaid(choice);
		press('Revisar pedido');
		await screen.findByText(text);
		press('Guardar pedido');
		await waitFor(() => expect(desk.sales).toHaveLength(2));
		const { customerId, leadCode } = desk.sales[1];
		expect({ customerId, leadCode }).toEqual(sent);
	});

	it('explains a sold invitation next to its field', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		desk.refuseNext = {
			status: 409,
			code: 'invitation_already_sold',
			message: 'Esta invitación ya tiene la venta CMQ-0099.',
		};
		await saveOrder();
		await screen.findByText('Esta invitación ya tiene la venta CMQ-0099.');
		await waitFor(() =>
			expect(orderPanel().getByLabelText(/^Invitación ya creada/)).toBeInvalid(),
		);
	});

	it('saves once with two taps, and retries a lost answer with the same key', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		mockPost.mockImplementationOnce(async (path: string, body: unknown) => {
			desk.post(path, body);
			return LOST_ANSWER;
		});
		press('Revisar pedido');
		const save = await screen.findByRole('button', { name: 'Guardar pedido' });
		fireEvent.click(save);
		fireEvent.click(save);
		await screen.findByText(/no se duplicará/);
		expect(mockPost).toHaveBeenCalledTimes(1);

		press('Guardar pedido');
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(desk.sales[1].idempotencyKey).toBe(desk.sales[0].idempotencyKey);
		expect(desk.rows.orders).toHaveLength(2);
	});

	it('warns when an earlier attempt was saved without the last edits', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		mockPost.mockImplementationOnce(async (path: string, body: unknown) => {
			desk.post(path, body);
			return LOST_ANSWER;
		});
		await saveOrder();
		await screen.findByText(/no se duplicará/);
		press('Corregir');
		type('Nombre del cliente', 'Laura R.');
		await saveOrder();
		await (await clientPanel()).findByText(/Revise que tenga sus últimos cambios/);
	});

	it('keeps what was typed when the session ends, without the payment', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		answerPaid('Una parte');
		type('¿Cuánto pagó?', '777');
		const kept = window.sessionStorage.getItem(DRAFT)!;
		expect(kept).toContain('Laura Ramírez');
		expect(kept).not.toMatch(/777|partial|payment|amountPaid/);

		cleanup();
		open('?pedido=nuevo');
		await screen.findByText(/Aquí está lo que dejó sin guardar/);
		expect(orderPanel().getByLabelText('Nombre del cliente')).toHaveValue('Laura Ramírez');
		for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
		await screen.findByText(/es un cliente nuevo/);
		answerPaid('Aún no');
		await saveOrder();
		await (await clientPanel()).findByText(/registrado\.$/);
		expect(window.sessionStorage.getItem(DRAFT)).toBeNull();
	});

	it('never offers the draft to another person on the same tab', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		cleanup();
		open('?pedido=nuevo', 'someone-else');
		await screen.findByRole('heading', { name: 'Nuevo pedido' });
		expect(screen.queryByText(/Aquí está lo que dejó sin guardar/)).toBeNull();
		expect(orderPanel().getByLabelText('Nombre del cliente')).toHaveValue('');
	});

	it('forgets the draft on «Cancelar» and never offers it for another client', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		cleanup();
		open('?cliente=mariana&pedido=nuevo');
		await waitFor(() =>
			expect(orderPanel().getByLabelText('Nombre del cliente')).toHaveValue('Mariana Torres'),
		);
		cleanup();
		open('?pedido=nuevo');
		await screen.findByText(/Aquí está lo que dejó sin guardar/);
		press('Cancelar');
		expect(window.location.search).toBe('');
		expect(window.sessionStorage.getItem(DRAFT)).toBeNull();
	});
});

describe('payment of an order', () => {
	it('retries a lost answer with the same key and reads the balance again', async () => {
		open('?cliente=mariana&pago=order-1');
		expect(await (await clientPanel()).findByLabelText('Monto del pago')).toHaveValue('1000');
		mockPost.mockImplementationOnce(async (path: string, body: unknown) => {
			desk.post(path, body);
			return LOST_ANSWER;
		});
		press('Guardar pago');
		await (await clientPanel()).findByText(/el pago no se duplicará/);
		press('Guardar pago');
		await (await clientPanel()).findByText('Pago de $1,000 registrado en CMO-20261201-AAAA.');
		expect(desk.payments[1].idempotencyKey).toBe(desk.payments[0].idempotencyKey);
		expect(desk.rows.orders[0].amountPaid).toBe(1600);
	});

	it('shows the real balance when a payment of unknown result is cancelled', async () => {
		open('?cliente=mariana&pago=order-1');
		await (await clientPanel()).findByLabelText('Monto del pago');
		mockPost.mockImplementationOnce(async (path: string, body: unknown) => {
			desk.post(path, body);
			return LOST_ANSWER;
		});
		press('Guardar pago');
		await (await clientPanel()).findByText(/el pago no se duplicará/);
		press('Cancelar');
		await waitFor(() =>
			expect(panel().queryByRole('link', { name: 'Registrar pago' })).toBeNull(),
		);
		await (await clientPanel()).findByRole('link', { name: 'Marcar como pagada y entregar' });
	});

	it('reads the balance again when the payment of another order takes its place', async () => {
		desk.rows.orders.push({
			...desk.rows.orders[0],
			id: 'order-2',
			orderNumber: 'CMO-20261202-BBBB',
		});
		const goTo = (order: string) => {
			window.history.replaceState(null, '', `${PAGE}?cliente=mariana&pago=${order}`);
			fireEvent.popState(window);
		};
		open('?cliente=mariana&pago=order-1');
		await (await clientPanel()).findByLabelText('Monto del pago');
		mockPost.mockImplementationOnce(async (path: string, body: unknown) => {
			desk.post(path, body);
			return LOST_ANSWER;
		});
		press('Guardar pago');
		await (await clientPanel()).findByText(/el pago no se duplicará/);
		goTo('order-2');
		await screen.findByRole('form', { name: 'Registrar pago de CMO-20261202-BBBB' });
		goTo('order-1');
		await (await clientPanel()).findByText('Ese pedido ya no tiene nada por cobrar.');
	});

	it('shows what the server refuses next to the amount', async () => {
		open('?cliente=mariana&pago=order-1');
		const amount = await (await clientPanel()).findByLabelText('Monto del pago');
		desk.refuseNext = {
			status: 409,
			code: 'conflict',
			message: 'El pago rebasa el saldo de $400.',
		};
		press('Guardar pago');
		await waitFor(() =>
			expect(amount).toHaveAccessibleDescription('El pago rebasa el saldo de $400.'),
		);
		expect(amount).toHaveFocus();
	});

	it('says so when the order in the address owes nothing', async () => {
		Object.assign(desk.rows.orders[0], { status: 'paid', amountPaid: 1600 });
		open('?cliente=mariana&pago=order-1');
		await (await clientPanel()).findByText('Ese pedido ya no tiene nada por cobrar.');
	});
});

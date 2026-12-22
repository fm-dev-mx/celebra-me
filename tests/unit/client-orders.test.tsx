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
import {
	DESK_NOW,
	OTHER_REFERRAL_CODE,
	REFERRAL_CODE,
	SalesDesk,
	type DeskAnswer,
} from '@tests/helpers/sales-desk';

const mockGet = jest.fn();
const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('@/lib/dashboard/api-client', () => {
	class DashboardApiClient {
		get = (path: string) => mockGet(path);
		post = (path: string, body: unknown) => mockPost(path, body);
		patch = (path: string, body: unknown) => mockPatch(path, body);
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
const panelButton = (name: string | RegExp) =>
	within(document.querySelector('.clients__detail')!).getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(panelButton(name));
const answerPaid = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));

/** jsdom does not open a disclosure from its title. */
function expand(title: string) {
	const details = screen.getByText(title).closest('details')!;
	details.open = true;
	fireEvent(details, new Event('toggle'));
}
const loseAnswer = (mock: jest.Mock, save: (path: string, body: unknown) => unknown) =>
	mock.mockImplementationOnce(async (path: string, body: unknown) => {
		save(path, body);
		return LOST_ANSWER;
	});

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
	mockPatch.mockImplementation(async (path: string, body: unknown) =>
		reply(desk.patch(path, body)),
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

	it('does not give the folio it was opened from, nor its code, to the owner of the email', async () => {
		desk.referral = { name: 'Ana Soto', code: OTHER_REFERRAL_CODE };
		open('?cliente=gaby&pedido=nuevo');
		await waitFor(() =>
			expect(orderPanel().getByLabelText('Folio o teléfono')).toHaveValue('CM-AB12CD'),
		);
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
		await screen.findByText('Este correo es de Mariana Torres.');
		answerPaid('Mariana Torres, tiene el correo');
		await saveOrder();
		await waitFor(() => expect(desk.sales).toHaveLength(2));
		expect(desk.sales[0]).toMatchObject({
			leadCode: 'CM-AB12CD',
			referralCode: OTHER_REFERRAL_CODE,
		});
		expect(desk.sales[1]).toMatchObject({ customerId: 'mariana' });
		expect(desk.sales[1].leadCode).toBeUndefined();
		expect(desk.sales[1].referralCode).toBeUndefined();
	});

	it('registers a recommended client, and explains a code nobody has', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		type('Precio', '1000');
		expand('Más opciones');
		type(/^Código de recomendación/, 'nadie1');
		await saveOrder();
		await waitFor(() =>
			expect(orderPanel().getByLabelText(/^Código de recomendación/)).toBeInvalid(),
		);
		expect(
			orderPanel().getByText('Ningún cliente tiene ese código de recomendación.'),
		).toBeInTheDocument();

		type(/^Código de recomendación/, 'mariana24');
		press('Revisar pedido');
		await screen.findByText('Ninguno. Al guardar verá cuánto queda debiendo.');
		press('Guardar pedido');
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(desk.sales[1]).toMatchObject({ referralCode: 'MARIANA24', amountPaid: 0 });
		expect(await (await clientPanel()).findAllByText('$900.00')).not.toHaveLength(0);
	});

	describe('a client who came from a link', () => {
		const code = () => orderPanel().getByLabelText(/^Código de recomendación/);

		beforeEach(async () => {
			desk.referral = { name: 'Mariana Torres', code: REFERRAL_CODE };
			open('?cliente=gaby&pedido=nuevo');
			await screen.findByText(/^Prospecto CM-AB12CD/);
			type('Precio', '1000');
			answerPaid('Aún no');
		});

		it('has the code in sight and says who receives the credit', async () => {
			expect(code()).toHaveValue(REFERRAL_CODE);
			expect(code().closest('details')).toBeNull();
			expect(code()).toHaveAccessibleDescription(
				/^Recomendó: Mariana Torres \(MARIANA24\)\. .*Mariana Torres recibe \$200/,
			);
			press('Revisar pedido');
			await screen.findByText(/El saldo de \$200 es para Mariana Torres\./);
			press('Guardar pedido');
			await (await clientPanel()).findByText(/registrado\.$/);
			expect(desk.sales[0]).toMatchObject({ referralCode: REFERRAL_CODE });
		});

		it('sends the code that replaces it, and can bring the first one back', async () => {
			type(/^Código de recomendación/, 'beto24');
			expect(code()).toHaveAccessibleDescription(/para su dueño y no para Mariana Torres/);
			press('Usar MARIANA24');
			expect(code()).toHaveValue(REFERRAL_CODE);
			type(/^Código de recomendación/, 'beto24');
			press('Revisar pedido');
			await screen.findByText(/es para el dueño de ese código\./);
			press('Guardar pedido');
			await (await clientPanel()).findByText(/registrado\.$/);
			expect(desk.sales[0]).toMatchObject({ referralCode: OTHER_REFERRAL_CODE });
		});

		it('says that nobody is rewarded when the code is taken out', async () => {
			type(/^Código de recomendación/, '');
			press('Revisar pedido');
			await screen.findByText('Sin código: no hay descuento ni saldo para Mariana Torres.');
			press('Guardar pedido');
			await (await clientPanel()).findByText(/registrado\.$/);
			expect(desk.sales[0]).toMatchObject({ referralCode: '' });
		});

		it('still rewards nobody when the draft comes back without who recommended', async () => {
			type(/^Código de recomendación/, '');
			cleanup();
			desk.referral = null;
			open('?cliente=gaby&pedido=nuevo');
			await screen.findByText(/Aquí está lo que dejó sin guardar/);
			await screen.findByText(/^Prospecto CM-AB12CD/);
			answerPaid('Aún no');
			await saveOrder();
			await (await clientPanel()).findByText(/registrado\.$/);
			expect(desk.sales[0]).toMatchObject({ referralCode: '' });
		});

		it('drops the code with the client it came from', async () => {
			type('Folio o teléfono', '55 1234 5678');
			await screen.findByText(/es un cliente nuevo/);
			expand('Más opciones');
			await screen.findByRole('option', { name: 'XV de Renata' });
			expect(code()).toHaveValue('');
		});
	});

	it('saves a quote, and confirms it when the client accepts', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		expand('Más opciones');
		fireEvent.click(screen.getByRole('checkbox', { name: /saldo a favor/ }));
		fireEvent.click(screen.getByRole('checkbox', { name: /^Es una cotización/ }));
		const credit = screen.getByRole('checkbox', { name: /no se usa en una cotización/ });
		expect(credit).toBeDisabled();
		expect(credit).not.toBeChecked();
		type(/^Fecha del evento/, '2027-05-01');
		await saveOrder();
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(desk.sales[0]).toMatchObject({ isQuote: true, eventDate: '2027-05-01' });
		expect(desk.sales[0]).not.toHaveProperty('applyReferrerCredit');

		const [confirm] = panel().getAllByRole('link', { name: 'Confirmar pedido' });
		fireEvent.click(confirm);
		await screen.findByRole('form', { name: /^Confirmar CMO/ });
		// Another tab changed the price: the amount on screen is not the one being accepted.
		desk.touch('order-2', { totalAmount: 950 });
		press('Confirmar pedido');
		await (await clientPanel()).findByText(/cambió en otra pestaña y no se guardó nada/);
		expect(desk.rows.orders[1].status).toBe('quoted');
		await screen.findByRole('form', { name: /^Confirmar CMO/ });
		press('Confirmar pedido');
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 confirmado por $950.');
		expect(desk.rows.orders[1].status).toBe('confirmed');
		await (await clientPanel()).findByRole('link', { name: 'Registrar pago' });
	});

	it('registers a past sale that was cancelled, with nothing to collect', async () => {
		open('?pedido=nuevo');
		await fillNewPerson();
		expand('Más opciones');
		fireEvent.click(screen.getByRole('checkbox', { name: /^Es una venta pasada/ }));
		type('Fecha de la venta', '2026-10-15');
		type(/^Si esa venta se canceló/, 'Cambió de fecha');
		await saveOrder();
		await (await clientPanel()).findByText('Pedido CMO-20261221-0002 registrado.');
		expect(desk.sales[0]).toMatchObject({
			isRetroactive: true,
			soldAt: '2026-10-15',
			cancelReason: 'Cambió de fecha',
			amountPaid: 0,
		});
		await waitFor(() => expect(panel().getByText('Falta')).toBeInTheDocument());
		expect(panel().queryByRole('link', { name: 'Registrar pago' })).toBeNull();
	});

	it('opens from an invitation with its data, and only when it is not sold', async () => {
		open('?pedido=nuevo&invitacion=invitation-2');
		await waitFor(() =>
			expect(orderPanel().getByLabelText('Nombre del cliente')).toHaveValue('Renata Solís'),
		);
		type('Precio', '899');
		answerPaid('Aún no');
		await saveOrder();
		await waitFor(() => expect(desk.sales[0]).toMatchObject({ invitationId: 'invitation-2' }));

		cleanup();
		open('?pedido=nuevo&invitacion=invitation-1');
		await screen.findByText('Esa invitación ya tiene el pedido CMO-20261201-AAAA.');
		expect(screen.getByRole('link', { name: 'Abrir el pedido' })).toHaveAttribute(
			'href',
			`${PAGE}?cliente=CMO-20261201-AAAA`,
		);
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

	it('reads the balance again when Back was pressed before the answer was lost', async () => {
		open('?cliente=mariana&pago=order-1');
		await (await clientPanel()).findByLabelText('Monto del pago');
		let lose = () => {};
		mockPost.mockImplementationOnce(
			(path: string, body: unknown) =>
				new Promise((resolve) => {
					lose = () => {
						desk.post(path, body);
						resolve(LOST_ANSWER);
					};
				}),
		);
		press('Guardar pago');
		window.history.replaceState(null, '', `${PAGE}?cliente=mariana`);
		fireEvent.popState(window);
		await (await clientPanel()).findByRole('link', { name: 'Registrar pago' });
		lose();
		await (await clientPanel()).findByRole('link', { name: 'Marcar como pagada y entregar' });
		expect(panel().queryByRole('link', { name: 'Registrar pago' })).toBeNull();
	});

	it('takes no payment of an order that changed in another tab', async () => {
		open('?cliente=mariana&pago=order-1');
		await (await clientPanel()).findByLabelText('Monto del pago');
		desk.touch('order-1', { amountPaid: 1200 });
		press('Guardar pago');
		await (await clientPanel()).findByText(/cambió en otra pestaña y no se guardó nada/);
		expect(desk.rows.orders[0].amountPaid).toBe(1200);
		expect(await (await clientPanel()).findByLabelText('Monto del pago')).toHaveValue('400');
		press('Guardar pago');
		await (await clientPanel()).findByText('Pago de $400 registrado en CMO-20261201-AAAA.');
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

describe('changes to an order', () => {
	const ORDER = 'CMO-20261201-AAAA';
	const SEEN = '2026-12-05T18:00:00.000Z';
	const openWork = async (kind: string) => {
		open(`?cliente=mariana&${kind}=order-1`);
		return within(await screen.findByRole('form', { name: new RegExp(ORDER) }));
	};
	const write = (label: string | RegExp, value: string) =>
		fireEvent.change(panel().getByLabelText(label), { target: { value } });

	/** Each change, filled in and one tap away from being saved. */
	const READY: Record<string, () => Promise<string>> = {
		editar: async () => {
			(await openWork('editar')).getByLabelText('Nombre del cliente');
			write('Nombre del cliente', 'Mariana T.');
			return 'Guardar cambios';
		},
		precio: async () => {
			await openWork('precio');
			write('Precio correcto', '1000');
			write('Motivo', 'Descuento pactado');
			return 'Corregir precio';
		},
		cancelar: async () => {
			await openWork('cancelar');
			write('Motivo', 'Ya no hará fiesta');
			write('¿Cuánto se le devuelve?', '200');
			press('Revisar cancelación');
			return 'Sí, cancelar el pedido';
		},
	};

	it('offers every change of an order from its card', async () => {
		open('?cliente=mariana');
		await (await clientPanel()).findByText('Más acciones');
		expand('Más acciones');
		const hrefs = ['Datos de la invitación', 'Editar', 'Cancelar pedido'].map((name) =>
			panel().getByRole('link', { name }).getAttribute('href'),
		);
		expect(hrefs).toEqual(
			['datos', 'editar', 'cancelar'].map(
				(kind) => `${PAGE}?cliente=mariana&${kind}=order-1`,
			),
		);
		expect(panel().getByRole('link', { name: 'Abrir la invitación' })).toHaveAttribute(
			'href',
			'/dashboard/invitaciones/invitation-1',
		);
		fireEvent.click(panel().getByRole('link', { name: 'Editar' }));
		await screen.findByRole('form', { name: `Editar ${ORDER}` });
	});

	it('edits only what was changed', async () => {
		await openWork('editar');
		press('Guardar cambios');
		expect(panel().getByLabelText('Nombre del cliente')).toHaveAccessibleDescription(
			'No ha cambiado nada todavía.',
		);
		write('Nombre del cliente', 'Mariana Torres Ruiz');
		write(/^Fecha del evento/, '2027-03-06');
		press('Guardar cambios');
		await (await clientPanel()).findByText(`Pedido ${ORDER} actualizado.`);
		expect(desk.changes).toEqual([
			{
				orderId: 'order-1',
				action: 'edit',
				customerName: 'Mariana Torres Ruiz',
				eventDate: '2027-03-06',
				expectedUpdatedAt: SEEN,
			},
		]);
		await (await clientPanel()).findByRole('heading', { name: 'Mariana Torres Ruiz' });
	});

	it('shows a sold invitation next to its field', async () => {
		await READY.editar();
		desk.refuseNext = {
			status: 409,
			code: 'invitation_already_sold',
			message: 'Esta invitación ya tiene la venta CMQ-0099.',
		};
		press('Guardar cambios');
		await waitFor(() =>
			expect(panel().getByLabelText(/^Invitación ya creada/)).toHaveAccessibleDescription(
				/ya tiene la venta CMQ-0099/,
			),
		);
	});

	it('lowers the price with its reason, and never raises it', async () => {
		await openWork('precio');
		write('Precio correcto', '1700');
		press('Corregir precio');
		expect(panel().getByLabelText('Precio correcto')).toHaveAccessibleDescription(/solo baja/);
		expect(panel().getByLabelText('Motivo')).toHaveAccessibleDescription(/Escriba el motivo/);
		write('Precio correcto', '1000');
		write('Motivo', 'Descuento pactado');
		press('Corregir precio');
		await (await clientPanel()).findByText(`El precio de ${ORDER} quedó en $1,000.`);
		expect(desk.changes).toEqual([
			{
				orderId: 'order-1',
				action: 'correct-price',
				newTotal: 1000,
				reason: 'Descuento pactado',
				courtesy: false,
				expectedUpdatedAt: SEEN,
			},
		]);
	});

	it('gives an order for free', async () => {
		await openWork('precio');
		fireEvent.click(panel().getByRole('checkbox', { name: /^Cortesía/ }));
		write('Motivo', 'Regalo de boda');
		press('Marcar como cortesía');
		await (await clientPanel()).findByText(/quedó como cortesía, sin costo/);
		expect(desk.changes[0]).toMatchObject({ newTotal: 0, courtesy: true });
	});

	it('cancels with the refund, after a yes with the name and the amount in sight', async () => {
		await openWork('cancelar');
		write('Motivo', 'Ya no hará fiesta');
		press('Revisar cancelación');
		const refund = panel().getByLabelText('¿Cuánto se le devuelve?');
		expect(refund).toHaveAccessibleDescription(/escriba 0/);
		expect(refund).toHaveFocus();
		write('¿Cuánto se le devuelve?', '601');
		press('Revisar cancelación');
		expect(refund).toHaveAccessibleDescription(/más de lo pagado: \$600/);
		write('¿Cuánto se le devuelve?', '200');
		press('Revisar cancelación');
		const question = panel().getByText(/^¿Cancelar el pedido/);
		expect(question).toHaveTextContent(/de Mariana Torres por \$1,600\?/);
		expect(question).toHaveTextContent('Pagó $600 y se le devuelven $200.');
		expect(question).toHaveFocus();
		expect(desk.changes).toHaveLength(0);
		press('Corregir');
		expect(panel().getByLabelText('Motivo')).toHaveFocus();
		press('Revisar cancelación');

		press('Sí, cancelar el pedido');
		await (await clientPanel()).findByText(`Pedido ${ORDER} cancelado. Se devolvieron $200.`);
		expect(desk.changes).toEqual([
			{
				orderId: 'order-1',
				action: 'cancel',
				reason: 'Ya no hará fiesta',
				refundedAmount: 200,
				expectedUpdatedAt: SEEN,
			},
		]);
		await (await clientPanel()).findByText(/Ya no hará fiesta · se devolvieron \$200/);
		expect(panel().queryByRole('link', { name: 'Registrar pago' })).toBeNull();
		expect(panel().getByText('Falta').nextElementSibling).toHaveTextContent('$0');
	});

	it('says which referral credit cancelling takes back', async () => {
		desk.rows.orders[0].referrerCreditAwarded = 200;
		await openWork('cancelar');
		write('Motivo', 'Ya no hará fiesta');
		write('¿Cuánto se le devuelve?', '0');
		press('Revisar cancelación');
		expect(panel().getByText(/^¿Cancelar el pedido/)).toHaveTextContent(
			'Se retira el saldo a favor de $200 que este pedido dio a quien recomendó; lo que ya haya usado no se le cobra.',
		);
	});

	it('takes a test order off the screen without calling it an error', async () => {
		await openWork('prueba');
		write('Motivo', 'Prueba interna');
		press('Marcar como prueba');
		await (await clientPanel()).findByText(/quedó como prueba: ya no cuenta/);
		expect(desk.changes[0]).toMatchObject({ action: 'mark-test', reason: 'Prueba interna' });
		await waitFor(() => expect(window.location.search).not.toContain('prueba'));
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it.each(Object.keys(READY))('does not overwrite a change of another tab: %s', async (kind) => {
		const save = await READY[kind]();
		desk.touch('order-1', { totalAmount: 1500 });
		press(save);
		await (await clientPanel()).findByText(/cambió en otra pestaña y no se guardó nada/);
		expect(await (await clientPanel()).findAllByText('$1,500.00')).not.toHaveLength(0);
		expect(desk.rows.orders[0]).toMatchObject({ status: 'deposit_paid', totalAmount: 1500 });

		// What is on screen is the order as it is now, so the same change can be made again.
		cleanup();
		press(await READY[kind]());
		await waitFor(() => expect(desk.changes).toHaveLength(2));
		await waitFor(() => expect(window.location.search).not.toContain(kind));
	});

	it.each(Object.keys(READY))('saves once with two taps: %s', async (kind) => {
		const save = panelButton(await READY[kind]());
		fireEvent.click(save);
		fireEvent.click(save);
		await waitFor(() => expect(window.location.search).not.toContain(kind));
		expect(desk.changes).toHaveLength(1);
	});

	it.each(Object.keys(READY))('reads the order again after a lost answer: %s', async (kind) => {
		const save = await READY[kind]();
		const [mock, send] =
			kind === 'editar'
				? ([mockPatch, desk.patch.bind(desk)] as const)
				: ([mockPost, desk.post.bind(desk)] as const);
		loseAnswer(mock, send);
		press(save);
		await (await clientPanel()).findByText(/Revise cómo quedó el pedido antes de intentar/);
		if (kind === 'cancelar')
			await (await clientPanel()).findByText('Ese pedido ya no admite ese cambio.');
		expect(desk.changes).toHaveLength(1);
	});

	it('asks for the data and shows the link in place', async () => {
		open('?cliente=mariana&datos=order-1');
		await (await clientPanel()).findByRole('button', { name: 'Generar enlace' });
		press('Cerrar');
		await waitFor(() => expect(window.location.search).toBe('?cliente=mariana'));
	});
});

describe('records and tools', () => {
	it('changes the stage of a folio and shows where it came from', async () => {
		open('?cliente=gaby');
		await (await clientPanel()).findByText(/^Ficha CM-AB12CD/);
		expand('Ficha CM-AB12CD: etapa, fechas y origen');
		await (await clientPanel()).findByText('Identificadores de clic');
		expect(panel().getByText(/anuncio A07/)).toBeInTheDocument();
		expect(panel().getByLabelText('Valor del paquete (MXN)')).toHaveValue(1899);
		fireEvent.click(panel().getByRole('radio', { name: 'Lead calificado' }));
		press('Guardar etapa');
		await (await clientPanel()).findByText('CM-AB12CD: Lead calificado.');
		expect(desk.rows.leads[0].stage).toBe('qualified');
	});

	it('withdraws the ads permission of every folio of the client', async () => {
		open('?cliente=gaby');
		await (await clientPanel()).findByText('Permiso para anuncios');
		expand('Permiso para anuncios');
		loseAnswer(mockPost, () => undefined);
		press('Retirar permiso de anuncios');
		expect(await (await clientPanel()).findByRole('alert')).toHaveTextContent(
			'Failed to fetch',
		);
		mockPost.mockResolvedValueOnce({ ok: true, status: 200, data: { data: { leads: 1 } } });
		press('Retirar permiso de anuncios');
		await screen.findByText('Permiso de anuncios retirado.');
		expect(mockPost).toHaveBeenLastCalledWith('/api/dashboard/commercial/consent-withdrawals', {
			leadCodes: ['CM-AB12CD'],
		});
	});

	it('shows the referral code and credit of a client', async () => {
		open('?cliente=mariana');
		await (await clientPanel()).findByText('Recomendaciones y saldo a favor');
		expand('Recomendaciones y saldo a favor');
		expect(await (await clientPanel()).findAllByText(/MARIANA24/)).not.toHaveLength(0);
		expect(panel().getByText(/Saldo a favor: \$200/)).toBeInTheDocument();
	});

	it('opens the data to review on its order', async () => {
		desk.inbox = [
			{
				orderId: 'order-1',
				orderNumber: 'CMO-20261201-AAAA',
				customerId: 'mariana',
				customerName: 'Mariana Torres',
				customerPhoneE164: null,
				celebrantNames: 'Mariana y Diego',
				lastSavedAt: null,
				firstReview: true,
			},
		];
		open('');
		await screen.findByText('Mariana y Diego');
		fireEvent.click(screen.getByRole('button', { name: /CMO-20261201-AAAA.*Nuevos/ }));
		expect(window.location.search).toBe('?cliente=CMO-20261201-AAAA&datos=order-1');
		await (await clientPanel()).findByRole('button', { name: 'Generar enlace' });
	});

	it('loads each tool when it is opened', async () => {
		desk.reminders = [
			{
				id: 'gaby',
				leadCode: 'CM-AB12CD',
				name: 'Gabriela Luna',
				customerId: null,
				lastActivityAt: DESK_NOW.toISOString(),
				canRemind: true,
			},
		];
		open('');
		const tools = within(await screen.findByRole('region', { name: 'Herramientas' }));
		const asked = (part: string) =>
			mockGet.mock.calls.some(([path]) => String(path).includes(part));
		expect(asked('quote-reminders') || asked('lead-ad-codes')).toBe(false);

		expand('Resumen del mes');
		await tools.findByText('Aún no hay ventas para resumir.');
		expand('Próximos eventos y etapas');
		const events = within(await tools.findByRole('list', { name: 'Próximos eventos' }));
		expect(events.getByRole('link', { name: 'CMO-20261201-AAAA' })).toHaveAttribute(
			'href',
			`${PAGE}?cliente=CMO-20261201-AAAA`,
		);
		fireEvent.change(tools.getByLabelText('Hasta (opcional)'), {
			target: { value: '2027-03-01' },
		});
		await waitFor(() => expect(asked('eventTo=2027-03-01')).toBe(true));
		expand('Cotizaciones sin respuesta');
		await tools.findByRole('button', { name: 'Enviar recordatorio' });
		expand('Prospectos y códigos de anuncios');
		await tools.findByText('Nueva ficha desde un chat');
		expand('Importar ventas pasadas');
		expect(document.querySelector('.past-sales input[type="file"]')).not.toBeNull();
		expand('Archivo de clientes para Meta');
		expect(tools.getByRole('link', { name: 'Descargar archivo (CSV)' })).toHaveAttribute(
			'href',
			'/api/dashboard/commercial/customers?export=meta-csv',
		);
		expand('Vistas anteriores');
		expect(tools.getByRole('link', { name: 'Fichas' })).toHaveAttribute(
			'href',
			'/dashboard/fichas',
		);
	});

	it('offers to try again when a tool cannot be loaded', async () => {
		open('');
		await screen.findByRole('region', { name: 'Herramientas' });
		mockGet.mockResolvedValueOnce(LOST_ANSWER);
		expand('Resumen del mes');
		fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
		await screen.findByText('Aún no hay ventas para resumir.');
	});
});

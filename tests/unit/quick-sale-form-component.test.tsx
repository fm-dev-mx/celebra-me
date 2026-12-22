import { randomUUID } from 'node:crypto';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import QuickSaleActions from '@/components/dashboard/sales/QuickSaleActions';
import QuickSaleForm from '@/components/dashboard/sales/QuickSaleForm';
import { dashboardApi } from '@/lib/dashboard/api-client';
import type { QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';

const TODAY = '2026-12-21';

type PostResult = Awaited<ReturnType<typeof dashboardApi.post>>;

const saved = (extra: object = {}): PostResult => ({
	ok: true,
	status: 201,
	data: { data: { orderId: 'o1', orderNumber: 'CM-1', ...extra } },
});
const lost: PostResult = {
	ok: false,
	status: 503,
	code: 'http_error',
	message: 'Sin respuesta',
};

let post: jest.SpyInstance;

beforeAll(() => {
	if (!globalThis.crypto.randomUUID)
		Object.defineProperty(globalThis.crypto, 'randomUUID', { value: randomUUID });
});
beforeEach(() => {
	post = jest.spyOn(dashboardApi, 'post');
});
afterEach(() => jest.restoreAllMocks());

function sentBody(call: number): Record<string, unknown> {
	return post.mock.calls[call][1] as Record<string, unknown>;
}

describe('QuickSaleForm', () => {
	const onSaved = jest.fn();
	const save = () => fireEvent.click(screen.getByRole('button', { name: 'Registrar venta' }));
	const type = (label: string | RegExp, value: string) =>
		fireEvent.change(screen.getByLabelText(label), { target: { value } });

	beforeEach(() => {
		onSaved.mockReset();
		render(
			<QuickSaleForm
				today={TODAY}
				invitations={[]}
				initialInvitationId={null}
				onSaved={onSaved}
			/>,
		);
		type('Nombre del cliente', 'Ana Pérez');
		type('Origen', 'meta_whatsapp');
	});

	it('shows the current price and takes the price of the day the client wrote', () => {
		expect(screen.getByLabelText(/^Precio cobrado/)).toHaveValue('999');
		expect(screen.getByRole('button', { name: 'Precio vigente $999' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);

		type(/Día en que escribió el cliente/, '2026-12-15');
		expect(screen.getByLabelText(/^Precio cobrado/)).toHaveValue('899');
		expect(screen.getByRole('button', { name: 'Precio de ese día $899' })).toBeVisible();

		fireEvent.click(screen.getByRole('button', { name: 'Precio regular $2,299' }));
		expect(screen.getByLabelText(/^Precio cobrado/)).toHaveValue('2299');
	});

	it('keeps the same key after a lost answer, even when a field is edited', async () => {
		post.mockResolvedValueOnce(lost).mockResolvedValueOnce(saved({ replayed: true }));
		save();
		await screen.findByRole('alert');
		type('Nombre del cliente', 'Ana Pérez López');
		save();
		await waitFor(() => expect(onSaved).toHaveBeenCalled());

		expect(sentBody(1).idempotencyKey).toBe(sentBody(0).idempotencyKey);
		expect(onSaved.mock.calls[0][0]).toMatch(/CM-1 ya había quedado guardada/);
	});

	it('reports an unchanged retry as an ordinary sale', async () => {
		post.mockResolvedValueOnce(lost).mockResolvedValueOnce(saved({ replayed: true }));
		save();
		await screen.findByRole('alert');
		save();
		await waitFor(() =>
			expect(onSaved).toHaveBeenCalledWith('Venta CM-1 registrada.', {
				orderId: 'o1',
				leadCard: undefined,
			}),
		);
	});

	describe('with a folio', () => {
		const folio = () => screen.getByLabelText(/^Folio/);
		const found = (lead: object = {}) => ({
			ok: true as const,
			status: 200,
			data: {
				data: {
					leadCode: 'CM-AB12CD',
					name: 'Ana Pérez',
					origin: 'Llegó por meta / xv',
					saleSource: 'meta_whatsapp',
					createdAt: null,
					...lead,
				},
			},
		});
		let get: jest.SpyInstance;

		beforeEach(() => {
			get = jest.spyOn(dashboardApi, 'get').mockResolvedValue(found());
			type('Origen', '');
		});

		it('shows whose card it is, fills the origin and sends the folio', async () => {
			post.mockResolvedValueOnce(
				saved({ leadCard: { status: 'moved', stage: 'order_confirmed' } }),
			);
			type(/^Folio/, 'cm-ab12cd');
			await screen.findByText('Ficha de Ana Pérez. Llegó por meta / xv.');
			expect(get).toHaveBeenCalledWith(expect.stringContaining('view=lead&folio=CM-AB12CD'));
			expect(screen.getByLabelText('Origen')).toHaveValue('meta_whatsapp');

			save();
			await waitFor(() =>
				expect(onSaved).toHaveBeenCalledWith('Venta CM-1 registrada.', {
					orderId: 'o1',
					leadCard: { status: 'moved', stage: 'order_confirmed' },
				}),
			);
			expect(sentBody(0).leadCode).toBe('CM-AB12CD');
		});

		it('never replaces an origin the person chose', async () => {
			type('Origen', 'other');
			type(/^Folio/, 'CM-AB12CD');
			await screen.findByText(/^Ficha de Ana Pérez/);
			expect(screen.getByLabelText('Origen')).toHaveValue('other');
		});

		it('replaces the origin another folio had filled in', async () => {
			type(/^Folio/, 'CM-AB12CD');
			await screen.findByText(/^Ficha de Ana Pérez/);
			get.mockResolvedValueOnce(found({ name: 'Beto Ruiz', saleSource: 'referral' }));
			type(/^Folio/, 'CM-ZZ99ZZ');
			await screen.findByText(/^Ficha de Beto Ruiz/);
			expect(screen.getByLabelText('Origen')).toHaveValue('referral');
		});

		it('explains a malformed folio next to the field and sends nothing', () => {
			type(/^Folio/, 'CM-12');
			fireEvent.blur(folio());
			expect(screen.getByText(/El folio lleva CM- y 6 letras/)).toBeVisible();
			expect(folio()).toHaveAttribute('aria-invalid', 'true');
			save();
			expect(get).not.toHaveBeenCalled();
			expect(post).not.toHaveBeenCalled();
		});

		it('shows the refusal of the search next to the field', async () => {
			get.mockResolvedValueOnce({
				ok: false,
				status: 404,
				code: 'lead_code_rejected',
				message: 'No existe el folio CM-AB12CD.',
			});
			type(/^Folio/, 'CM-AB12CD');
			expect(await screen.findByText('No existe el folio CM-AB12CD.')).toBeVisible();
		});

		it('shows the refusal of the save next to the field and keeps the data', async () => {
			get.mockResolvedValueOnce(lost);
			type('Origen', 'other');
			type(/^Folio/, 'CM-AB12CD');
			await screen.findByText(/No se pudo buscar el folio ahora/);
			post.mockResolvedValueOnce({
				ok: false,
				status: 409,
				code: 'lead_code_rejected',
				message: 'El folio CM-AB12CD ya está en la venta CMQ-0007.',
			});
			save();
			expect(await screen.findByText(/ya está en la venta CMQ-0007/)).toBeVisible();
			expect(folio()).toHaveAttribute('aria-invalid', 'true');
			expect(screen.getByLabelText('Nombre del cliente')).toHaveValue('Ana Pérez');
			expect(onSaved).not.toHaveBeenCalled();
		});
	});

	it('asks whose sale it is when the email and the phone disagree', async () => {
		post.mockResolvedValueOnce({
			ok: false,
			status: 409,
			code: 'customer_conflict',
			message: 'El correo es de Ana Pérez y el WhatsApp es de Beto Ruiz.',
			details: {
				customers: [
					{ id: 'c1', name: 'Ana Pérez', matchedBy: 'email' },
					{ id: 'c2', name: 'Beto Ruiz', matchedBy: 'phone' },
				],
			},
		}).mockResolvedValueOnce(saved());
		save();
		const choice = await screen.findByRole('group', { name: '¿De quién es la venta?' });

		save();
		expect(post).toHaveBeenCalledTimes(1);

		fireEvent.click(within(choice).getByLabelText(/Beto Ruiz/));
		save();
		await waitFor(() => expect(onSaved).toHaveBeenCalled());
		expect(sentBody(0)).not.toHaveProperty('customerId', expect.anything());
		expect(sentBody(1).customerId).toBe('c2');
	});

	it('forgets the choice when the contact changes', async () => {
		post.mockResolvedValueOnce({
			ok: false,
			status: 409,
			code: 'customer_conflict',
			message: 'El correo es de Ana Pérez y el WhatsApp es de Beto Ruiz.',
			details: { customers: [{ id: 'c1', name: 'Ana Pérez', matchedBy: 'email' }] },
		});
		save();
		await screen.findByRole('group', { name: '¿De quién es la venta?' });
		type('Correo (opcional)', '');
		type('WhatsApp (opcional)', '6681112233');
		expect(screen.queryByRole('group', { name: '¿De quién es la venta?' })).toBeNull();
	});
});

describe('QuickSaleActions payment', () => {
	const sale = {
		id: 'o1',
		orderNumber: 'CM-1',
		status: 'confirmed',
		totalAmount: 1000,
		amountPaid: 0,
	} as QuickSaleRecord;

	it('keeps the payment key until the server says that payment is saved', async () => {
		post.mockResolvedValueOnce(lost)
			.mockResolvedValueOnce({ ok: false, status: 429, message: 'Espere un minuto.' })
			.mockResolvedValueOnce({
				ok: false,
				status: 409,
				code: 'payment_already_saved',
				message: 'Ya se guardó $1,000.',
			})
			.mockResolvedValueOnce(saved());
		const onDone = jest.fn();
		render(
			<QuickSaleActions
				sale={sale}
				panel="payment"
				today={TODAY}
				onDone={onDone}
				onClose={jest.fn()}
			/>,
		);
		const submit = () =>
			fireEvent.click(screen.getByRole('button', { name: 'Registrar pago' }));
		submit();
		await screen.findByText(/problema de conexión/);
		fireEvent.change(screen.getByLabelText('Monto del pago'), { target: { value: '500' } });
		submit();
		await screen.findByText('Espere un minuto.');
		submit();
		await screen.findByText('Ya se guardó $1,000.');
		submit();
		await waitFor(() => expect(onDone).toHaveBeenCalled());

		const keys = [0, 1, 2, 3].map((call) => sentBody(call).idempotencyKey);
		expect(keys[1]).toBe(keys[0]);
		expect(keys[2]).toBe(keys[0]);
		expect(keys[3]).not.toBe(keys[0]);
	});
});

describe('QuickSaleActions cancel', () => {
	const sale = {
		id: 'o1',
		orderNumber: 'CM-1',
		status: 'confirmed',
		totalAmount: 1000,
		amountPaid: 0,
	} as QuickSaleRecord;

	function renderCancel(referrerCreditAwarded: number) {
		render(
			<QuickSaleActions
				sale={{ ...sale, referrerCreditAwarded }}
				panel="cancel"
				today={TODAY}
				onDone={jest.fn()}
				onClose={jest.fn()}
			/>,
		);
	}

	it('warns that the referral credit is taken back and nothing spent is charged', () => {
		renderCancel(200);
		const notice = screen.getByText(/Se retira el saldo a favor de/);
		expect(notice).toHaveTextContent('$200');
		expect(notice).toHaveTextContent('Lo que ya haya usado no se le cobra.');
	});

	it('says nothing about credit when the sale gave none', () => {
		renderCancel(0);
		expect(screen.queryByText(/saldo a favor/i)).toBeNull();
	});
});

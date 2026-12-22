/**
 * @jest-environment node
 */
jest.mock('@/lib/server/supabase', () => {
	class SupabaseHttpError extends Error {
		constructor(
			public readonly status: number,
			public readonly body: string,
			public readonly code: string | null,
		) {
			super(`Supabase error (${status})`);
			this.name = 'SupabaseHttpError';
		}
	}
	return { supabaseRestRequest: jest.fn(), SupabaseHttpError };
});
jest.mock('@/lib/commercial/customer.service', () => ({
	createCommercialCustomer: jest.fn(),
	findContactConflict: jest.fn(),
}));
jest.mock('@/lib/commercial/customer.repository', () => ({
	findCommercialCustomerById: jest.fn(),
	findCommercialCustomerByReferralCode: jest.fn(),
	findCommercialLeadByCode: jest.fn(),
	updateCommercialCustomerAttributes: jest.fn(),
}));
jest.mock('@/lib/commercial/lead-card-sync.service', () => ({
	findLiveSaleForLead: jest.fn(),
	skipLeadEventsOfTestSale: jest.fn(),
	syncLeadCardFromOrder: jest.fn(),
}));
jest.mock('@/lib/commercial/orders.service', () => ({
	confirmCommercialOrder: jest.fn(),
	createCommercialSalesOrder: jest.fn(),
	markCommercialOrderDepositPaid: jest.fn(),
	registerCommercialOrderPayment: jest.fn(),
}));
jest.mock('@/lib/commercial/orders.repository', () => ({
	findSalesOrderByIdempotencyKey: jest.fn(),
}));
jest.mock('@/lib/intake/repositories/invitation.repository', () => ({
	findInvitationById: jest.fn(),
}));

import { supabaseRestRequest, SupabaseHttpError } from '@/lib/server/supabase';
import { createCommercialCustomer, findContactConflict } from '@/lib/commercial/customer.service';
import {
	findCommercialCustomerById,
	findCommercialCustomerByReferralCode,
	findCommercialLeadByCode,
	updateCommercialCustomerAttributes,
} from '@/lib/commercial/customer.repository';
import {
	findLiveSaleForLead,
	skipLeadEventsOfTestSale,
	syncLeadCardFromOrder,
} from '@/lib/commercial/lead-card-sync.service';
import {
	confirmCommercialOrder,
	createCommercialSalesOrder,
	markCommercialOrderDepositPaid,
	registerCommercialOrderPayment,
} from '@/lib/commercial/orders.service';
import { findSalesOrderByIdempotencyKey } from '@/lib/commercial/orders.repository';
import { findInvitationById } from '@/lib/intake/repositories/invitation.repository';
import { ApiError } from '@/lib/rsvp/core/errors';
import {
	addQuickSalePayment,
	cancelQuickSale,
	confirmQuickSale,
	correctQuickSalePrice,
	listInvitationsForSale,
	listQuickSales,
	markQuickSaleAsTest,
	registerQuickSale,
	saleDateToTimestamp,
	todayInCommercialZone,
	updateQuickSale,
	type RegisterQuickSaleInput,
} from '@/lib/commercial/quick-sale/quick-sale.service';

const rest = jest.mocked(supabaseRestRequest);
const mockCustomer = jest.mocked(createCommercialCustomer);
const mockFindCustomer = jest.mocked(findCommercialCustomerById);
const mockCreateOrder = jest.mocked(createCommercialSalesOrder);
const mockDeposit = jest.mocked(markCommercialOrderDepositPaid);
const mockPayment = jest.mocked(registerCommercialOrderPayment);
const mockFindInvitation = jest.mocked(findInvitationById);
const mockFindByKey = jest.mocked(findSalesOrderByIdempotencyKey);
const mockSyncCard = jest.mocked(syncLeadCardFromOrder);
const mockFindLead = jest.mocked(findCommercialLeadByCode);
const leadCard = { status: 'moved', stage: 'order_confirmed' } as const;

const ORDER_ID = '8f14e45f-ceea-4672-9a3d-1b2c3d4e5f60';
const INV_ID = '3b9d3c1e-1d2f-4a6b-8c7d-9e0f1a2b3c4d';
const KEY = '0b9d3c1e-1d2f-4a6b-8c7d-9e0f1a2b3c4d';
const context = { actorId: 'admin-id' };

function baseInput(overrides: Partial<RegisterQuickSaleInput> = {}): RegisterQuickSaleInput {
	return {
		customerName: 'Ana Pérez',
		eventType: 'xv',
		packageId: 'esencial',
		chargedAmount: 1899,
		amountPaid: 1899,
		soldAt: '2026-11-20',
		isRetroactive: false,
		idempotencyKey: KEY,
		...overrides,
	};
}

function editableRow(overrides: Record<string, unknown> = {}) {
	return {
		id: ORDER_ID,
		status: 'confirmed',
		total_amount: 1500,
		discount_amount: 399,
		amount_paid: 0,
		is_past_sale: false,
		package_id: 'esencial',
		...overrides,
	};
}

function lastPatchBody(): Record<string, unknown> {
	const call = rest.mock.calls.find(([arg]) => arg.method === 'PATCH');
	return (call?.[0] as { body: Record<string, unknown> }).body;
}

async function expectApiError(promise: Promise<unknown>, status: number): Promise<void> {
	await expect(promise).rejects.toMatchObject({ status });
	await expect(promise).rejects.toBeInstanceOf(ApiError);
}

beforeEach(() => {
	jest.resetAllMocks();
	mockCustomer.mockResolvedValue({ outcome: 'created', customer: { id: 'cust-1' } } as never);
	mockCreateOrder.mockResolvedValue({
		id: ORDER_ID,
		orderNumber: 'CM-1',
		amountPaid: 0,
	} as never);
	mockDeposit.mockResolvedValue(undefined as never);
	mockFindInvitation.mockResolvedValue({ id: INV_ID } as never);
	mockFindByKey.mockResolvedValue(null);
	mockSyncCard.mockResolvedValue(leadCard);
	jest.mocked(findLiveSaleForLead).mockResolvedValue(null);
	jest.mocked(skipLeadEventsOfTestSale).mockResolvedValue(undefined);
	mockFindCustomer.mockResolvedValue({ id: 'cust-first', displayName: 'Ana Pérez' } as never);
	rest.mockImplementation((async (arg: { method?: string }) =>
		arg.method === 'PATCH' ? [{ id: ORDER_ID }] : undefined) as never);
});

describe('saleDateToTimestamp', () => {
	it('refuses a day after today in business time (UTC-7)', () => {
		const now = new Date('2026-11-29T06:30:00.000Z'); // 28 Nov, 23:30 in business time
		expect(todayInCommercialZone(now)).toBe('2026-11-28');
		expect(() => saleDateToTimestamp('2026-11-29', now)).toThrow(ApiError);
	});

	it('never places today later than now', () => {
		const now = new Date('2026-11-29T08:00:00.000Z'); // 29 Nov, 01:00 in business time
		expect(saleDateToTimestamp('2026-11-29', now)).toBe('2026-11-29T08:00:00.000Z');
		expect(saleDateToTimestamp('2026-11-28', now)).toBe('2026-11-28T12:00:00.000Z');
	});

	it('pins the calendar day at noon UTC', () => {
		expect(saleDateToTimestamp('2026-11-20')).toBe('2026-11-20T12:00:00.000Z');
	});
});

describe('registerQuickSale', () => {
	it('records a full-price sale without an invitation and its first payment', async () => {
		const result = await registerQuickSale(baseInput(), context);
		expect(result).toEqual({ orderId: ORDER_ID, orderNumber: 'CM-1', leadCard });
		expect(mockFindInvitation).not.toHaveBeenCalled();
		expect(mockCreateOrder).toHaveBeenCalledWith(
			expect.objectContaining({
				customerId: 'cust-1',
				status: 'confirmed',
				packageId: 'esencial',
				totalAmount: 1899,
				discountAmount: 0,
				invitationId: undefined,
				createdBy: 'admin-id',
				idempotencyKey: KEY,
				soldAt: '2026-11-20T12:00:00.000Z',
				saleSource: 'unknown',
			}),
			undefined,
		);
		expect(mockDeposit).toHaveBeenCalledWith(
			expect.objectContaining({
				orderId: ORDER_ID,
				amountPaid: 1899,
				idempotencyKey: `${KEY}:payment`,
			}),
			undefined,
		);
	});

	it('records a partial payment and keeps the sale open', async () => {
		await registerQuickSale(baseInput({ amountPaid: 500 }), context);
		expect(mockDeposit).toHaveBeenCalledWith(
			expect.objectContaining({ amountPaid: 500 }),
			undefined,
		);
	});

	it('does not record a payment when nothing was paid', async () => {
		await registerQuickSale(baseInput({ amountPaid: 0 }), context);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('does not repeat the payment when an idempotent replay returns a paid order', async () => {
		mockCreateOrder.mockResolvedValue({
			id: ORDER_ID,
			orderNumber: 'CM-1',
			amountPaid: 1899,
		} as never);
		await registerQuickSale(baseInput(), context);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('records the discount when a catalog package is charged below list', async () => {
		await registerQuickSale(baseInput({ chargedAmount: 1500, amountPaid: 1500 }), context);
		expect(mockCreateOrder).toHaveBeenCalledWith(
			expect.objectContaining({ totalAmount: 1899, discountAmount: 399 }),
			undefined,
		);
	});

	it('records no discount for an off-catalog price', async () => {
		await registerQuickSale(
			baseInput({ packageId: 'custom', chargedAmount: 2400, amountPaid: 1000 }),
			context,
		);
		const arg = mockCreateOrder.mock.calls[0][0];
		expect(arg).toMatchObject({
			packageName: 'Otro precio',
			totalAmount: 2400,
			discountAmount: 0,
		});
		expect(arg.packageId).toBeUndefined();
	});

	it('defaults an unknown origin to «unknown»', async () => {
		await registerQuickSale(baseInput({ saleSource: undefined }), context);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ saleSource: 'unknown' });
	});

	it('passes a known origin through', async () => {
		await registerQuickSale(baseInput({ saleSource: 'meta_whatsapp' }), context);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ saleSource: 'meta_whatsapp' });
	});

	it('accepts a retroactive sale with no known price and lets the order skip pricing', async () => {
		await registerQuickSale(
			baseInput({
				packageId: 'custom',
				isRetroactive: true,
				chargedAmount: 0,
				amountPaid: 0,
			}),
			context,
		);
		const arg = mockCreateOrder.mock.calls[0][0];
		expect(arg).toMatchObject({
			isPastSale: true,
			allowUnknownPrice: true,
			totalAmount: 0,
			discountAmount: undefined,
		});
		expect(mockCustomer).toHaveBeenCalledWith(expect.objectContaining({ isPastClient: true }));
	});

	it('registers a past sale as cancelled with no payment', async () => {
		rest.mockResolvedValueOnce({ skippedEvents: 0 } as never);
		await registerQuickSale(
			baseInput({ isRetroactive: true, amountPaid: 0, cancelReason: ' Nunca pagó ' }),
			context,
		);
		expect(mockDeposit).not.toHaveBeenCalled();
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				pathWithQuery: 'rpc/cancel_commercial_sales_order',
				body: expect.objectContaining({
					p_order_id: ORDER_ID,
					p_reason: 'Nunca pagó',
					p_refunded_amount: 0,
				}),
			}),
		);
	});

	it.each([
		['a sale that is not past', { isRetroactive: false, amountPaid: 0 }],
		['a cancelled sale with a payment', { isRetroactive: true, amountPaid: 500 }],
		['a reason too short', { isRetroactive: true, amountPaid: 0, cancelReason: 'x' }],
	])('refuses to register %s as cancelled', async (_label, overrides) => {
		await expectApiError(
			registerQuickSale(baseInput({ cancelReason: 'Nunca pagó', ...overrides }), context),
			400,
		);
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	describe('when the email and the phone belong to different customers', () => {
		const matches = [
			{ id: 'cust-email', displayName: 'Ana Pérez', email: 'ana@example.com' },
			{ id: 'cust-phone', displayName: 'Beto Ruiz', phoneE164: '+526681112233' },
		];
		beforeEach(() => {
			mockCustomer.mockResolvedValue({ outcome: 'conflict', matches } as never);
		});

		it('asks whose sale it is and records nothing', async () => {
			const promise = registerQuickSale(baseInput(), context);
			await expectApiError(promise, 409);
			await expect(promise).rejects.toMatchObject({
				code: 'customer_conflict',
				message: expect.stringMatching(/Ana Pérez.*Beto Ruiz/),
				details: {
					customers: [
						{ id: 'cust-email', name: 'Ana Pérez', matchedBy: 'email' },
						{ id: 'cust-phone', name: 'Beto Ruiz', matchedBy: 'phone' },
					],
				},
			});
			expect(mockCreateOrder).not.toHaveBeenCalled();
		});

		it('records the sale for the chosen customer', async () => {
			await registerQuickSale(baseInput({ customerId: 'cust-phone' }), context);
			expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ customerId: 'cust-phone' });
		});

		it('asks again when the chosen customer is neither of them', async () => {
			await expectApiError(
				registerQuickSale(baseInput({ customerId: 'someone-else' }), context),
				409,
			);
			expect(mockCreateOrder).not.toHaveBeenCalled();
		});
	});

	describe('when the same attempt is sent again', () => {
		const saved = {
			id: ORDER_ID,
			orderNumber: 'CM-1',
			customerId: 'cust-first',
			status: 'paid',
			totalAmount: 1899,
			amountPaid: 1899,
		};

		it('returns the sale already saved without creating another customer', async () => {
			mockFindByKey.mockResolvedValue(saved as never);
			await expect(registerQuickSale(baseInput(), context)).resolves.toEqual({
				orderId: ORDER_ID,
				orderNumber: 'CM-1',
				replayed: true,
				leadCard,
			});
			expect(mockCustomer).not.toHaveBeenCalled();
			expect(mockCreateOrder).not.toHaveBeenCalled();
			expect(mockDeposit).not.toHaveBeenCalled();
		});

		it('records the first payment the interrupted attempt left out', async () => {
			mockFindByKey.mockResolvedValue({
				...saved,
				status: 'confirmed',
				amountPaid: 0,
			} as never);
			await registerQuickSale(baseInput({ amountPaid: 500 }), context);
			expect(mockDeposit).toHaveBeenCalledWith(
				expect.objectContaining({
					orderId: ORDER_ID,
					amountPaid: 500,
					idempotencyKey: `${KEY}:payment`,
				}),
				undefined,
			);
		});

		it('refuses to complete a saved sale whose price is another', async () => {
			mockFindByKey.mockResolvedValue({
				...saved,
				status: 'confirmed',
				totalAmount: 999,
				amountPaid: 0,
			} as never);
			const promise = registerQuickSale(baseInput(), context);
			await expectApiError(promise, 409);
			await expect(promise).rejects.toThrow('CM-1');
			await expect(promise).rejects.toThrow('si vuelve a guardar aquí, se crea otro pedido');
			expect(mockDeposit).not.toHaveBeenCalled();
		});

		it('refuses to record the payment on the sale of another customer', async () => {
			mockFindByKey.mockResolvedValue({
				...saved,
				status: 'confirmed',
				amountPaid: 0,
			} as never);
			const promise = registerQuickSale(baseInput({ customerName: 'Beto Ruiz' }), context);
			await expectApiError(promise, 409);
			await expect(promise).rejects.toMatchObject({ code: 'sale_already_saved' });
			expect(mockDeposit).not.toHaveBeenCalled();
		});

		describe('with a namesake', () => {
			const PHONE = '+526681112233';
			const EMAIL = 'ana@example.com';
			const unpaid = { ...saved, status: 'confirmed', amountPaid: 0 };

			function savedCustomer(contact: { email?: string | null; phoneE164?: string | null }) {
				mockFindByKey.mockResolvedValue(unpaid as never);
				mockFindCustomer.mockResolvedValue({
					id: 'cust-first',
					displayName: 'Ana Pérez',
					...contact,
				} as never);
			}

			it.each([
				['phone', { phoneE164: PHONE }, { customerPhone: '668 999 8877' }],
				['email', { email: EMAIL }, { customerEmail: 'otra@example.com' }],
			])('refuses the payment when the %s is another', async (_kind, contact, attempt) => {
				savedCustomer(contact);
				const promise = registerQuickSale(baseInput(attempt), context);
				await expectApiError(promise, 409);
				await expect(promise).rejects.toMatchObject({ code: 'sale_already_saved' });
				expect(mockDeposit).not.toHaveBeenCalled();
			});

			it('refuses the cancellation when the phone is another', async () => {
				savedCustomer({ phoneE164: PHONE });
				await expectApiError(
					registerQuickSale(
						baseInput({
							customerPhone: '668 999 8877',
							isRetroactive: true,
							amountPaid: 0,
							cancelReason: 'Cambió de planes',
						}),
						context,
					),
					409,
				);
				expect(rest).not.toHaveBeenCalled();
			});

			it.each([
				['the same phone', { phoneE164: PHONE }, { customerPhone: '668 111 2233' }],
				['the same email', { email: 'Ana@Example.com' }, { customerEmail: EMAIL }],
				// The first attempt matched the customer by phone and never touched the email.
				[
					'the same phone and another email',
					{ phoneE164: PHONE, email: EMAIL },
					{ customerPhone: '668 111 2233', customerEmail: 'otra@example.com' },
				],
				[
					'a phone that was never stored',
					{ email: EMAIL },
					{ customerPhone: '6681112233' },
				],
				['no contact', { phoneE164: PHONE, email: EMAIL }, {}],
			])('completes the payment with %s', async (_case, contact, attempt) => {
				savedCustomer(contact);
				await registerQuickSale(baseInput(attempt), context);
				expect(mockDeposit).toHaveBeenCalledTimes(1);
			});
		});

		it('refuses to cancel a paid sale whose price is another', async () => {
			mockFindByKey.mockResolvedValue(saved as never);
			await expectApiError(
				registerQuickSale(
					baseInput({
						isRetroactive: true,
						chargedAmount: 999,
						amountPaid: 0,
						cancelReason: 'Cambió de planes',
					}),
					context,
				),
				409,
			);
			expect(rest).not.toHaveBeenCalled();
		});

		it('completes the payment when the name was corrected but the phone is the same', async () => {
			mockFindCustomer.mockResolvedValue({
				id: 'cust-first',
				displayName: 'Ana Peres',
				phoneE164: '+526681112233',
			} as never);
			mockFindByKey.mockResolvedValue({
				...saved,
				status: 'confirmed',
				amountPaid: 0,
			} as never);
			await registerQuickSale(baseInput({ customerPhone: '668 111 2233' }), context);
			expect(mockDeposit).toHaveBeenCalled();
		});

		it('does not charge a saved sale that was cancelled since', async () => {
			mockFindByKey.mockResolvedValue({
				...saved,
				status: 'cancelled',
				amountPaid: 0,
			} as never);
			await registerQuickSale(baseInput(), context);
			expect(mockDeposit).not.toHaveBeenCalled();
		});

		it.each(['paid', 'cancelled'])(
			'never answers with the %s sale of another customer',
			async (status) => {
				mockFindByKey.mockResolvedValue({ ...saved, status } as never);
				const promise = registerQuickSale(
					baseInput({ customerName: 'Luis Vega', amountPaid: 0 }),
					context,
				);
				await expect(promise).rejects.toMatchObject({
					status: 409,
					code: 'sale_already_saved',
				});
			},
		);

		it('returns the winner when both requests run at once', async () => {
			mockFindByKey.mockResolvedValueOnce(null).mockResolvedValueOnce(saved as never);
			mockCreateOrder.mockRejectedValueOnce(
				new ApiError(409, 'conflict', 'La solicitud ya se usó.'),
			);
			await expect(registerQuickSale(baseInput(), context)).resolves.toMatchObject({
				orderNumber: 'CM-1',
				replayed: true,
			});
		});
	});

	it('links an available invitation', async () => {
		rest.mockResolvedValueOnce([] as never);
		await registerQuickSale(baseInput({ invitationId: INV_ID }), context);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ invitationId: INV_ID });
	});

	it('rejects a sale for an invitation that does not exist', async () => {
		mockFindInvitation.mockResolvedValue(null);
		await expectApiError(registerQuickSale(baseInput({ invitationId: INV_ID }), context), 404);
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	it('maps a lost race for the same invitation to 409', async () => {
		rest.mockResolvedValueOnce([] as never);
		mockCreateOrder.mockRejectedValueOnce(
			new Error(
				'Supabase error (409): {"code":"23505","message":"duplicate key value violates unique constraint \\"sales_orders_invitation_id_key\\"","details":"Key (invitation_id)=(x) already exists."}',
			),
		);
		await expect(
			registerQuickSale(baseInput({ invitationId: INV_ID }), context),
		).rejects.toMatchObject({ status: 409, code: 'invitation_already_sold' });
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('rejects a sale dated after today', async () => {
		await expectApiError(registerQuickSale(baseInput({ soldAt: '2999-01-01' }), context), 400);
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	it('rejects a second sale for an invitation that already has one (409)', async () => {
		rest.mockResolvedValueOnce([
			{ id: 'other-order', order_number: 'CM-9', idempotency_key: 'another-key' },
		] as never);
		const promise = registerQuickSale(baseInput({ invitationId: INV_ID }), context);
		await expectApiError(promise, 409);
		await expect(promise).rejects.toThrow('CM-9');
		await expect(promise).rejects.toMatchObject({ code: 'invitation_already_sold' });
		expect(mockCustomer).not.toHaveBeenCalled();
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	it('lets an idempotent replay through for the invitation it already sold', async () => {
		rest.mockResolvedValueOnce([
			{ id: ORDER_ID, order_number: 'CM-1', idempotency_key: KEY },
		] as never);
		mockCreateOrder.mockResolvedValue({
			id: ORDER_ID,
			orderNumber: 'CM-1',
			amountPaid: 1899,
		} as never);
		await expect(
			registerQuickSale(baseInput({ invitationId: INV_ID }), context),
		).resolves.toEqual({ orderId: ORDER_ID, orderNumber: 'CM-1', leadCard });
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it.each([
		['an unknown package', { packageId: 'nope' }],
		['a zero price on a normal sale', { chargedAmount: 0, amountPaid: 0 }],
		['a negative paid amount', { amountPaid: -1 }],
		['a negative price on a retroactive sale', { isRetroactive: true, chargedAmount: -5 }],
		['paying more than the price', { chargedAmount: 1000, amountPaid: 1001 }],
		['an unknown origin value', { saleSource: 'tv' as never }],
	])('rejects %s', async (_label, overrides) => {
		await expectApiError(registerQuickSale(baseInput(overrides), context), 400);
		expect(mockCustomer).not.toHaveBeenCalled();
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});
});

describe('registerQuickSale of a quote or a recommended client', () => {
	const mockReferrer = jest.mocked(findCommercialCustomerByReferralCode);

	it('saves a quote with its event day and nothing paid', async () => {
		await registerQuickSale(
			baseInput({ isQuote: true, eventDate: '2027-04-10', amountPaid: 0 }),
			context,
		);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({
			status: 'quoted',
			eventDate: '2027-04-10',
		});
		// Without a sale day, the summary counts it on the day it is confirmed.
		expect(mockCreateOrder.mock.calls[0][0].soldAt).toBeUndefined();
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('leaves the friend discount to the order service, over the price charged', async () => {
		mockReferrer.mockResolvedValue({ id: 'referrer' } as never);
		await registerQuickSale(
			baseInput({ chargedAmount: 1500, amountPaid: 0, referralCode: 'amiga24' }),
			context,
		);
		const order = mockCreateOrder.mock.calls[0][0];
		expect(order).toMatchObject({
			totalAmount: 1500,
			referralCodeUsed: 'amiga24',
			applyReferralDiscount: true,
			applyReferrerCredit: false,
		});
		expect(mockReferrer).toHaveBeenCalledWith('AMIGA24');
		expect(order.discountAmount).toBeUndefined();
	});

	it('uses only the credit when no code was written', async () => {
		await registerQuickSale(baseInput({ amountPaid: 0, applyReferrerCredit: true }), context);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({
			applyReferralDiscount: false,
			applyReferrerCredit: true,
		});
	});

	it('tells a code that was taken out from a form that never asked for one', async () => {
		await registerQuickSale(baseInput({ referralCode: '' }), context);
		await registerQuickSale(baseInput(), context);
		expect(mockCreateOrder.mock.calls[0][0].referralCodeUsed).toBe('');
		expect(mockCreateOrder.mock.calls[1][0].referralCodeUsed).toBeUndefined();
	});

	it('refuses the code of the client who is buying', async () => {
		mockReferrer.mockResolvedValue({ id: 'cust-1' } as never);
		await expect(
			registerQuickSale(baseInput({ amountPaid: 0, referralCode: 'ANA24' }), context),
		).rejects.toMatchObject({ status: 400, code: 'referral_code_not_found' });
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	it('refuses a code nobody has before writing anything', async () => {
		mockReferrer.mockResolvedValue(null as never);
		await expect(
			registerQuickSale(baseInput({ amountPaid: 0, referralCode: 'NADIE' }), context),
		).rejects.toMatchObject({ status: 400, code: 'referral_code_not_found' });
		expect(mockCustomer).not.toHaveBeenCalled();
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});

	it.each([
		['a quote with a payment', { isQuote: true }],
		['a reward with a payment', { applyReferrerCredit: true }],
		[
			'a quote that spends the credit',
			{ isQuote: true, applyReferrerCredit: true, amountPaid: 0 },
		],
		['a past quote', { isQuote: true, isRetroactive: true, amountPaid: 0 }],
	])('refuses %s', async (_case, overrides) => {
		await expectApiError(registerQuickSale(baseInput(overrides), context), 400);
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});
});

describe('a sale changed in another tab', () => {
	const seen = { expectedUpdatedAt: '2026-12-01T18:00:00.000Z' };
	const writes = () =>
		rest.mock.calls.filter(
			([{ method, pathWithQuery }]) => method || /^rpc/.test(pathWithQuery),
		);
	const readAs = (updatedAt: string) =>
		rest.mockResolvedValueOnce([editableRow({ updated_at: updatedAt })] as never);

	it.each([
		['an edit', () => updateQuickSale(ORDER_ID, { eventType: 'boda' }, context, seen)],
		['a new name', () => updateQuickSale(ORDER_ID, { customerName: 'Ana' }, context, seen)],
		[
			'a price correction',
			() =>
				correctQuickSalePrice(
					ORDER_ID,
					{ newTotal: 900, reason: 'Ajuste', courtesy: false, ...seen },
					context,
				),
		],
		[
			'a cancellation',
			() =>
				cancelQuickSale(ORDER_ID, { reason: 'Ya no', refundedAmount: 0, ...seen }, context),
		],
	])('is not overwritten by %s', async (_case, change) => {
		readAs('2026-12-02T09:00:00.000Z');
		await expect(change()).rejects.toMatchObject({ status: 409, code: 'sale_changed' });
		expect(writes()).toHaveLength(0);
	});

	it('takes no payment, unless it is the retry of one already recorded', async () => {
		const payment = { amount: 300, paidAt: '2026-11-21', idempotencyKey: KEY, ...seen };
		readAs('2026-12-02T09:00:00.000Z');
		rest.mockResolvedValueOnce([] as never);
		await expect(addQuickSalePayment(ORDER_ID, payment, context)).rejects.toMatchObject({
			code: 'sale_changed',
		});
		readAs('2026-12-02T09:00:00.000Z');
		rest.mockResolvedValueOnce([{ order_id: ORDER_ID, amount: 300 }] as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('is not confirmed, unless it was already confirmed', async () => {
		const read = (status: string) =>
			rest.mockResolvedValueOnce([
				editableRow({ status, updated_at: '2026-12-02T09:00:00.000Z' }),
			] as never);
		read('quoted');
		await expect(confirmQuickSale(ORDER_ID, seen)).rejects.toMatchObject({
			code: 'sale_changed',
		});
		expect(confirmCommercialOrder).not.toHaveBeenCalled();
		read('confirmed');
		await expect(confirmQuickSale(ORDER_ID, seen)).resolves.toEqual({ leadCard });
	});

	it('is marked when only the name changes, so another tab notices', async () => {
		readAs(seen.expectedUpdatedAt);
		await updateQuickSale(ORDER_ID, { customerName: 'Ana Ruiz' }, context, seen);
		expect(Object.keys(lastPatchBody())).toEqual(['updated_at']);
		expect(rest.mock.calls.at(-1)?.[0].pathWithQuery).toContain('rpc/rename');
	});

	it('is only written while it is still the version that was read', async () => {
		readAs(seen.expectedUpdatedAt);
		await updateQuickSale(ORDER_ID, { eventDate: '2027-05-01' }, context, seen);
		expect(lastPatchBody()).toMatchObject({ event_date: '2027-05-01' });
		expect(writes()[0][0].pathWithQuery).toContain(
			`updated_at=eq.${encodeURIComponent(seen.expectedUpdatedAt)}`,
		);
	});
});

describe('registerQuickSale with the folio of a card', () => {
	const lead = { id: 'lead-1', leadCode: 'CM-AB12CD', customerId: null };
	const owner = {
		id: 'cust-owner',
		displayName: 'Ana Pérez',
		phoneE164: '+526681112233',
		isPastClient: false,
	};
	const register = (overrides: Partial<RegisterQuickSaleInput> = {}) =>
		registerQuickSale(baseInput({ leadCode: ' cm-ab12cd ', ...overrides }), context);

	beforeEach(() => {
		mockFindLead.mockResolvedValue(lead as never);
	});

	it('links the order to the card and creates its customer from it', async () => {
		await expect(register()).resolves.toMatchObject({ leadCard });
		expect(mockFindLead).toHaveBeenCalledWith('CM-AB12CD');
		expect(mockCustomer).toHaveBeenCalledWith(
			expect.objectContaining({ createdFromLeadId: 'lead-1' }),
		);
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ leadId: 'lead-1' });
		expect(mockSyncCard).toHaveBeenCalledWith(ORDER_ID, { reopen: true });
	});

	it('looks up no card without a folio', async () => {
		await registerQuickSale(baseInput(), context);
		expect(mockFindLead).not.toHaveBeenCalled();
		expect(mockCreateOrder.mock.calls[0][0].leadId).toBeUndefined();
	});

	it('uses the customer the card already belongs to', async () => {
		mockFindLead.mockResolvedValue({ ...lead, customerId: 'cust-owner' } as never);
		mockFindCustomer.mockResolvedValue(owner as never);
		await register({ customerPhone: '668 111 2233' });
		expect(mockCustomer).not.toHaveBeenCalled();
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ customerId: 'cust-owner' });
	});

	it.each([
		['the same WhatsApp under a nickname', { phoneE164: '+526681112233', name: 'Anita 🌸' }],
		['one matching contact of two', { phoneE164: '+526681112233', email: 'otra@example.com' }],
		['no contact to compare', { name: 'Anita 🌸' }],
	])('accepts a card nobody owns yet with %s', async (_label, contact) => {
		mockFindLead.mockResolvedValue({ ...lead, ...contact } as never);
		await register({ customerPhone: '668 111 2233', customerEmail: 'ana@example.com' });
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ leadId: 'lead-1' });
	});

	it('asks whose sale it is when the email is not of the owner of the card', async () => {
		mockFindLead.mockResolvedValue({ ...lead, customerId: 'cust-owner' } as never);
		mockFindCustomer.mockResolvedValue(owner as never);
		jest.mocked(findContactConflict).mockResolvedValue([
			{ id: 'cust-email', displayName: 'Mariana Torres' },
			owner,
		] as never);
		const contact = { customerPhone: '668 111 2233', customerEmail: 'mariana@example.com' };
		await expect(register(contact)).rejects.toMatchObject({
			status: 409,
			code: 'customer_conflict',
		});
		expect(mockCreateOrder).not.toHaveBeenCalled();
		await register({ ...contact, customerId: 'cust-owner' });
		expect(mockCreateOrder.mock.calls[0][0]).toMatchObject({ customerId: 'cust-owner' });
	});

	it('marks the owner of the card as a past client on a past sale', async () => {
		mockFindLead.mockResolvedValue({ ...lead, customerId: 'cust-owner' } as never);
		mockFindCustomer.mockResolvedValue(owner as never);
		await register({ isRetroactive: true });
		expect(updateCommercialCustomerAttributes).toHaveBeenCalledWith({
			customerId: 'cust-owner',
			isPastClient: true,
		});
	});

	it.each([
		['a malformed folio', 400, 'CM- y 6 letras', () => ({ leadCode: 'CM-12' })],
		[
			'a folio nobody has',
			404,
			'No existe el folio CM-AB12CD',
			() => {
				mockFindLead.mockResolvedValue(null);
				return {};
			},
		],
		[
			'a folio another sale uses',
			409,
			'ya está en la venta CMO-7',
			() => {
				jest.mocked(findLiveSaleForLead).mockResolvedValue({
					id: 'other-order',
					orderNumber: 'CMO-7',
				});
				return {};
			},
		],
		[
			"another client's folio",
			409,
			'es de Ana Pérez, no de este cliente',
			() => {
				mockFindLead.mockResolvedValue({ ...lead, customerId: 'cust-owner' } as never);
				mockFindCustomer.mockResolvedValue(owner as never);
				return { customerName: 'Beto Ruiz', customerPhone: '668 999 8877' };
			},
		],
		[
			'a card nobody owns yet with another WhatsApp',
			409,
			'es de Anita, con otro WhatsApp o correo',
			() => {
				mockFindLead.mockResolvedValue({
					...lead,
					name: 'Anita',
					phoneE164: '+526681112233',
				} as never);
				return { customerName: 'Beto Ruiz', customerPhone: '668 999 8877' };
			},
		],
		[
			'a card nobody owns yet whose phone was never normalized',
			409,
			'es de otra persona, con otro WhatsApp o correo',
			() => {
				mockFindLead.mockResolvedValue({ ...lead, phone: '668 111 2233' } as never);
				return { customerPhone: '668 999 8877' };
			},
		],
	])('refuses %s before saving anything', async (_label, status, message, arrange) => {
		const promise = register(arrange());
		await expect(promise).rejects.toMatchObject({
			status,
			code: 'lead_code_rejected',
			message: expect.stringContaining(message),
		});
		expect(mockCustomer).not.toHaveBeenCalled();
		expect(mockCreateOrder).not.toHaveBeenCalled();
		expect(mockSyncCard).not.toHaveBeenCalled();
	});

	it('keeps the sale when the card fails, and says so', async () => {
		mockSyncCard.mockResolvedValue({ status: 'failed' });
		await expect(register()).resolves.toEqual({
			orderId: ORDER_ID,
			orderNumber: 'CM-1',
			leadCard: { status: 'failed' },
		});
	});

	it('moves the card again when the same attempt is retried', async () => {
		mockFindByKey.mockResolvedValue({
			id: ORDER_ID,
			orderNumber: 'CM-1',
			customerId: 'cust-first',
			status: 'paid',
			totalAmount: 1899,
			amountPaid: 1899,
		} as never);
		await expect(register()).resolves.toMatchObject({ replayed: true, leadCard });
		expect(mockFindLead).not.toHaveBeenCalled();
		expect(mockCreateOrder).not.toHaveBeenCalled();
	});
});

describe('updateQuickSale', () => {
	it.each([
		['the price', { chargedAmount: 1200 }, { refreshValue: true }],
		['the invitation', { invitationId: INV_ID }, { refreshValue: false }],
	])('moves the card after a change of %s', async (_label, change, options) => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		if ('invitationId' in change) rest.mockResolvedValueOnce([] as never);
		await expect(updateQuickSale(ORDER_ID, change)).resolves.toEqual({ leadCard });
		expect(mockSyncCard).toHaveBeenCalledWith(ORDER_ID, options);
	});

	it('recomputes the discount when the price changes on an unpaid sale', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ total_amount: 1899, discount_amount: 0 }),
		] as never);
		await updateQuickSale(ORDER_ID, { chargedAmount: 1500 });
		expect(lastPatchBody()).toMatchObject({
			package_id: 'esencial',
			total_amount: 1500,
			discount_amount: 399,
		});
	});

	it('moves to a custom package with no discount', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await updateQuickSale(ORDER_ID, { packageId: 'custom', chargedAmount: 2000 });
		expect(lastPatchBody()).toMatchObject({
			package_id: null,
			total_amount: 2000,
			discount_amount: 0,
		});
	});

	it('edits origin, date and event type without touching the price', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await updateQuickSale(ORDER_ID, {
			saleSource: 'organic',
			soldAt: '2026-10-01',
			eventType: 'boda',
		});
		const body = lastPatchBody();
		expect(body).toMatchObject({
			sale_source: 'organic',
			sold_at: '2026-10-01T12:00:00.000Z',
			event_type: 'boda',
		});
		expect(body).not.toHaveProperty('total_amount');
		expect(body).toHaveProperty('updated_at');
	});

	it('does not write when there is nothing to change', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await updateQuickSale(ORDER_ID, {});
		expect(rest).toHaveBeenCalledTimes(1);
	});

	it('clears the linked invitation with null without checking availability', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await updateQuickSale(ORDER_ID, { invitationId: null });
		expect(lastPatchBody()).toMatchObject({ invitation_id: null });
		expect(mockFindInvitation).not.toHaveBeenCalled();
	});

	it('rejects linking an invitation that belongs to another sale', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce([
			{ id: 'other-order', order_number: 'CM-9', idempotency_key: null },
		] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { invitationId: INV_ID }), 409);
	});

	it('allows keeping the invitation already linked to this sale', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce([
			{ id: ORDER_ID, order_number: 'CM-1', idempotency_key: null },
		] as never);
		await updateQuickSale(ORDER_ID, { invitationId: INV_ID });
		expect(lastPatchBody()).toMatchObject({ invitation_id: INV_ID });
	});

	it('refuses a price change on a paid sale and points to the price correction', async () => {
		rest.mockResolvedValueOnce([editableRow({ amount_paid: 500 })] as never);
		const promise = updateQuickSale(ORDER_ID, { chargedAmount: 1400 });
		await expectApiError(promise, 409);
		await expect(promise).rejects.toThrow('Corregir precio');
	});

	it('raises the price of a partly paid sale', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 500 }),
		] as never);
		await updateQuickSale(ORDER_ID, { chargedAmount: 1899 });
		expect(lastPatchBody()).toMatchObject({ total_amount: 1899, discount_amount: 0 });
		expect(lastPatchBody()).not.toHaveProperty('status');
	});

	it('refuses the new price when a payment arrived since the sale was read', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 500 }),
		] as never);
		rest.mockResolvedValueOnce([] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { chargedAmount: 1899 }), 409);
		expect(rest).toHaveBeenLastCalledWith(
			expect.objectContaining({
				pathWithQuery: expect.stringContaining(
					'&status=eq.deposit_paid&amount_paid=eq.500',
				),
			}),
		);
	});

	it('refuses to raise the price of a settled sale', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'paid', amount_paid: 1500 })] as never);
		const promise = updateQuickSale(ORDER_ID, { chargedAmount: 1899 });
		await expectApiError(promise, 409);
		await expect(promise).rejects.toThrow('liquidada');
	});

	it('renames the client through the audited function without patching the order', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce(null as never);
		await updateQuickSale(ORDER_ID, { customerName: 'María Almaguer' }, context);
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				pathWithQuery: 'rpc/rename_commercial_sales_order_customer',
				body: {
					p_order_id: ORDER_ID,
					p_actor_id: 'admin-id',
					p_display_name: 'María Almaguer',
				},
			}),
		);
		expect(rest.mock.calls.some(([arg]) => arg.method === 'PATCH')).toBe(false);
	});

	it('renames the client of a cancelled sale', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'cancelled' })] as never);
		rest.mockResolvedValueOnce(null as never);
		await expect(
			updateQuickSale(ORDER_ID, { customerName: 'Antonio Vázquez' }, context),
		).resolves.toEqual({ leadCard: undefined });
		expect(mockSyncCard).not.toHaveBeenCalled();
	});

	describe('when the client name is edited along with the sale', () => {
		const RENAME = 'rpc/rename_commercial_sales_order_customer';
		const paths = () => rest.mock.calls.map(([arg]) => arg.pathWithQuery);

		it('keeps the name when the sale changed meanwhile', async () => {
			rest.mockResolvedValueOnce([editableRow()] as never);
			rest.mockResolvedValueOnce([] as never);
			await expectApiError(
				updateQuickSale(ORDER_ID, { customerName: 'Ana Ruiz', chargedAmount: 1899 }),
				409,
			);
			expect(paths()).not.toContain(RENAME);
		});

		it('keeps the name when the invitation already has another sale', async () => {
			rest.mockResolvedValueOnce([editableRow()] as never);
			rest.mockResolvedValueOnce([
				{ id: 'other-order', order_number: 'CM-9', idempotency_key: null },
			] as never);
			await expectApiError(
				updateQuickSale(ORDER_ID, { customerName: 'Ana Ruiz', invitationId: INV_ID }),
				409,
			);
			expect(paths()).not.toContain(RENAME);
		});

		it('keeps the name when the new price is refused', async () => {
			rest.mockResolvedValueOnce([
				editableRow({ status: 'paid', amount_paid: 1500 }),
			] as never);
			await expectApiError(
				updateQuickSale(ORDER_ID, { customerName: 'Ana Ruiz', chargedAmount: 999 }),
				409,
			);
			expect(paths()).not.toContain(RENAME);
		});

		it('renames after the sale is saved', async () => {
			rest.mockResolvedValueOnce([editableRow()] as never);
			await updateQuickSale(ORDER_ID, { customerName: 'Ana Ruiz', eventType: 'boda' });
			expect(paths()).toEqual([
				expect.stringContaining('&select=id,status'),
				expect.stringContaining('&select=id'),
				RENAME,
			]);
		});

		it('says the sale was saved when only the name fails', async () => {
			const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
			rest.mockResolvedValueOnce([editableRow()] as never);
			rest.mockResolvedValueOnce([{ id: ORDER_ID }] as never);
			rest.mockRejectedValueOnce(new Error('timeout'));
			const promise = updateQuickSale(ORDER_ID, {
				customerName: 'Ana Ruiz',
				eventType: 'boda',
			});
			await expectApiError(promise, 409);
			await expect(promise).rejects.toThrow('sí se guardaron');
			expect(logged).toHaveBeenCalled();
			logged.mockRestore();
		});
	});

	it('does not rename when a cancelled sale also gets another change', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'cancelled' })] as never);
		await expectApiError(
			updateQuickSale(ORDER_ID, { customerName: 'Ana', saleSource: 'organic' }, context),
			409,
		);
		expect(rest).toHaveBeenCalledTimes(1);
	});

	it('settles a partly paid past sale whose price drops to what was paid', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 1000, is_past_sale: true }),
		] as never);
		await updateQuickSale(ORDER_ID, { chargedAmount: 1000 });
		expect(lastPatchBody()).toMatchObject({ total_amount: 1000, status: 'paid' });
		expect(lastPatchBody()).toHaveProperty('paid_at');
	});

	it('refuses to reopen a settled sale by raising its price', async () => {
		rest.mockResolvedValueOnce([
			editableRow({
				status: 'paid',
				amount_paid: 1000,
				total_amount: 1000,
				is_past_sale: true,
			}),
		] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { chargedAmount: 1500 }), 409);
	});

	it('leaves the status alone when an unpaid sale changes price', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await updateQuickSale(ORDER_ID, { chargedAmount: 1200 });
		expect(lastPatchBody()).not.toHaveProperty('status');
	});

	it('allows a price change on a paid past sale', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ amount_paid: 500, is_past_sale: true }),
		] as never);
		await updateQuickSale(ORDER_ID, { chargedAmount: 1400 });
		expect(lastPatchBody()).toMatchObject({ total_amount: 1400 });
	});

	it('refuses a price below what was already paid', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ amount_paid: 500, is_past_sale: true }),
		] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { chargedAmount: 400 }), 400);
	});

	it('refuses a zero price on a normal sale', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { chargedAmount: 0 }), 400);
	});

	it('refuses an unknown package', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { packageId: 'nope' }), 400);
	});

	it('refuses to edit a cancelled sale', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'cancelled' })] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { saleSource: 'organic' }), 409);
	});

	it('answers 404 when the sale does not exist', async () => {
		rest.mockResolvedValueOnce([] as never);
		await expectApiError(updateQuickSale(ORDER_ID, { saleSource: 'organic' }), 404);
	});
});

describe('correctQuickSalePrice', () => {
	it('lowers the price through the audited function with the new discount', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'paid', amount_paid: 1199 })] as never);
		rest.mockResolvedValueOnce({ updatedEvents: 1 } as never);
		const result = await correctQuickSalePrice(
			ORDER_ID,
			{ newTotal: 899, reason: 'Precio acordado', courtesy: false },
			context,
		);
		expect(result).toEqual({ updatedEvents: 1, leadCard });
		expect(mockSyncCard).toHaveBeenCalledWith(ORDER_ID, { refreshValue: true });
		expect(rest).toHaveBeenLastCalledWith(
			expect.objectContaining({
				pathWithQuery: 'rpc/correct_commercial_sales_order_price',
				body: expect.objectContaining({
					p_order_id: ORDER_ID,
					p_actor_id: 'admin-id',
					p_new_total: 899,
					p_reason: 'Precio acordado',
					p_courtesy: false,
				}),
			}),
		);
	});

	it('makes a courtesy at zero with no discount', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'paid', amount_paid: 899 })] as never);
		rest.mockResolvedValueOnce(null as never);
		await expect(
			correctQuickSalePrice(
				ORDER_ID,
				{ newTotal: 450, reason: 'Cortesía', courtesy: true },
				context,
			),
		).resolves.toEqual({ updatedEvents: 0, leadCard });
		expect(rest).toHaveBeenLastCalledWith(
			expect.objectContaining({
				body: expect.objectContaining({
					p_new_total: 0,
					p_new_discount: 0,
					p_courtesy: true,
				}),
			}),
		);
	});

	it('refuses a cancelled sale', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'cancelled' })] as never);
		await expectApiError(
			correctQuickSalePrice(
				ORDER_ID,
				{ newTotal: 500, reason: 'Error', courtesy: false },
				context,
			),
			409,
		);
	});

	it('refuses a zero price that is not a courtesy', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await expectApiError(
			correctQuickSalePrice(
				ORDER_ID,
				{ newTotal: 0, reason: 'Error', courtesy: false },
				context,
			),
			400,
		);
	});

	it('maps a database refusal to 400 with its message', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockRejectedValueOnce(
			new SupabaseHttpError(400, JSON.stringify({ message: 'Only lowers' }), '22023'),
		);
		const promise = correctQuickSalePrice(
			ORDER_ID,
			{ newTotal: 1400, reason: 'Error', courtesy: false },
			context,
		);
		await expectApiError(promise, 400);
		await expect(promise).rejects.toThrow('Only lowers');
	});
});

describe('addQuickSalePayment', () => {
	const payment = { amount: 300, paidAt: '2026-11-21', idempotencyKey: KEY };

	it('records the first payment as a deposit', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never).mockResolvedValueOnce([] as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockDeposit).toHaveBeenCalledWith(
			expect.objectContaining({
				orderId: ORDER_ID,
				amountPaid: 300,
				paidAt: '2026-11-21T12:00:00.000Z',
				idempotencyKey: KEY,
			}),
			undefined,
		);
		expect(mockPayment).not.toHaveBeenCalled();
	});

	it.each([
		['the first payment', 'confirmed', 0, true],
		['a later payment', 'deposit_paid', 500, false],
	])('moves the card after %s', async (_label, status, paid, reopen) => {
		rest.mockResolvedValueOnce([
			editableRow({ status, amount_paid: paid }),
		] as never).mockResolvedValueOnce([] as never);
		await expect(addQuickSalePayment(ORDER_ID, payment, context)).resolves.toEqual({
			leadCard,
		});
		expect(mockSyncCard).toHaveBeenCalledWith(ORDER_ID, { reopen });
	});

	it('records later payments as regular payments', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 500 }),
		] as never).mockResolvedValueOnce([] as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockPayment).toHaveBeenCalledWith(
			expect.objectContaining({ orderId: ORDER_ID, amount: 300 }),
			undefined,
		);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('rejects a payment that exceeds the balance', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 1400 }),
		] as never).mockResolvedValueOnce([] as never);
		await expectApiError(addQuickSalePayment(ORDER_ID, payment, context), 400);
		expect(mockPayment).not.toHaveBeenCalled();
	});

	it('takes the exact balance when its cents do not add up in binary', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', total_amount: 899.37, amount_paid: 69.93 }),
		] as never).mockResolvedValueOnce([] as never);
		await addQuickSalePayment(ORDER_ID, { ...payment, amount: 829.44 }, context);
		expect(mockPayment).toHaveBeenCalled();
	});

	it('treats a retry of a recorded payment as done, even when it filled the balance', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'paid', amount_paid: 1500 }),
		] as never).mockResolvedValueOnce([{ order_id: ORDER_ID, amount: 300 }] as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockPayment).not.toHaveBeenCalled();
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('does not repeat a first payment, which the ledger stores under the deposit key', async () => {
		// The ledger only answers when the lookup asks for the key it really stored.
		rest.mockImplementation((async ({ pathWithQuery }: { pathWithQuery: string }) => {
			if (pathWithQuery.startsWith('sales_orders?'))
				return [editableRow({ status: 'deposit_paid', amount_paid: 300 })];
			return decodeURIComponent(pathWithQuery).includes(`deposit:${KEY}`)
				? [{ order_id: ORDER_ID, amount: 300 }]
				: [];
		}) as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockPayment).not.toHaveBeenCalled();
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('says so when the retry carries another amount', async () => {
		rest.mockResolvedValueOnce([
			editableRow({ status: 'deposit_paid', amount_paid: 500 }),
		] as never).mockResolvedValueOnce([{ order_id: ORDER_ID, amount: '500.00' }] as never);
		const promise = addQuickSalePayment(ORDER_ID, payment, context);
		await expectApiError(promise, 409);
		await expect(promise).rejects.toThrow('$500');
		expect(mockPayment).not.toHaveBeenCalled();
	});

	it('retries a first payment as a deposit by status, not by the amount already paid', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never).mockResolvedValueOnce([] as never);
		await addQuickSalePayment(ORDER_ID, payment, context);
		expect(mockDeposit).toHaveBeenCalledTimes(1);
	});

	it('refuses a payment key already used on another sale', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never).mockResolvedValueOnce([
			{ order_id: 'other-order' },
		] as never);
		await expectApiError(addQuickSalePayment(ORDER_ID, payment, context), 409);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('refuses a payment date after today', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await expectApiError(
			addQuickSalePayment(ORDER_ID, { ...payment, paidAt: '2999-01-01' }, context),
			400,
		);
		expect(mockDeposit).not.toHaveBeenCalled();
	});

	it('rejects a non-positive amount', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		await expectApiError(
			addQuickSalePayment(ORDER_ID, { ...payment, amount: 0 }, context),
			400,
		);
	});

	it('rejects a payment on a cancelled sale', async () => {
		rest.mockResolvedValueOnce([editableRow({ status: 'cancelled' })] as never);
		await expectApiError(addQuickSalePayment(ORDER_ID, payment, context), 409);
	});
});

describe('cancelQuickSale', () => {
	it('cancels through the database function with the refund', async () => {
		rest.mockResolvedValueOnce({ skippedEvents: 2 } as never);
		const result = await cancelQuickSale(
			ORDER_ID,
			{ reason: 'Customer withdrew', refundedAmount: 500 },
			context,
		);
		expect(result).toEqual({ skippedEvents: 2, leadCard });
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				pathWithQuery: 'rpc/cancel_commercial_sales_order',
				body: {
					p_order_id: ORDER_ID,
					p_actor_id: 'admin-id',
					p_reason: 'Customer withdrew',
					p_refunded_amount: 500,
				},
			}),
		);
	});

	it('defaults skippedEvents to 0 when the function returns nothing', async () => {
		rest.mockResolvedValueOnce(null as never);
		await expect(
			cancelQuickSale(ORDER_ID, { reason: 'Duplicate', refundedAmount: 0 }, context),
		).resolves.toEqual({ skippedEvents: 0, leadCard });
	});

	it('maps a refund greater than the paid amount to 400 with the database message', async () => {
		rest.mockRejectedValueOnce(
			new SupabaseHttpError(400, JSON.stringify({ message: 'Refund exceeds paid' }), '22023'),
		);
		const promise = cancelQuickSale(
			ORDER_ID,
			{ reason: 'Duplicate', refundedAmount: 9999 },
			context,
		);
		await expectApiError(promise, 400);
		await expect(promise).rejects.toThrow('Refund exceeds paid');
	});

	it('falls back to a generic message when the error body is not JSON', async () => {
		rest.mockRejectedValueOnce(new SupabaseHttpError(400, 'plain', '22023'));
		await expect(
			cancelQuickSale(ORDER_ID, { reason: 'Duplicate', refundedAmount: 1 }, context),
		).rejects.toThrow('Revise el motivo y el reembolso.');
	});

	it('maps a missing order to 404', async () => {
		rest.mockRejectedValueOnce(new SupabaseHttpError(404, '{}', 'P0002'));
		await expectApiError(
			cancelQuickSale(ORDER_ID, { reason: 'Duplicate', refundedAmount: 0 }, context),
			404,
		);
	});

	it('rethrows unexpected errors', async () => {
		const boom = new Error('network');
		rest.mockRejectedValueOnce(boom);
		await expect(
			cancelQuickSale(ORDER_ID, { reason: 'Duplicate', refundedAmount: 0 }, context),
		).rejects.toBe(boom);
	});
});

describe('markQuickSaleAsTest', () => {
	it('classifies the order and skips its pending Meta events', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never); // findEditableOrder
		rest.mockResolvedValueOnce([] as never); // existing classification
		rest.mockResolvedValueOnce(undefined as never); // insert
		rest.mockResolvedValueOnce(undefined as never); // skip events
		const result = await markQuickSaleAsTest(ORDER_ID, { reason: 'QA run' }, context);
		expect(result).toEqual({ alreadyMarked: false });
		expect(skipLeadEventsOfTestSale).toHaveBeenCalledWith(ORDER_ID);
		expect(mockSyncCard).not.toHaveBeenCalled();
		const insert = rest.mock.calls[2][0] as { method: string; body: Record<string, unknown> };
		expect(insert.method).toBe('POST');
		expect(insert.body).toMatchObject({
			record_type: 'sales_order',
			record_id: ORDER_ID,
			classification: 'test_qa',
			reason: 'QA run',
			classified_by: 'admin-id',
		});
		const skip = rest.mock.calls[3][0] as { method: string; body: Record<string, unknown> };
		expect(skip.method).toBe('PATCH');
		expect(skip.body).toMatchObject({ status: 'skipped', last_error_code: 'TEST_QA' });
	});

	it('does not classify twice but still skips events', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce([{ id: 'class-1' }] as never);
		rest.mockResolvedValueOnce(undefined as never);
		const result = await markQuickSaleAsTest(ORDER_ID, { reason: 'QA run' }, context);
		expect(result).toEqual({ alreadyMarked: true });
		expect(rest).toHaveBeenCalledTimes(3);
	});

	it('tolerates a concurrent duplicate mark', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce([] as never);
		rest.mockRejectedValueOnce(new Error('duplicate key value violates unique constraint'));
		rest.mockResolvedValueOnce(undefined as never);
		await expect(markQuickSaleAsTest(ORDER_ID, { reason: 'QA run' }, context)).resolves.toEqual(
			{
				alreadyMarked: false,
			},
		);
		expect(rest).toHaveBeenCalledTimes(4);
	});

	it('rethrows other insert errors', async () => {
		rest.mockResolvedValueOnce([editableRow()] as never);
		rest.mockResolvedValueOnce([] as never);
		rest.mockRejectedValueOnce(new Error('connection lost'));
		await expect(markQuickSaleAsTest(ORDER_ID, { reason: 'QA run' }, context)).rejects.toThrow(
			'connection lost',
		);
	});

	it('answers 404 for an unknown order', async () => {
		rest.mockResolvedValueOnce([] as never);
		await expectApiError(markQuickSaleAsTest(ORDER_ID, { reason: 'QA run' }, context), 404);
	});
});

describe('reads', () => {
	it('maps recent sales, flags test orders and unwraps embedded rows', async () => {
		rest.mockResolvedValueOnce([
			{
				id: ORDER_ID,
				order_number: 'CM-1',
				status: 'paid',
				event_type: 'xv',
				package_id: 'esencial',
				package_name: 'Esencial',
				total_amount: '1500.00',
				discount_amount: '399',
				amount_paid: 1500,
				refunded_amount: null,
				sale_source: null,
				is_past_sale: null,
				sold_at: null,
				confirmed_at: null,
				created_at: '2026-11-20T00:00:00Z',
				cancelled_at: null,
				cancel_reason: null,
				invitation_id: INV_ID,
				customers: [{ display_name: 'Ana' }],
				invitations: { title: 'XV Ana' },
			},
		] as never);
		rest.mockResolvedValueOnce([{ record_id: ORDER_ID }] as never);
		const [sale] = await listQuickSales();
		expect(sale).toMatchObject({
			id: ORDER_ID,
			customerName: 'Ana',
			invitationTitle: 'XV Ana',
			totalAmount: 1500,
			discountAmount: 399,
			amountPaid: 1500,
			refundedAmount: 0,
			isPastSale: false,
			isTestQa: true,
		});
		// sales_orders has two FKs to customers (customer_id, referred_by_customer_id);
		// an unhinted embed is ambiguous in PostgREST (PGRST201) and fails the list.
		const [[ordersRequest]] = rest.mock.calls as unknown as [[{ pathWithQuery: string }]];
		expect(ordersRequest.pathWithQuery).toContain(
			'customers!sales_orders_customer_id_fkey(display_name)',
		);
	});

	it('flags every sale of a customer marked as a QA test', async () => {
		const row = (id: string, customerId: string | null) => ({
			id,
			order_number: id,
			status: 'paid',
			event_type: 'xv',
			package_id: null,
			package_name: 'Esencial',
			total_amount: 1500,
			discount_amount: 0,
			amount_paid: 1500,
			refunded_amount: 0,
			sale_source: 'referral',
			is_past_sale: false,
			sold_at: null,
			confirmed_at: null,
			created_at: '2026-11-20T00:00:00Z',
			cancelled_at: null,
			cancel_reason: null,
			invitation_id: null,
			customer_id: customerId,
		});
		rest.mockResolvedValueOnce([
			row('o-1', 'c-test'),
			row('o-2', 'c-real'),
			row('o-3', null),
		] as never);
		rest.mockResolvedValueOnce([{ record_type: 'customer', record_id: 'c-test' }] as never);
		const sales = await listQuickSales();
		expect(sales.map((sale) => sale.isTestQa)).toEqual([true, false, false]);
		expect(String(rest.mock.calls[1][0].pathWithQuery)).toContain(
			'record_type=in.(sales_order,customer)',
		);
	});

	it('reads every page of sales, not only the first thousand', async () => {
		const page = (offset: number, size: number) =>
			Array.from({ length: size }, (_, i) => ({
				id: `o-${offset + i}`,
				status: 'confirmed',
				total_amount: 0,
				amount_paid: 0,
				created_at: '2026-11-20T00:00:00Z',
				customer_id: null,
				invitation_id: null,
			}));
		rest.mockImplementation((async ({ pathWithQuery }: { pathWithQuery: string }) => {
			if (pathWithQuery.startsWith('commercial_record_classifications')) return [];
			const offset = Number(/offset=(\d+)/.exec(pathWithQuery)?.[1]);
			return offset === 0 ? page(0, 1000) : page(offset, 5);
		}) as never);
		const sales = await listQuickSales();
		expect(sales).toHaveLength(1005);
		const salePaths = rest.mock.calls
			.map((call) => String(call[0].pathWithQuery))
			.filter((path) => path.startsWith('sales_orders'));
		expect(salePaths).toHaveLength(2);
		expect(salePaths[1]).toContain('&limit=1000&offset=1000');
	});

	it('maps invitations with and without a sale', async () => {
		rest.mockResolvedValueOnce([
			{
				id: INV_ID,
				title: 'XV Ana',
				slug: 'ana',
				event_type: 'xv',
				client_name: 'Ana',
				client_email: null,
				client_whatsapp: null,
				sales_orders: [{ id: ORDER_ID, order_number: 'CM-1' }],
			},
			{
				id: 'inv-2',
				title: 'Boda',
				slug: null,
				event_type: 'boda',
				client_name: null,
				client_email: null,
				client_whatsapp: null,
				sales_orders: [],
			},
		] as never);
		const list = await listInvitationsForSale();
		expect(list[0].order).toEqual({ id: ORDER_ID, orderNumber: 'CM-1' });
		expect(list[1].order).toBeNull();
	});
});

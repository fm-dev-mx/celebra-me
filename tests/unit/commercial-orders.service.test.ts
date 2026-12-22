jest.mock('@/lib/commercial/orders.repository', () => ({
	confirmQuotedSalesOrder: jest.fn(),
	findSalesOrderById: jest.fn(),
	createSalesOrder: jest.fn(),
	registerSalesOrderDepositPurchase: jest.fn(),
	findSalesOrderByIdempotencyKey: jest.fn().mockResolvedValue(null),
	redeemCustomerReferralCredit: jest.fn().mockResolvedValue(true),
}));

jest.mock('@/lib/commercial/customer.repository', () => ({
	findCommercialCustomerById: jest.fn().mockResolvedValue(null),
	findCommercialCustomerByReferralCode: jest.fn().mockResolvedValue(null),
	linkCommercialLeadToCustomer: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/service', () => ({
	deliverMetaConversionEvent: jest.fn(),
}));

jest.mock('@/lib/commercial/commercial-tracking', () => ({
	emitCommercialTrackingEvent: jest.fn(),
}));

jest.mock('@/lib/tracking/lead.repository', () => ({
	findLeadOrderAttribution: jest.fn(),
	markLeadAsPastSale: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/lead-stage-events', () => ({
	enqueueMetaCrmLeadStageEvent: jest.fn(),
}));

jest.mock('@/lib/commercial/meta-capi/order-settled', () => ({
	enqueueOrderSettledEvent: jest.fn().mockResolvedValue('settled-event-id'),
}));

import {
	confirmQuotedSalesOrder,
	createSalesOrder,
	findSalesOrderById,
	registerSalesOrderDepositPurchase,
} from '@/lib/commercial/orders.repository';
import { linkCommercialLeadToCustomer } from '@/lib/commercial/customer.repository';
import { deliverMetaConversionEvent } from '@/lib/commercial/meta-capi/service';
import { emitCommercialTrackingEvent } from '@/lib/commercial/commercial-tracking';
import { findLeadOrderAttribution } from '@/lib/tracking/lead.repository';
import { enqueueMetaCrmLeadStageEvent } from '@/lib/commercial/meta-capi/lead-stage-events';
import { enqueueOrderSettledEvent } from '@/lib/commercial/meta-capi/order-settled';
import {
	confirmCommercialOrder,
	createCommercialSalesOrder,
	markCommercialOrderDepositPaid,
} from '@/lib/commercial/orders.service';

const mockCreateSalesOrder = createSalesOrder as jest.MockedFunction<typeof createSalesOrder>;
const mockRegisterDeposit = registerSalesOrderDepositPurchase as jest.MockedFunction<
	typeof registerSalesOrderDepositPurchase
>;
const mockDeliver = deliverMetaConversionEvent as jest.MockedFunction<
	typeof deliverMetaConversionEvent
>;
const mockEmitTracking = emitCommercialTrackingEvent as jest.MockedFunction<
	typeof emitCommercialTrackingEvent
>;
const mockFindAttribution = jest.mocked(findLeadOrderAttribution);
const mockEnqueueStage = jest.mocked(enqueueMetaCrmLeadStageEvent);
const mockEnqueueSettled = jest.mocked(enqueueOrderSettledEvent);

const order = {
	id: 'order-id',
	orderNumber: 'CMO-20260711-ABC123',
	customerId: 'customer-id',
	leadId: 'lead-id',
	status: 'deposit_paid' as const,
	currency: 'MXN',
	totalAmount: 1800,
	amountPaid: 899,
	depositPaidAt: '2026-07-11T18:00:00.000Z',
	isPastSale: false,
	discountAmount: 0,
	referrerCreditAwarded: 0,
	referrerCreditRedeemed: 0,
};

const conversionEvent = {
	id: 'conversion-id',
	orderId: 'order-id',
	eventId: 'purchase:order-id:deposit_paid',
	eventName: 'Purchase' as const,
	status: 'pending' as const,
	value: 1800,
	currency: 'MXN',
};

beforeEach(() => {
	jest.clearAllMocks();
	mockCreateSalesOrder.mockResolvedValue({ ...order, status: 'confirmed', amountPaid: 0 });
	mockRegisterDeposit.mockResolvedValue({ order, conversionEvent, idempotent: false });
	mockDeliver.mockResolvedValue('sent');
	mockFindAttribution.mockResolvedValue(null);
});

describe('confirmCommercialOrder', () => {
	const mockConfirm = jest.mocked(confirmQuotedSalesOrder);
	const mockFind = jest.mocked(findSalesOrderById);

	it('confirms a quote without a payment', async () => {
		const confirmed = { ...order, status: 'confirmed' as const, amountPaid: 0 };
		mockConfirm.mockResolvedValue(confirmed);
		await expect(confirmCommercialOrder('order-id')).resolves.toEqual(confirmed);
		expect(mockRegisterDeposit).not.toHaveBeenCalled();
	});

	it('returns an order that is already a sale, so a retry is safe', async () => {
		mockConfirm.mockResolvedValue(null);
		mockFind.mockResolvedValue(order);
		await expect(confirmCommercialOrder('order-id')).resolves.toEqual(order);
	});

	it.each([
		['a cancelled order', { ...order, status: 'cancelled' as const }, 409],
		['an unknown order', null, 404],
	])('refuses %s', async (_label, found, status) => {
		mockConfirm.mockResolvedValue(null);
		mockFind.mockResolvedValue(found);
		await expect(confirmCommercialOrder('order-id')).rejects.toMatchObject({ status });
	});
});

describe('createCommercialSalesOrder', () => {
	it('passes the business idempotency key to order persistence', async () => {
		await createCommercialSalesOrder({
			customerId: 'customer-id',
			eventType: 'xv',
			totalAmount: 1800,
			idempotencyKey: '11111111-1111-4111-8111-111111111111',
		});

		expect(mockCreateSalesOrder).toHaveBeenCalledWith(
			expect.objectContaining({
				idempotencyKey: '11111111-1111-4111-8111-111111111111',
				currency: 'MXN',
				status: 'confirmed',
			}),
		);
	});

	it("links the order to the customer's latest lead and its session for Purchase attribution", async () => {
		mockFindAttribution.mockResolvedValue({ leadId: 'lead-id', sessionId: 'session-id' });

		await createCommercialSalesOrder({
			customerId: 'customer-id',
			eventType: 'xv',
			totalAmount: 1800,
		});

		expect(mockFindAttribution).toHaveBeenCalledWith({
			leadId: undefined,
			customerId: 'customer-id',
		});
		expect(mockCreateSalesOrder).toHaveBeenCalledWith(
			expect.objectContaining({ leadId: 'lead-id', sessionId: 'session-id' }),
		);
	});

	describe('with a named lead', () => {
		const create = () =>
			createCommercialSalesOrder({
				customerId: 'customer-id',
				leadId: 'given-lead',
				sessionId: 'given-session',
				eventType: 'xv',
				totalAmount: 1800,
			});
		const foundFor = (customerId: string | null) =>
			mockFindAttribution.mockResolvedValue({
				leadId: 'given-lead',
				sessionId: 'lead-session',
				customerId,
			});

		it("keeps the explicit session and the customer's own lead", async () => {
			foundFor('customer-id');
			await create();
			expect(mockCreateSalesOrder).toHaveBeenCalledWith(
				expect.objectContaining({ leadId: 'given-lead', sessionId: 'given-session' }),
			);
			expect(linkCommercialLeadToCustomer).not.toHaveBeenCalled();
		});

		it('links a lead nobody owns to the customer', async () => {
			foundFor(null);
			await create();
			expect(linkCommercialLeadToCustomer).toHaveBeenCalledWith({
				leadId: 'given-lead',
				customerId: 'customer-id',
			});
		});

		it("refuses another customer's lead and saves nothing", async () => {
			foundFor('someone-else');
			await expect(create()).rejects.toMatchObject({ status: 409 });
			expect(mockCreateSalesOrder).not.toHaveBeenCalled();
		});

		it('refuses a lead that does not exist', async () => {
			await expect(create()).rejects.toMatchObject({ status: 404 });
			expect(mockCreateSalesOrder).not.toHaveBeenCalled();
		});
	});

	it('rejects non-MXN orders', async () => {
		await expect(
			createCommercialSalesOrder({
				customerId: 'customer-id',
				eventType: 'xv',
				totalAmount: 1800,
				currency: 'USD',
			}),
		).rejects.toThrow('Commercial sales orders must use MXN currency.');
	});
});

describe('markCommercialOrderDepositPaid', () => {
	it('delegates the complete transition to the atomic RPC and starts delivery once', async () => {
		const result = await markCommercialOrderDepositPaid({
			orderId: 'order-id',
			amountPaid: 899,
			paidAt: '2026-07-11T18:00:00.000Z',
			actorId: '22222222-2222-4222-8222-222222222222',
			idempotencyKey: '33333333-3333-4333-8333-333333333333',
		});

		expect(mockRegisterDeposit).toHaveBeenCalledWith({
			orderId: 'order-id',
			amountPaid: 899,
			paidAt: '2026-07-11T18:00:00.000Z',
			actorId: '22222222-2222-4222-8222-222222222222',
			idempotencyKey: '33333333-3333-4333-8333-333333333333',
		});
		expect(mockDeliver).toHaveBeenCalledWith('conversion-id');
		expect(mockEnqueueStage).toHaveBeenCalledWith({ leadId: 'lead-id', stage: 'paid' });
		expect(result).toEqual({ order, conversionEvent });
		expect(result.order.amountPaid).toBe(899);
		expect(result.conversionEvent?.value).toBe(1800);
	});

	it('keeps CAPI delivery and the tracking event alive through the after-response context', async () => {
		const waitUntil = jest.fn();

		await markCommercialOrderDepositPaid(
			{
				orderId: 'order-id',
				amountPaid: 899,
				idempotencyKey: '33333333-3333-4333-8333-333333333333',
			},
			{ after: { waitUntil } },
		);

		expect(mockDeliver).toHaveBeenCalledWith('conversion-id');
		expect(mockEmitTracking).toHaveBeenCalledWith(
			expect.objectContaining({ eventName: 'deposit_paid', orderId: 'order-id' }),
		);
		expect(waitUntil).toHaveBeenCalledTimes(3);
		await expect(Promise.all(waitUntil.mock.calls.map((call) => call[0]))).resolves.toEqual([
			undefined,
			undefined,
			undefined,
		]);
	});

	it('does not redeliver Purchase on an idempotent retry and retries the CRM outbox insert', async () => {
		mockRegisterDeposit.mockResolvedValue({ order, conversionEvent, idempotent: true });

		await markCommercialOrderDepositPaid({
			orderId: 'order-id',
			amountPaid: 899,
			idempotencyKey: '33333333-3333-4333-8333-333333333333',
		});

		expect(mockDeliver).not.toHaveBeenCalled();
		expect(mockEnqueueStage).toHaveBeenCalledWith({ leadId: 'lead-id', stage: 'paid' });
	});

	it('rejects a non-positive amount before calling the database', async () => {
		await expect(
			markCommercialOrderDepositPaid({ orderId: 'order-id', amountPaid: 0 }),
		).rejects.toThrow('El monto del anticipo debe ser mayor a cero.');
		expect(mockRegisterDeposit).not.toHaveBeenCalled();
	});

	it('enqueues and delivers OrderSettled when deposit covers the total amount', async () => {
		const fullPaidOrder = { ...order, amountPaid: 1800, totalAmount: 1800 };
		mockRegisterDeposit.mockResolvedValueOnce({
			order: fullPaidOrder,
			conversionEvent,
			idempotent: false,
		});
		const waitUntil = jest.fn();

		const result = await markCommercialOrderDepositPaid(
			{
				orderId: 'order-id',
				amountPaid: 1800,
				idempotencyKey: 'settle-idempotency-key',
			},
			{ after: { waitUntil } },
		);

		expect(result.order.amountPaid).toBe(1800);
		expect(result.order.totalAmount).toBe(1800);
		// 4 after-response tasks: CAPI Purchase delivery, deposit_paid tracking, order-settled, CRM lead stage
		expect(waitUntil).toHaveBeenCalledTimes(4);
		await Promise.all(waitUntil.mock.calls.map((call) => call[0]));

		expect(mockEnqueueSettled).toHaveBeenCalledWith({
			orderId: 'order-id',
			customerId: 'customer-id',
			leadId: 'lead-id',
		});
		expect(mockDeliver).toHaveBeenCalledWith('settled-event-id');
	});

	it('does not enqueue OrderSettled when deposit is partial', async () => {
		const partialOrder = { ...order, amountPaid: 899, totalAmount: 1800 };
		mockRegisterDeposit.mockResolvedValueOnce({
			order: partialOrder,
			conversionEvent,
			idempotent: false,
		});
		const waitUntil = jest.fn();

		await markCommercialOrderDepositPaid(
			{
				orderId: 'order-id',
				amountPaid: 899,
			},
			{ after: { waitUntil } },
		);

		await Promise.all(waitUntil.mock.calls.map((call) => call[0]));
		expect(mockEnqueueSettled).not.toHaveBeenCalled();
	});

	it('does not enqueue OrderSettled for past sales even when deposit covers the total', async () => {
		const pastSaleOrder = { ...order, amountPaid: 1800, totalAmount: 1800, isPastSale: true };
		mockRegisterDeposit.mockResolvedValueOnce({
			order: pastSaleOrder,
			conversionEvent: null,
			idempotent: false,
		});
		const waitUntil = jest.fn();

		await markCommercialOrderDepositPaid(
			{
				orderId: 'order-id',
				amountPaid: 1800,
			},
			{ after: { waitUntil } },
		);

		await Promise.all(waitUntil.mock.calls.map((call) => call[0]));
		expect(mockEnqueueSettled).not.toHaveBeenCalled();
	});

	it('does not deliver OrderSettled if enqueue returned null due to duplicate conflict', async () => {
		const fullPaidOrder = { ...order, amountPaid: 1800, totalAmount: 1800 };
		mockRegisterDeposit.mockResolvedValueOnce({
			order: fullPaidOrder,
			conversionEvent,
			idempotent: false,
		});
		mockEnqueueSettled.mockResolvedValueOnce(null);
		const waitUntil = jest.fn();

		await markCommercialOrderDepositPaid(
			{
				orderId: 'order-id',
				amountPaid: 1800,
			},
			{ after: { waitUntil } },
		);

		await Promise.all(waitUntil.mock.calls.map((call) => call[0]));
		expect(mockEnqueueSettled).toHaveBeenCalledWith({
			orderId: 'order-id',
			customerId: 'customer-id',
			leadId: 'lead-id',
		});
		expect(mockDeliver).not.toHaveBeenCalledWith('settled-event-id');
	});
});

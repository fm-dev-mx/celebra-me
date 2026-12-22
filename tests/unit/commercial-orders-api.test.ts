/**
 * @jest-environment node
 */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({ requireAdminRateLimit: jest.fn() }));
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
	requireAdminStrongSession: jest.fn(),
}));

jest.mock('@/lib/commercial/orders.service', () => ({
	createCommercialSalesOrder: jest.fn(),
	markCommercialOrderDepositPaid: jest.fn(),
}));

jest.mock('@/lib/commercial/lead-card-sync.service', () => ({
	syncLeadCardFromOrder: jest.fn(async () => ({ status: 'moved', stage: 'order_confirmed' })),
}));

jest.mock('@/lib/commercial/commercial-tracking', () => ({
	emitCommercialTrackingEvent: jest.fn(),
}));

jest.mock('@/lib/commercial/orders.repository', () => ({
	findSalesOrdersByCustomerId: jest.fn(),
	listCommercialSalesOrders: jest.fn(),
}));

import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import {
	createCommercialSalesOrder,
	markCommercialOrderDepositPaid,
} from '@/lib/commercial/orders.service';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import { findSalesOrdersByCustomerId } from '@/lib/commercial/orders.repository';
import { ApiError } from '@/lib/rsvp/core/errors';
import { POST as createOrder, GET as listOrders } from '@/pages/api/dashboard/commercial/orders';
import { POST as markDepositPaid } from '@/pages/api/dashboard/commercial/orders/[orderId]/deposit-paid';
import { createApiContext } from '../helpers/api-mocks';

const mockRequireAdminMutationAccess = requireAdminMutationAccess as jest.MockedFunction<
	typeof requireAdminMutationAccess
>;
const mockRequireAdminStrongSession = requireAdminStrongSession as jest.MockedFunction<
	typeof requireAdminStrongSession
>;
const mockCreateCommercialSalesOrder = createCommercialSalesOrder as jest.MockedFunction<
	typeof createCommercialSalesOrder
>;
const mockMarkCommercialOrderDepositPaid = markCommercialOrderDepositPaid as jest.MockedFunction<
	typeof markCommercialOrderDepositPaid
>;
const mockFindSalesOrdersByCustomerId = findSalesOrdersByCustomerId as jest.MockedFunction<
	typeof findSalesOrdersByCustomerId
>;

beforeEach(() => {
	jest.clearAllMocks();
	mockRequireAdminMutationAccess.mockResolvedValue({
		userId: 'admin-user-id',
		isSuperAdmin: true,
	} as never);
	mockRequireAdminStrongSession.mockResolvedValue({
		userId: 'admin-user-id',
		isSuperAdmin: true,
	} as never);
	mockFindSalesOrdersByCustomerId.mockResolvedValue([
		{
			id: 'order-id',
			orderNumber: 'CMO-20260708-ABC123',
			customerId: 'customer-id',
			leadId: 'lead-id',
			sessionId: null,
			sourceEventId: null,
			status: 'confirmed',
			eventType: 'wedding',
			packageId: null,
			packageName: 'Premium',
			currency: 'MXN',
			totalAmount: 1699,
			depositAmount: 899,
			amountPaid: 0,
			depositPaidAt: null,
			paidAt: null,
			isPastSale: false,
			discountAmount: 0,
			referrerCreditAwarded: 0,
			referrerCreditRedeemed: 0,
		},
	]);
});

describe('/api/dashboard/commercial/orders', () => {
	beforeEach(() => {
		mockCreateCommercialSalesOrder.mockResolvedValue({
			id: 'order-id',
			orderNumber: 'CMO-20260708-ABC123',
			status: 'confirmed',
			customerId: 'customer-id',
			leadId: 'lead-id',
			sessionId: null,
			sourceEventId: null,
			eventType: 'wedding',
			packageId: null,
			packageName: 'Premium',
			currency: 'MXN',
			totalAmount: 1699,
			depositAmount: 899,
			amountPaid: 0,
			depositPaidAt: null,
			paidAt: null,
			isPastSale: false,
			discountAmount: 0,
			referrerCreditAwarded: 0,
			referrerCreditRedeemed: 0,
		});
	});

	it('creates a commercial sales order as an admin mutation', async () => {
		const request = new Request('https://www.celebra-me.com/api/dashboard/commercial/orders', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				customerId: 'customer-id',
				leadId: 'lead-id',
				eventType: 'wedding',
				packageName: 'Premium',
				totalAmount: 1699,
				depositAmount: 899,
				idempotencyKey: '11111111-1111-4111-8111-111111111111',
			}),
		});

		const response = await createOrder(createApiContext(request) as never);
		const body = await response.json();

		expect(response.status).toBe(201);
		expect(mockRequireAdminMutationAccess).toHaveBeenCalledWith(
			request,
			{},
			'commercial:orders:create',
		);
		expect(mockCreateCommercialSalesOrder).toHaveBeenCalledWith(
			expect.objectContaining({
				customerId: 'customer-id',
				leadId: 'lead-id',
				eventType: 'wedding',
				packageName: 'Premium',
				totalAmount: 1699,
				depositAmount: 899,
				createdBy: expect.any(String),
			}),
			{ after: null },
		);
		expect(body.data.orderNumber).toBe('CMO-20260708-ABC123');
		expect(syncLeadCardFromOrder).toHaveBeenCalledWith('order-id', { reopen: true });
		expect(body.data.leadCard).toEqual({ status: 'moved', stage: 'order_confirmed' });
	});

	it('answers with the saved order when its card fails', async () => {
		jest.mocked(syncLeadCardFromOrder).mockResolvedValueOnce({ status: 'failed' });
		const request = new Request('https://www.celebra-me.com/api/dashboard/commercial/orders', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				customerId: 'customer-id',
				leadId: 'lead-id',
				eventType: 'wedding',
				totalAmount: 1699,
				idempotencyKey: '11111111-1111-4111-8111-111111111111',
			}),
		});
		const response = await createOrder(createApiContext(request) as never);
		expect(response.status).toBe(201);
		expect((await response.json()).data).toMatchObject({
			id: 'order-id',
			leadCard: { status: 'failed' },
		});
	});

	it('rejects order creation when customerId is missing', async () => {
		const request = new Request('https://www.celebra-me.com/api/dashboard/commercial/orders', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				eventType: 'wedding',
				totalAmount: 1699,
			}),
		});

		const response = await createOrder(createApiContext(request) as never);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(mockCreateCommercialSalesOrder).not.toHaveBeenCalled();
		expect(body.error.code).toBe('bad_request');
	});
});

describe('/api/dashboard/commercial/orders/[orderId]/deposit-paid', () => {
	beforeEach(() => {
		mockMarkCommercialOrderDepositPaid.mockResolvedValue({
			order: {
				id: 'order-id',
				orderNumber: 'CMO-20260708-ABC123',
				status: 'deposit_paid',
				customerId: 'customer-id',
				leadId: 'lead-id',
				sessionId: null,
				sourceEventId: null,
				eventType: 'wedding',
				packageId: null,
				packageName: 'Premium',
				currency: 'MXN',
				totalAmount: 1699,
				depositAmount: 899,
				amountPaid: 899,
				depositPaidAt: '2026-07-08T12:30:00.000Z',
				paidAt: null,
				isPastSale: false,
				discountAmount: 0,
				referrerCreditAwarded: 0,
				referrerCreditRedeemed: 0,
			},
			conversionEvent: {
				id: 'conversion-id',
				orderId: 'order-id',
				eventName: 'Purchase',
				eventId: 'purchase:order-id:deposit_paid',
				value: 899,
				currency: 'MXN',
				status: 'pending',
			},
		});
	});

	it('marks the first deposit as paid and returns the pending Purchase outbox event', async () => {
		const request = new Request(
			'https://www.celebra-me.com/api/dashboard/commercial/orders/order-id/deposit-paid',
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					amountPaid: 899,
					paidAt: '2026-07-08T12:30:00.000Z',
					idempotencyKey: '22222222-2222-4222-8222-222222222222',
				}),
			},
		);

		const response = await markDepositPaid(
			createApiContext(request, { orderId: 'order-id' }) as never,
		);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(mockRequireAdminMutationAccess).toHaveBeenCalledWith(
			request,
			{},
			'commercial:orders:deposit-paid',
		);
		expect(mockMarkCommercialOrderDepositPaid).toHaveBeenCalledWith(
			expect.objectContaining({
				orderId: 'order-id',
				amountPaid: 899,
				paidAt: '2026-07-08T12:30:00.000Z',
				idempotencyKey: '22222222-2222-4222-8222-222222222222',
			}),
			{ after: null },
		);
		expect(body.data.conversionEvent.eventId).toBe('purchase:order-id:deposit_paid');
		expect(syncLeadCardFromOrder).toHaveBeenCalledWith('order-id', { reopen: true });
		expect(body.data.leadCard.status).toBe('moved');
	});

	it('rejects deposit paid when amount exceeds order total with controlled Spanish error', async () => {
		mockMarkCommercialOrderDepositPaid.mockRejectedValue(
			new ApiError(
				400,
				'validation_error',
				'El anticipo no puede ser mayor que el monto total de la orden.',
			),
		);

		const request = new Request(
			'https://www.celebra-me.com/api/dashboard/commercial/orders/order-id/deposit-paid',
			{
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					amountPaid: 2000,
					paidAt: '2026-07-08T12:30:00.000Z',
					idempotencyKey: '22222222-2222-4222-8222-222222222222',
				}),
			},
		);

		const response = await markDepositPaid(
			createApiContext(request, { orderId: 'order-id' }) as never,
		);
		const body = await response.json();

		expect(body.success).toBe(false);
		expect(body.error.message).toContain(
			'El anticipo no puede ser mayor que el monto total de la orden.',
		);
		expect(body.data).toBeUndefined();
	});
});

describe('/api/dashboard/commercial/orders — GET', () => {
	it('returns camelCase-mapped orders for a valid customerId with admin session', async () => {
		const request = new Request(
			'https://www.celebra-me.com/api/dashboard/commercial/orders?customerId=customer-id',
			{ method: 'GET' },
		);

		const response = await listOrders(createApiContext(request) as never);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(mockRequireAdminStrongSession).toHaveBeenCalledWith(request);
		expect(mockFindSalesOrdersByCustomerId).toHaveBeenCalledWith('customer-id');
		// Verify camelCase mapping — raw Supabase returns snake_case
		expect(body.data[0].eventType).toBe('wedding');
		expect(body.data[0].totalAmount).toBe(1699);
		expect(body.data[0].amountPaid).toBe(0);
		expect(body.data[0].currency).toBe('MXN');
		expect(body.data[0].orderNumber).toBe('CMO-20260708-ABC123');
		expect(body.data[0].status).toBe('confirmed');
	});

	it('returns 400 when customerId is missing on GET', async () => {
		const request = new Request('https://www.celebra-me.com/api/dashboard/commercial/orders', {
			method: 'GET',
		});

		const response = await listOrders(createApiContext(request) as never);
		const body = await response.json();

		expect(response.status).toBe(400);
		expect(mockFindSalesOrdersByCustomerId).not.toHaveBeenCalled();
		expect(body.error.code).toBe('bad_request');
	});

	it('returns empty array when no orders exist for the given customerId', async () => {
		mockFindSalesOrdersByCustomerId.mockResolvedValue([]);

		const request = new Request(
			'https://www.celebra-me.com/api/dashboard/commercial/orders?customerId=unknown-customer',
			{ method: 'GET' },
		);

		const response = await listOrders(createApiContext(request) as never);
		const body = await response.json();

		expect(response.status).toBe(200);
		expect(body.data).toEqual([]);
	});
});

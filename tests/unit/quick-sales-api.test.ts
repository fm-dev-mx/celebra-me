/**
 * @jest-environment node
 */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({ requireAdminRateLimit: jest.fn() }));
jest.mock('@/lib/server/authorization', () => ({
	requireAdminMutationAccess: jest.fn(),
	requireAdminStrongSession: jest.fn(),
}));
jest.mock('@/lib/commercial/quick-sale/quick-sale.service', () => ({
	getSalesSummary: jest.fn(),
	listInvitationsForSale: jest.fn(),
	listQuickSales: jest.fn(),
	registerQuickSale: jest.fn(),
	addQuickSalePayment: jest.fn(),
	cancelQuickSale: jest.fn(),
	correctQuickSalePrice: jest.fn(),
	markQuickSaleAsTest: jest.fn(),
	updateQuickSale: jest.fn(),
}));
jest.mock('@/lib/commercial/quick-sale/sale-lead.service', () => ({
	findLeadForSale: jest.fn(),
	findLeadReferral: jest.fn(),
}));
jest.mock('@/lib/commercial/lead-card-sync.service', () => ({ syncLeadCardFromOrder: jest.fn() }));

import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import {
	addQuickSalePayment,
	cancelQuickSale,
	correctQuickSalePrice,
	getSalesSummary,
	listInvitationsForSale,
	listQuickSales,
	markQuickSaleAsTest,
	registerQuickSale,
	updateQuickSale,
} from '@/lib/commercial/quick-sale/quick-sale.service';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import { findLeadForSale, findLeadReferral } from '@/lib/commercial/quick-sale/sale-lead.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { GET, POST } from '@/pages/api/dashboard/commercial/quick-sales';
import { PATCH, POST as postAction } from '@/pages/api/dashboard/commercial/quick-sales/[orderId]';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const ORDER_ID = '8f14e45f-ceea-4672-9a3d-1b2c3d4e5f60';
const INV_ID = '3b9d3c1e-1d2f-4a6b-8c7d-9e0f1a2b3c4d';
const KEY = '0b9d3c1e-1d2f-4a6b-8c7d-9e0f1a2b3c4d';

const leadCard = { status: 'moved', stage: 'order_confirmed' } as const;

const validSale = {
	customerName: 'Ana Pérez',
	eventType: 'xv',
	packageId: 'esencial',
	chargedAmount: 1500,
	amountPaid: 500,
	soldAt: '2026-11-20',
	idempotencyKey: KEY,
};

const forbidden = () => new ApiError(403, 'forbidden', 'Prohibido');

function getContext(query = '') {
	const request = createMockRequest(
		undefined,
		undefined,
		`http://localhost/api/dashboard/commercial/quick-sales${query}`,
	);
	return createApiContext(request) as never;
}

function actionContext(body: unknown, orderId = ORDER_ID) {
	return createApiContext(createMockRequest(body), { orderId }) as never;
}

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireAdminMutationAccess).mockResolvedValue({ userId: 'admin-id' } as never);
	jest.mocked(requireAdminStrongSession).mockResolvedValue({ userId: 'admin-id' } as never);
});

describe('GET /quick-sales', () => {
	it('returns recent sales with a summary by default', async () => {
		jest.mocked(listQuickSales).mockResolvedValue([] as never);
		const response = await GET(getContext());
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.data ?? body).toHaveProperty('sales');
		expect(body.data ?? body).toHaveProperty('summary');
	});

	it('returns the invitations for a sale', async () => {
		jest.mocked(listInvitationsForSale).mockResolvedValue([{ id: INV_ID }] as never);
		const response = await GET(getContext('?view=invitations'));
		expect(response.status).toBe(200);
		expect(listInvitationsForSale).toHaveBeenCalledTimes(1);
	});

	it('returns the summary view', async () => {
		jest.mocked(getSalesSummary).mockResolvedValue({} as never);
		const response = await GET(getContext('?view=summary'));
		expect(response.status).toBe(200);
		expect(getSalesSummary).toHaveBeenCalledTimes(1);
	});

	it('shows whose card a folio is without its contact data', async () => {
		jest.mocked(findLeadForSale).mockResolvedValue({
			id: 'lead-1',
			leadCode: 'CM-AB12CD',
			name: 'Ana Pérez',
			phoneE164: '+526681112233',
			channel: 'whatsapp',
			utmSource: 'meta',
			utmCampaign: 'xv',
			createdAt: '2026-12-01T00:00:00.000Z',
		} as never);
		const referral = { name: 'Beto Ruiz', code: 'BETO24' };
		jest.mocked(findLeadReferral).mockResolvedValue(referral);
		const response = await GET(getContext('?view=lead&folio=CM-AB12CD'));
		expect(response.status).toBe(200);
		expect(findLeadForSale).toHaveBeenCalledWith('CM-AB12CD');
		expect((await response.json()).data).toEqual({
			leadCode: 'CM-AB12CD',
			name: 'Ana Pérez',
			origin: 'Llegó por meta / xv',
			saleSource: 'meta_whatsapp',
			referral,
			createdAt: '2026-12-01T00:00:00.000Z',
		});
	});

	it('answers with the refusal of a folio', async () => {
		jest.mocked(findLeadForSale).mockRejectedValue(
			new ApiError(404, 'lead_code_rejected', 'No existe el folio.'),
		);
		const response = await GET(getContext('?view=lead&folio=CM-AB12CD'));
		expect(response.status).toBe(404);
		expect((await response.json()).error.code).toBe('lead_code_rejected');
	});

	it('rejects an unknown view', async () => {
		const response = await GET(getContext('?view=other'));
		expect(response.status).toBe(400);
	});

	it('stops when the session is not a strong admin session', async () => {
		jest.mocked(requireAdminStrongSession).mockRejectedValue(forbidden());
		const response = await GET(getContext());
		expect(response.status).toBe(403);
		expect(listQuickSales).not.toHaveBeenCalled();
	});
});

describe('POST /quick-sales', () => {
	it('creates the sale with the acting admin and answers 201', async () => {
		jest.mocked(registerQuickSale).mockResolvedValue({
			orderId: ORDER_ID,
			orderNumber: 'CM-1',
			leadCard,
		});
		const request = createMockRequest({
			...validSale,
			customerPhone: '',
			customerEmail: '',
			leadCode: ' ',
		});
		const response = await POST(createApiContext(request) as never);
		expect(response.status).toBe(201);
		expect(requireAdminMutationAccess).toHaveBeenCalledWith(
			request,
			{},
			'commercial:quick-sales:create',
		);
		expect(registerQuickSale).toHaveBeenCalledWith(
			expect.objectContaining({
				customerName: 'Ana Pérez',
				packageId: 'esencial',
				isRetroactive: false,
				customerPhone: undefined,
				customerEmail: undefined,
				leadCode: undefined,
			}),
			{ actorId: 'admin-id', options: { after: null } },
		);
	});

	it.each([
		['a short customer name', { customerName: 'A' }],
		['a missing package', { packageId: '' }],
		['a negative amount', { amountPaid: -1 }],
		['a malformed date', { soldAt: '20/11/2026' }],
		['an unknown origin', { saleSource: 'tv' }],
		['a missing idempotency key', { idempotencyKey: undefined }],
		['an invalid invitation id', { invitationId: 'nope' }],
	])('rejects %s', async (_label, overrides) => {
		const response = await POST(
			createApiContext(createMockRequest({ ...validSale, ...overrides })) as never,
		);
		expect(response.status).toBe(400);
		expect(registerQuickSale).not.toHaveBeenCalled();
	});

	it('passes the cancellation reason of a past cancelled sale', async () => {
		jest.mocked(registerQuickSale).mockResolvedValue({
			orderId: ORDER_ID,
			orderNumber: 'CM-2',
			leadCard,
		});
		const response = await POST(
			createApiContext(
				createMockRequest({
					...validSale,
					amountPaid: 0,
					isRetroactive: true,
					cancelReason: 'Nunca pagó',
				}),
			) as never,
		);
		expect(response.status).toBe(201);
		expect(registerQuickSale).toHaveBeenCalledWith(
			expect.objectContaining({ isRetroactive: true, cancelReason: 'Nunca pagó' }),
			expect.anything(),
		);
	});

	it('rejects a too-short cancellation reason', async () => {
		const response = await POST(
			createApiContext(createMockRequest({ ...validSale, cancelReason: 'x' })) as never,
		);
		expect(response.status).toBe(400);
	});

	it('maps a service conflict to 409', async () => {
		jest.mocked(registerQuickSale).mockRejectedValue(
			new ApiError(409, 'invitation_already_sold', 'Esta invitación ya tiene la venta CM-9.'),
		);
		const response = await POST(createApiContext(createMockRequest(validSale)) as never);
		expect(response.status).toBe(409);
		expect((await response.json()).error.code).toBe('invitation_already_sold');
	});

	it('rejects a non-super-admin before reading the body', async () => {
		jest.mocked(requireAdminMutationAccess).mockRejectedValue(forbidden());
		const response = await POST(createApiContext(createMockRequest(validSale)) as never);
		expect(response.status).toBe(403);
		expect(registerQuickSale).not.toHaveBeenCalled();
	});

	it('answers 401 without a session', async () => {
		jest.mocked(requireAdminMutationAccess).mockRejectedValue(
			new ApiError(401, 'unauthorized', 'No autorizado'),
		);
		const response = await POST(createApiContext(createMockRequest(validSale)) as never);
		expect(response.status).toBe(401);
	});
});

describe('PATCH /quick-sales/[orderId]', () => {
	it('delegates the edit to the service', async () => {
		jest.mocked(updateQuickSale).mockResolvedValue({});
		const response = await PATCH(actionContext({ chargedAmount: 1500, saleSource: 'organic' }));
		expect(response.status).toBe(200);
		expect(updateQuickSale).toHaveBeenCalledWith(
			ORDER_ID,
			{ chargedAmount: 1500, saleSource: 'organic' },
			{ actorId: 'admin-id' },
		);
	});

	it('passes a client rename with the acting admin', async () => {
		jest.mocked(updateQuickSale).mockResolvedValue({});
		const response = await PATCH(actionContext({ customerName: '  María Almaguer ' }));
		expect(response.status).toBe(200);
		expect(updateQuickSale).toHaveBeenCalledWith(
			ORDER_ID,
			{ customerName: 'María Almaguer' },
			{ actorId: 'admin-id' },
		);
	});

	it('accepts null to unlink the invitation', async () => {
		jest.mocked(updateQuickSale).mockResolvedValue({});
		const response = await PATCH(actionContext({ invitationId: null }));
		expect(response.status).toBe(200);
		expect(updateQuickSale).toHaveBeenCalledWith(
			ORDER_ID,
			{ invitationId: null },
			{ actorId: 'admin-id' },
		);
	});

	it.each([
		['an empty body', {}, ORDER_ID],
		['a negative price', { chargedAmount: -1 }, ORDER_ID],
		['an unknown origin', { saleSource: 'tv' }, ORDER_ID],
		['a one-letter client name', { customerName: 'A' }, ORDER_ID],
		['an invalid order id', { chargedAmount: 10 }, 'not-a-uuid'],
	])('rejects %s', async (_label, body, orderId) => {
		const response = await PATCH(actionContext(body, orderId));
		expect(response.status).toBe(400);
		expect(updateQuickSale).not.toHaveBeenCalled();
	});

	it('maps a service error to its status', async () => {
		jest.mocked(updateQuickSale).mockRejectedValue(new ApiError(409, 'conflict', 'Cancelada'));
		const response = await PATCH(actionContext({ chargedAmount: 1500 }));
		expect(response.status).toBe(409);
	});

	it('rejects a non-super-admin', async () => {
		jest.mocked(requireAdminMutationAccess).mockRejectedValue(forbidden());
		const response = await PATCH(actionContext({ chargedAmount: 1500 }));
		expect(response.status).toBe(403);
		expect(updateQuickSale).not.toHaveBeenCalled();
	});
});

describe('POST /quick-sales/[orderId]', () => {
	const context = { actorId: 'admin-id', options: { after: null } };

	it('cancels with a refund', async () => {
		jest.mocked(cancelQuickSale).mockResolvedValue({ skippedEvents: 1, leadCard });
		const response = await postAction(
			actionContext({ action: 'cancel', reason: 'Customer withdrew', refundedAmount: 200 }),
		);
		expect(response.status).toBe(200);
		expect(cancelQuickSale).toHaveBeenCalledWith(
			ORDER_ID,
			{ reason: 'Customer withdrew', refundedAmount: 200 },
			context,
		);
	});

	it('defaults the refund to zero', async () => {
		jest.mocked(cancelQuickSale).mockResolvedValue({ skippedEvents: 0, leadCard });
		await postAction(actionContext({ action: 'cancel', reason: 'Duplicate' }));
		expect(cancelQuickSale).toHaveBeenCalledWith(
			ORDER_ID,
			{ reason: 'Duplicate', refundedAmount: 0 },
			context,
		);
	});

	it('corrects the price with a reason', async () => {
		jest.mocked(correctQuickSalePrice).mockResolvedValue({
			oldTotal: 1199,
			newTotal: 899,
		} as never);
		const response = await postAction(
			actionContext({ action: 'correct-price', newTotal: 899, reason: 'Precio acordado' }),
		);
		expect(response.status).toBe(200);
		expect(correctQuickSalePrice).toHaveBeenCalledWith(
			ORDER_ID,
			{ newTotal: 899, reason: 'Precio acordado', courtesy: false },
			context,
		);
	});

	it('makes a sale a courtesy at zero', async () => {
		jest.mocked(correctQuickSalePrice).mockResolvedValue({
			oldTotal: 899,
			newTotal: 0,
		} as never);
		await postAction(
			actionContext({
				action: 'correct-price',
				newTotal: 0,
				reason: 'Cortesía',
				courtesy: true,
			}),
		);
		expect(correctQuickSalePrice).toHaveBeenCalledWith(
			ORDER_ID,
			{ newTotal: 0, reason: 'Cortesía', courtesy: true },
			context,
		);
	});

	it('rejects a negative corrected price', async () => {
		const response = await postAction(
			actionContext({ action: 'correct-price', newTotal: -1, reason: 'Error' }),
		);
		expect(response.status).toBe(400);
		expect(correctQuickSalePrice).not.toHaveBeenCalled();
	});

	it('marks a sale as a test', async () => {
		jest.mocked(markQuickSaleAsTest).mockResolvedValue({ alreadyMarked: false });
		const response = await postAction(actionContext({ action: 'mark-test', reason: 'QA run' }));
		expect(response.status).toBe(200);
		expect(markQuickSaleAsTest).toHaveBeenCalledWith(ORDER_ID, { reason: 'QA run' }, context);
	});

	it("retries moving the client's card", async () => {
		jest.mocked(syncLeadCardFromOrder).mockResolvedValue(leadCard);
		const response = await postAction(actionContext({ action: 'sync-lead' }));
		expect(response.status).toBe(200);
		expect(syncLeadCardFromOrder).toHaveBeenCalledWith(ORDER_ID, {
			reopen: true,
			refreshValue: true,
		});
		expect((await response.json()).data).toEqual({ orderId: ORDER_ID, leadCard });
	});

	it('records a payment', async () => {
		jest.mocked(addQuickSalePayment).mockResolvedValue({ leadCard });
		const response = await postAction(
			actionContext({
				action: 'payment',
				amount: 300,
				paidAt: '2026-11-21',
				idempotencyKey: KEY,
			}),
		);
		expect(response.status).toBe(200);
		expect(addQuickSalePayment).toHaveBeenCalledWith(
			ORDER_ID,
			{ amount: 300, paidAt: '2026-11-21', idempotencyKey: KEY },
			context,
		);
	});

	it.each([
		['an unknown action', { action: 'explode' }, ORDER_ID],
		['a too-short reason', { action: 'cancel', reason: 'ab' }, ORDER_ID],
		[
			'a negative refund',
			{ action: 'cancel', reason: 'Duplicate', refundedAmount: -5 },
			ORDER_ID,
		],
		[
			'a zero payment',
			{ action: 'payment', amount: 0, paidAt: '2026-11-21', idempotencyKey: KEY },
			ORDER_ID,
		],
		[
			'a payment without a key',
			{ action: 'payment', amount: 5, paidAt: '2026-11-21' },
			ORDER_ID,
		],
		['an invalid order id', { action: 'mark-test', reason: 'QA run' }, 'nope'],
	])('rejects %s', async (_label, body, orderId) => {
		const response = await postAction(actionContext(body, orderId));
		expect(response.status).toBe(400);
		expect(cancelQuickSale).not.toHaveBeenCalled();
		expect(markQuickSaleAsTest).not.toHaveBeenCalled();
		expect(addQuickSalePayment).not.toHaveBeenCalled();
	});

	it('maps a refund rejected by the service to 400', async () => {
		jest.mocked(cancelQuickSale).mockRejectedValue(
			new ApiError(400, 'bad_request', 'Refund exceeds paid'),
		);
		const response = await postAction(
			actionContext({ action: 'cancel', reason: 'Duplicate', refundedAmount: 9999 }),
		);
		expect(response.status).toBe(400);
	});

	it('maps a missing sale to 404', async () => {
		jest.mocked(markQuickSaleAsTest).mockRejectedValue(new ApiError(404, 'not_found', 'No'));
		const response = await postAction(actionContext({ action: 'mark-test', reason: 'QA run' }));
		expect(response.status).toBe(404);
	});

	it('rejects a non-super-admin', async () => {
		jest.mocked(requireAdminMutationAccess).mockRejectedValue(forbidden());
		const response = await postAction(actionContext({ action: 'mark-test', reason: 'QA run' }));
		expect(response.status).toBe(403);
		expect(markQuickSaleAsTest).not.toHaveBeenCalled();
	});
});

jest.mock('@/lib/commercial/orders.repository', () => ({
	createSalesOrder: jest.fn(),
	registerSalesOrderDepositPurchase: jest.fn(),
	findSalesOrderByIdempotencyKey: jest.fn(),
}));

jest.mock('@/lib/commercial/customer.repository', () => ({
	findCommercialCustomerById: jest.fn(),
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

import {
	createSalesOrder,
	findSalesOrderByIdempotencyKey,
	registerSalesOrderDepositPurchase,
} from '@/lib/commercial/orders.repository';
import { findCommercialCustomerById } from '@/lib/commercial/customer.repository';
import { deliverMetaConversionEvent } from '@/lib/commercial/meta-capi/service';
import { findLeadOrderAttribution, markLeadAsPastSale } from '@/lib/tracking/lead.repository';
import { enqueueMetaCrmLeadStageEvent } from '@/lib/commercial/meta-capi/lead-stage-events';
import {
	createCommercialSalesOrder,
	markCommercialOrderDepositPaid,
} from '@/lib/commercial/orders.service';
import { normalizeReferralCode, readReferralCodeFromUrl } from '@/lib/commercial/referrals';

const mockCreateSalesOrder = jest.mocked(createSalesOrder);
const mockRegisterDeposit = jest.mocked(registerSalesOrderDepositPurchase);
const mockFindByKey = jest.mocked(findSalesOrderByIdempotencyKey);
const mockFindCustomer = jest.mocked(findCommercialCustomerById);
const mockFindAttribution = jest.mocked(findLeadOrderAttribution);

const baseOrderInput = {
	customerId: 'friend-id',
	eventType: 'boda',
	packageName: 'Premium',
	totalAmount: 1800,
	depositAmount: 900,
};

const createdOrder = {
	id: 'order-id',
	orderNumber: 'CMO-20261102-ABC123',
	customerId: 'friend-id',
	leadId: 'lead-id',
	sessionId: null,
	status: 'confirmed' as const,
	totalAmount: 1620,
	wasCreated: true,
};

function createdOrderInput() {
	return mockCreateSalesOrder.mock.calls[0][0];
}

beforeEach(() => {
	jest.clearAllMocks();
	mockFindByKey.mockResolvedValue(null);
	mockFindCustomer.mockResolvedValue(null);
	mockFindAttribution.mockResolvedValue(null);
	jest.mocked(markLeadAsPastSale).mockResolvedValue(undefined);
	mockCreateSalesOrder.mockResolvedValue(createdOrder as never);
});

describe('past sales', () => {
	it('registers a past sale with its real date and the lead flagged as past', async () => {
		mockFindAttribution.mockResolvedValue({ leadId: 'lead-id', sessionId: null } as never);

		await createCommercialSalesOrder({
			...baseOrderInput,
			leadId: 'lead-id',
			isPastSale: true,
			soldAt: '2026-03-14T12:00:00.000Z',
		});

		expect(createdOrderInput()).toEqual(
			expect.objectContaining({
				isPastSale: true,
				soldAt: '2026-03-14T12:00:00.000Z',
				totalAmount: 1800,
				discountAmount: 0,
			}),
		);
		expect(markLeadAsPastSale).toHaveBeenCalledWith('lead-id');
	});

	it('ignores the leads that came after the day of a past sale without a named lead', async () => {
		await createCommercialSalesOrder({
			...baseOrderInput,
			leadId: undefined,
			isPastSale: true,
			soldAt: '2026-03-14T12:00:00.000Z',
		});

		// Midnight of March 15 in the business time zone.
		expect(mockFindAttribution).toHaveBeenCalledWith({
			customerId: baseOrderInput.customerId,
			createdBefore: '2026-03-15T07:00:00.000Z',
		});
		expect(createdOrderInput().leadId).toBeUndefined();
	});

	it('takes the latest lead, whatever its date, on a current sale', async () => {
		await createCommercialSalesOrder({
			...baseOrderInput,
			leadId: undefined,
			soldAt: '2026-03-14T12:00:00.000Z',
		});

		expect(mockFindAttribution).toHaveBeenCalledWith({
			customerId: baseOrderInput.customerId,
		});
	});

	it('enqueues no Meta Purchase or CRM stage event when a past sale deposit is marked paid', async () => {
		mockRegisterDeposit.mockResolvedValue({
			order: { ...createdOrder, status: 'deposit_paid', isPastSale: true, amountPaid: 900 },
			conversionEvent: null,
			idempotent: false,
		} as never);

		const result = await markCommercialOrderDepositPaid({
			orderId: 'order-id',
			amountPaid: 900,
		});

		expect(result.conversionEvent).toBeNull();
		expect(deliverMetaConversionEvent).not.toHaveBeenCalled();
		expect(enqueueMetaCrmLeadStageEvent).not.toHaveBeenCalled();
	});
});

describe('new sales give no referral reward', () => {
	it('charges the full price to a prospect who came from a referral link', async () => {
		mockFindAttribution.mockResolvedValue({
			leadId: 'lead-id',
			sessionId: null,
			referredByCustomerId: 'ana-id',
			referralCodeUsed: 'ANA24',
		} as never);

		await createCommercialSalesOrder(baseOrderInput);

		const order = createdOrderInput();
		expect(order).toMatchObject({ discountAmount: 0, totalAmount: 1800 });
		expect(order).not.toHaveProperty('referredByCustomerId');
		expect(order).not.toHaveProperty('referralCodeUsed');
		expect(order).not.toHaveProperty('referrerCreditRedeemed');
	});

	it('leaves the balance of a returning customer untouched', async () => {
		mockFindCustomer.mockResolvedValue({ id: 'friend-id', referralCreditMxn: 400 } as never);

		await createCommercialSalesOrder({ ...baseOrderInput, idempotencyKey: 'key-1' });

		const order = createdOrderInput();
		expect(order).toMatchObject({ discountAmount: 0, totalAmount: 1800 });
		expect(order).not.toHaveProperty('referrerCreditRedeemed');
	});

	it('returns the stored order on a replay', async () => {
		mockFindByKey.mockResolvedValue(createdOrder as never);

		const order = await createCommercialSalesOrder({
			...baseOrderInput,
			idempotencyKey: 'key-1',
		});

		expect(order.wasCreated).toBe(false);
		expect(mockCreateSalesOrder).not.toHaveBeenCalled();
	});
});

describe('referral link capture', () => {
	it('normalizes referral codes and reads ?ref from links', () => {
		expect(normalizeReferralCode(' ana24 ')).toBe('ANA24');
		expect(normalizeReferralCode('a-1')).toBeUndefined();
		expect(readReferralCodeFromUrl('https://celebra-me.com/?ref=ana24')).toBe('ANA24');
	});
});

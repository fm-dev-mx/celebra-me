/**
 * @jest-environment node
 */
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/commercial/lead-record.service', () => ({ updateLeadStage: jest.fn() }));
jest.mock('@/lib/commercial/meta-capi/test-qa-guard', () => ({
	findTestQaClassification: jest.fn(),
}));
jest.mock('@/lib/commercial/meta-capi/lead-stage-events', () => ({
	correctPendingLeadPurchaseValue: jest.fn(),
	skipPendingLeadStageEvents: jest.fn(),
}));

import {
	findLiveSaleForLead,
	skipLeadEventsOfTestSale,
	syncLeadCardFromOrder,
	syncLeadCardsForInvitation,
} from '@/lib/commercial/lead-card-sync.service';
import { updateLeadStage } from '@/lib/commercial/lead-record.service';
import {
	correctPendingLeadPurchaseValue,
	skipPendingLeadStageEvents,
} from '@/lib/commercial/meta-capi/lead-stage-events';
import { findTestQaClassification } from '@/lib/commercial/meta-capi/test-qa-guard';
import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';

const rest = jest.mocked(supabaseRestRequest);
const update = jest.mocked(updateLeadStage);
const isTest = jest.mocked(findTestQaClassification);

/** What the database holds; each test changes only what it is about. */
let order: Record<string, unknown> | null;
let card: { stage: string; package_value: string | null };
let otherSales: { id: string; order_number: string }[];

beforeEach(() => {
	jest.resetAllMocks();
	order = {
		id: 'order-1',
		lead_id: 'lead-1',
		customer_id: 'cust-1',
		status: 'confirmed',
		total_amount: '999.00',
		amount_paid: null,
		confirmed_at: '2026-12-21T18:00:00Z',
		is_past_sale: false,
		is_courtesy: false,
		invitations: null,
	};
	card = { stage: 'new', package_value: null };
	otherSales = [];
	isTest.mockResolvedValue(null as never);
	rest.mockImplementation((async ({ pathWithQuery }: { pathWithQuery: string }) => {
		if (pathWithQuery.startsWith('leads?')) return [card];
		if (pathWithQuery.startsWith('sales_orders?lead_id=')) return otherSales;
		if (pathWithQuery.startsWith('sales_orders?invitation_id=')) return [{ id: 'order-1' }];
		return order ? [order] : [];
	}) as never);
});

describe('syncLeadCardFromOrder', () => {
	it('confirms the card with the package value', async () => {
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({
			status: 'moved',
			stage: 'order_confirmed',
		});
		expect(update).toHaveBeenCalledTimes(1);
		expect(update).toHaveBeenCalledWith(
			{ leadId: 'lead-1', stage: 'order_confirmed', packageValue: 999 },
			{ expectedStage: 'new', suppressEvents: false },
		);
	});

	it.each([
		['an embedded object', { status: 'published' }],
		['an embedded list', [{ status: 'published' }]],
	])('delivers a paid order whose invitation is published (%s)', async (_label, invitations) => {
		Object.assign(order!, { status: 'paid', amount_paid: '999.00', invitations });
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({
			status: 'moved',
			stage: 'paid_delivered',
		});
		expect(update.mock.calls.map(([input, options]) => [input.stage, options])).toEqual([
			['order_confirmed', { expectedStage: 'new', suppressEvents: false }],
			['paid_delivered', { expectedStage: 'order_confirmed', suppressEvents: false }],
		]);
	});

	it('answers that an order without a card has nothing to move', async () => {
		order!.lead_id = null;
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({ status: 'no_lead' });
		expect(update).not.toHaveBeenCalled();
	});

	it('leaves the card of a QA test order alone', async () => {
		isTest.mockResolvedValue({ id: 'qa' } as never);
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({ status: 'unchanged' });
		expect(isTest).toHaveBeenCalledWith({
			order_id: 'order-1',
			lead_id: 'lead-1',
			customer_id: 'cust-1',
		});
		expect(update).not.toHaveBeenCalled();
	});

	it.each([['is_past_sale'], ['is_courtesy']])('tells Meta nothing for %s', async (flag) => {
		order![flag] = true;
		await syncLeadCardFromOrder('order-1');
		expect(update).toHaveBeenCalledWith(
			expect.objectContaining({ stage: 'order_confirmed' }),
			expect.objectContaining({ suppressEvents: true }),
		);
	});

	it('cancels the card and stops its unsent events', async () => {
		order!.status = 'cancelled';
		card = { stage: 'paid_delivered', package_value: '999.00' };
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({
			status: 'moved',
			stage: 'order_cancelled',
		});
		expect(skipPendingLeadStageEvents).toHaveBeenCalledWith(
			'lead-1',
			['order_confirmed', 'paid'],
			expect.objectContaining({ code: 'ORDER_CANCELLED' }),
		);
	});

	it('keeps the card and its events while another sale of the client counts', async () => {
		order!.status = 'cancelled';
		card = { stage: 'order_confirmed', package_value: '999.00' };
		otherSales = [{ id: 'order-2', order_number: 'CMQ-2' }];
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({
			status: 'unchanged',
			stage: 'order_confirmed',
		});
		expect(skipPendingLeadStageEvents).not.toHaveBeenCalled();
	});

	it('corrects the unsent Purchase along with the price', async () => {
		card = { stage: 'order_confirmed', package_value: '1500.00' };
		await syncLeadCardFromOrder('order-1', { refreshValue: true });
		expect(update.mock.calls[0][0]).toMatchObject({ packageValue: 999 });
		expect(correctPendingLeadPurchaseValue).toHaveBeenCalledWith('lead-1', 999);
	});

	it('reads the card again when someone moved it meanwhile', async () => {
		update.mockImplementationOnce(async () => {
			card = { stage: 'paid_delivered', package_value: '999.00' };
			throw new ApiError(409, 'conflict', 'La ficha cambió.');
		});
		await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({
			status: 'unchanged',
			stage: 'paid_delivered',
		});
		expect(update).toHaveBeenCalledTimes(1);
	});

	describe('when something fails', () => {
		let log: jest.SpyInstance;
		beforeEach(() => {
			log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		});
		afterEach(() => log.mockRestore());

		it('reports the failure without throwing, and a retry moves the card', async () => {
			update.mockRejectedValueOnce(new Error('database down'));
			await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({ status: 'failed' });
			expect(log).toHaveBeenCalledTimes(1);
			await expect(syncLeadCardFromOrder('order-1')).resolves.toMatchObject({
				status: 'moved',
			});
		});

		it('gives up after a second conflict', async () => {
			update.mockRejectedValue(new ApiError(409, 'conflict', 'La ficha cambió.'));
			await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({ status: 'failed' });
			expect(update).toHaveBeenCalledTimes(2);
		});

		it('reports an order that no longer exists', async () => {
			order = null;
			await expect(syncLeadCardFromOrder('order-1')).resolves.toEqual({ status: 'failed' });
		});

		it('never breaks the publishing of an invitation', async () => {
			rest.mockRejectedValue(new Error('database down'));
			await expect(syncLeadCardsForInvitation('inv-1')).resolves.toBeUndefined();
			expect(log).toHaveBeenCalledTimes(1);
		});
	});
});

it('delivers the paid order of an invitation just published', async () => {
	Object.assign(order!, {
		status: 'paid',
		amount_paid: '999.00',
		invitations: { status: 'published' },
	});
	card = { stage: 'order_confirmed', package_value: '999.00' };
	await syncLeadCardsForInvitation('inv-1');
	expect(update.mock.calls.map(([input]) => input.stage)).toEqual(['paid_delivered']);
});

describe('findLiveSaleForLead', () => {
	it('passes over QA tests and leaves out the order it is asked to', async () => {
		otherSales = [
			{ id: 'qa', order_number: 'CMQ-1' },
			{ id: 'real', order_number: 'CMQ-2' },
		];
		isTest.mockImplementation((async (record: { order_id?: string }) =>
			record.order_id === 'qa' ? { id: 'mark' } : null) as never);
		await expect(findLiveSaleForLead('lead-1', 'order-1')).resolves.toEqual({
			id: 'real',
			orderNumber: 'CMQ-2',
		});
		expect(rest.mock.calls[0][0]).toMatchObject({
			pathWithQuery: expect.stringContaining(
				'&id=neq.order-1&status=in.(confirmed,deposit_paid,paid)',
			),
		});
	});
});

describe('skipLeadEventsOfTestSale', () => {
	it('stops every unsent event of the card', async () => {
		await skipLeadEventsOfTestSale('order-1');
		expect(skipPendingLeadStageEvents).toHaveBeenCalledWith(
			'lead-1',
			['qualified', 'order_confirmed', 'paid'],
			expect.objectContaining({ code: 'TEST_QA' }),
		);
	});

	it('leaves them when a real sale uses the same card', async () => {
		otherSales = [{ id: 'real', order_number: 'CMQ-2' }];
		await skipLeadEventsOfTestSale('order-1');
		expect(skipPendingLeadStageEvents).not.toHaveBeenCalled();
	});
});

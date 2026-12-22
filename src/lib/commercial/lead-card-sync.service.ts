/**
 * Moves a lead's card after a change on its order: registered, paid and delivered, or cancelled.
 * Server-only. The order is always saved first, so the sync functions never throw: a failure is
 * reported and the person can retry it.
 */
import {
	LIVE_SALE_STATUSES,
	planLeadCard,
	type LeadCardSync,
	type LeadCardSyncOptions,
} from '@/lib/commercial/lead-card-sync';
import type { LeadStage } from '@/lib/commercial/lead-record';
import { updateLeadStage } from '@/lib/commercial/lead-record.service';
import {
	correctPendingLeadPurchaseValue,
	skipPendingLeadStageEvents,
} from '@/lib/commercial/meta-capi/lead-stage-events';
import { findTestQaClassification } from '@/lib/commercial/meta-capi/test-qa-guard';
import { ApiError } from '@/lib/rsvp/core/errors';
import { safeErr } from '@/lib/server/safe-error';
import { supabaseRestRequest } from '@/lib/server/supabase';

/** A card changed by someone else in between is read and decided again, up to this many tries. */
const SYNC_ATTEMPTS = 2;

type Embedded<T> = T | T[] | null;

interface SyncedOrderRow {
	id: string;
	lead_id: string | null;
	customer_id: string | null;
	status: string;
	total_amount: number | string;
	amount_paid: number | string | null;
	confirmed_at: string | null;
	is_past_sale: boolean | null;
	is_courtesy: boolean | null;
	invitations?: Embedded<{ status: string | null }>;
}

const SYNCED_ORDER_SELECT =
	'id,lead_id,customer_id,status,total_amount,amount_paid,confirmed_at,is_past_sale,is_courtesy,invitations(status)';

export interface LiveSale {
	id: string;
	orderNumber: string;
}

/** A sale of this lead that still counts; cancelled sales, quotes and QA tests do not. */
export async function findLiveSaleForLead(
	leadId: string,
	exceptOrderId?: string,
): Promise<LiveSale | null> {
	const except = exceptOrderId ? `&id=neq.${encodeURIComponent(exceptOrderId)}` : '';
	const rows = await supabaseRestRequest<{ id: string; order_number: string }[]>({
		pathWithQuery: `sales_orders?lead_id=eq.${encodeURIComponent(leadId)}${except}&status=in.(${LIVE_SALE_STATUSES.join(',')})&select=id,order_number&order=created_at.desc&limit=20`,
		useServiceRole: true,
	});
	for (const row of rows) {
		if (!(await findTestQaClassification({ order_id: row.id })))
			return { id: row.id, orderNumber: row.order_number };
	}
	return null;
}

async function findSyncedOrder(orderId: string): Promise<SyncedOrderRow> {
	const rows = await supabaseRestRequest<SyncedOrderRow[]>({
		pathWithQuery: `sales_orders?id=eq.${encodeURIComponent(orderId)}&select=${SYNCED_ORDER_SELECT}&limit=1`,
		useServiceRole: true,
	});
	if (!rows[0]) throw new ApiError(404, 'not_found', 'No se encontró la venta.');
	return rows[0];
}

async function findCard(leadId: string) {
	const rows = await supabaseRestRequest<
		{ stage: LeadStage; package_value: number | string | null }[]
	>({
		pathWithQuery: `leads?id=eq.${encodeURIComponent(leadId)}&select=stage,package_value&limit=1`,
		useServiceRole: true,
	});
	if (!rows[0]) throw new ApiError(404, 'not_found', 'No se encontró la ficha.');
	const value = rows[0].package_value;
	return { stage: rows[0].stage, packageValue: value === null ? null : Number(value) };
}

async function moveCard(
	order: SyncedOrderRow,
	leadId: string,
	hasOtherLiveSale: boolean,
	options: LeadCardSyncOptions,
): Promise<LeadCardSync> {
	const invitation = Array.isArray(order.invitations) ? order.invitations[0] : order.invitations;
	const card = await findCard(leadId);
	const steps = planLeadCard(
		card,
		{
			status: order.status,
			totalAmount: Number(order.total_amount),
			amountPaid: Number(order.amount_paid ?? 0),
			isCourtesy: order.is_courtesy === true,
			wasConfirmed: Boolean(order.confirmed_at),
			invitationPublished: invitation?.status === 'published',
			hasOtherLiveSale,
		},
		options,
	);
	let stage = card.stage;
	for (const step of steps) {
		await updateLeadStage(
			{ leadId, ...step },
			{
				expectedStage: stage,
				// Past sales and courtesies are not conversions.
				suppressEvents: order.is_past_sale === true || order.is_courtesy === true,
			},
		);
		stage = step.stage;
	}
	return { status: steps.length > 0 ? 'moved' : 'unchanged', stage };
}

async function moveCardWithRetry(
	order: SyncedOrderRow,
	leadId: string,
	hasOtherLiveSale: boolean,
	options: LeadCardSyncOptions,
): Promise<LeadCardSync> {
	for (let attempt = 1; ; attempt += 1) {
		try {
			return await moveCard(order, leadId, hasOtherLiveSale, options);
		} catch (error) {
			const changedMeanwhile = error instanceof ApiError && error.status === 409;
			if (!changedMeanwhile || attempt >= SYNC_ATTEMPTS) throw error;
		}
	}
}

async function syncOrder(
	order: SyncedOrderRow,
	leadId: string,
	options: LeadCardSyncOptions,
): Promise<LeadCardSync> {
	const isTest = await findTestQaClassification({
		order_id: order.id,
		lead_id: leadId,
		customer_id: order.customer_id,
	});
	if (isTest) return { status: 'unchanged' };

	const isCancelled = order.status === 'cancelled';
	const stopsCounting = isCancelled || order.is_courtesy === true;
	const hasOtherLiveSale =
		stopsCounting && (await findLiveSaleForLead(leadId, order.id)) !== null;
	const result = await moveCardWithRetry(order, leadId, hasOtherLiveSale, options);
	// The card's own Purchase carries no order id, so what the order does cannot reach it.
	if (stopsCounting && !hasOtherLiveSale) {
		await skipPendingLeadStageEvents(leadId, ['order_confirmed', 'paid'], {
			code: isCancelled ? 'ORDER_CANCELLED' : 'ORDER_COURTESY',
			message: 'The sale behind this lead stage no longer counts.',
		});
	} else if (options.refreshValue && LIVE_SALE_STATUSES.includes(order.status)) {
		await correctPendingLeadPurchaseValue(leadId, Number(order.total_amount));
	}
	return result;
}

/** Reads the order as it is now and moves its lead's card to match. Never throws. */
export async function syncLeadCardFromOrder(
	orderId: string,
	options: LeadCardSyncOptions = {},
): Promise<LeadCardSync> {
	try {
		const order = await findSyncedOrder(orderId);
		if (!order.lead_id) return { status: 'no_lead' };
		return await syncOrder(order, order.lead_id, options);
	} catch (error) {
		console.error(`[lead-card-sync] Order ${orderId} did not move its card:`, safeErr(error));
		return { status: 'failed' };
	}
}

/** Publishing an invitation may complete the delivery of the sale linked to it. Never throws. */
export async function syncLeadCardsForInvitation(invitationId: string): Promise<void> {
	try {
		const orders = await supabaseRestRequest<{ id: string }[]>({
			pathWithQuery: `sales_orders?invitation_id=eq.${encodeURIComponent(invitationId)}&select=id`,
			useServiceRole: true,
		});
		for (const order of orders) await syncLeadCardFromOrder(order.id);
	} catch (error) {
		console.error(
			`[lead-card-sync] Could not read the sale of invitation ${invitationId}:`,
			safeErr(error),
		);
	}
}

/**
 * Skips the stage events a QA test sale left in the outbox. They carry no order id, so marking the
 * order does not reach them. The card itself stays where it was.
 */
export async function skipLeadEventsOfTestSale(orderId: string): Promise<void> {
	const order = await findSyncedOrder(orderId);
	if (!order.lead_id || (await findLiveSaleForLead(order.lead_id, order.id))) return;
	await skipPendingLeadStageEvents(order.lead_id, ['qualified', 'order_confirmed', 'paid'], {
		code: 'TEST_QA',
		message: 'The sale behind this lead stage is a QA test and is never sent to Meta.',
	});
}

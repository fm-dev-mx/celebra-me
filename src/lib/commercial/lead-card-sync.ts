/**
 * Rules that move a lead's card from what happened to its order. Pure and client-safe: no server
 * imports.
 */
import type { LeadStage } from '@/lib/commercial/lead-record';

/** What happened to the lead's card after a change on its order. */
export interface LeadCardSync {
	status: 'moved' | 'unchanged' | 'no_lead' | 'failed';
	/** The card's stage once synced; absent when it failed or there is no lead. */
	stage?: LeadStage;
}

export interface LeadCardState {
	stage: LeadStage;
	packageValue: number | null;
}

export interface LeadCardOrder {
	status: string;
	totalAmount: number;
	amountPaid: number;
	isCourtesy: boolean;
	/** The order was confirmed at some point; a quote never was. */
	wasConfirmed: boolean;
	invitationPublished: boolean;
	/** The same lead has another sale that still counts. */
	hasOtherLiveSale: boolean;
}

export interface LeadCardSyncOptions {
	/** A new sale or first payment brings back a card marked as lost or cancelled. */
	reopen?: boolean;
	/** The price changed: the card's package value follows even if the stage stays. */
	refreshValue?: boolean;
}

export interface LeadCardStep {
	stage: LeadStage;
	packageValue?: number;
}

/** Order statuses that count as a sale. */
export const LIVE_SALE_STATUSES: readonly string[] = ['confirmed', 'deposit_paid', 'paid'];

/** Stages an automatic change walks through, in order. `lost` and `order_cancelled` are exits. */
const FORWARD_STAGES: readonly LeadStage[] = [
	'new',
	'qualified',
	'order_confirmed',
	'paid_delivered',
];

const isClosed = (stage: LeadStage) => stage === 'lost' || stage === 'order_cancelled';

function planCancellation(card: LeadCardState, order: LeadCardOrder): LeadCardStep[] {
	const wasSale = order.wasConfirmed || order.amountPaid > 0;
	if (!wasSale || order.hasOtherLiveSale || isClosed(card.stage)) return [];
	return [{ stage: 'order_cancelled' }];
}

/** A past sale nobody remembers the price of has a zero total: that is unknown, not free. */
function orderValue(order: LeadCardOrder): number | undefined {
	return order.totalAmount > 0 || order.isCourtesy ? order.totalAmount : undefined;
}

/**
 * The stage changes an order asks of its lead's card, in the order to apply them. An automatic
 * change only advances, so a more advanced stage set by hand stays; a cancelled sale is the only
 * step back. A quote is not a sale and moves nothing.
 */
export function planLeadCard(
	card: LeadCardState,
	order: LeadCardOrder,
	options: LeadCardSyncOptions = {},
): LeadCardStep[] {
	if (order.status === 'cancelled') return planCancellation(card, order);
	if (!LIVE_SALE_STATUSES.includes(order.status)) return [];
	if (isClosed(card.stage) && !options.reopen) return [];

	const isDelivered =
		(order.status === 'paid' || order.isCourtesy) && order.invitationPublished === true;
	// The funnel reads the date of each stage, so a card never skips the confirmed one.
	const path: LeadStage[] = isDelivered
		? ['order_confirmed', 'paid_delivered']
		: ['order_confirmed'];
	const rank = FORWARD_STAGES.indexOf(card.stage);
	const pending = path.filter((stage) => FORWARD_STAGES.indexOf(stage) > rank);

	const packageValue = orderValue(order);
	if (pending.length > 0) {
		return pending.map((stage) =>
			packageValue === undefined ? { stage } : { stage, packageValue },
		);
	}
	const mayWriteValue = card.packageValue === null || options.refreshValue === true;
	if (packageValue === undefined || packageValue === card.packageValue || !mayWriteValue)
		return [];
	return [{ stage: card.stage, packageValue }];
}

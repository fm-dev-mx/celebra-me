/** State of the server events sent to Meta (CAPI) and the payments that never produced one. */

/** Failures older than this are history and no longer mark the delivery as failing today. */
export const DELIVERY_STATUS_WINDOW_DAYS = 7;

export type DeliveryMode = 'disabled' | 'test' | 'production';
export const DELIVERY_STATUSES = ['correct', 'attention', 'error', 'safe-disabled'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export interface DeliveryEventRow {
	id: string;
	order_id: string | null;
	lead_id: string | null;
	customer_id: string | null;
	event_id: string;
	status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'ambiguous';
	created_at: string;
	updated_at: string | null;
	next_attempt_at: string | null;
	claim_expires_at: string | null;
}

export interface DeliveryAttemptRow {
	conversion_event_id: string;
	attempt_number: number;
	started_at: string;
	completed_at: string | null;
	outcome: string | null;
	error_code: string | null;
	error_message: string | null;
}

export interface DeliveryRecoveryRow {
	conversion_event_id: string;
	reason: string;
	source_status: string;
	destination_status: string;
	created_at: string;
}

/** An event Meta has not received, with what was tried on it. */
export interface MetaDeliveryQueueRow {
	id: string;
	event_name: string;
	event_id: string;
	value: number | null;
	currency: string | null;
	status: Exclude<DeliveryEventRow['status'], 'sent'>;
	attempt_count: number;
	last_error_code: string | null;
	last_error_message: string | null;
	created_at: string;
	next_attempt_at: string | null;
	claimed_at: string | null;
	claim_expires_at: string | null;
	provider_events_received: number | null;
	provider_trace_id: string | null;
	attempt_history: DeliveryAttemptRow[];
	recovery_history: DeliveryRecoveryRow[];
}

export interface PaidOrderRow {
	id: string;
	order_number: string | null;
	customer_id: string | null;
	lead_id: string | null;
	status: string;
	is_past_sale: boolean | null;
	total_amount: number | string;
	amount_paid: number | string;
}

export interface OrderReference {
	id: string;
	label: string;
}

export interface MetaDelivery {
	mode: DeliveryMode;
	status: DeliveryStatus;
	/** Waiting in the queue, whatever its age. */
	waiting: number;
	/** Changed within the status window. */
	failed: number;
	unconfirmed: number;
	olderFailures: number;
	expiredClaims: number;
	scheduledRetries: number;
	/** Live orders with a recorded deposit and no deposit Purchase in the queue. */
	depositsWithoutEvent: OrderReference[];
	/** Live orders paid in full with no settlement event in the queue. */
	settlementsWithoutEvent: OrderReference[];
	/** Orders with more collected than their price. */
	overpaidOrders: OrderReference[];
}

export function deliveryMode(value: string | null | undefined): DeliveryMode {
	const mode = value?.trim().toLowerCase();
	return mode === 'test' || mode === 'production' ? mode : 'disabled';
}

/**
 * `events` holds the undelivered rows plus every Purchase and settlement. The caller leaves the QA
 * records out of both lists.
 */
export function summarizeMetaDelivery(
	events: DeliveryEventRow[],
	orders: PaidOrderRow[],
	mode: DeliveryMode,
	now: Date,
): MetaDelivery {
	const at = now.getTime();
	const since = at - DELIVERY_STATUS_WINDOW_DAYS * 86_400_000;
	const isRecent = (event: DeliveryEventRow) =>
		Date.parse(event.updated_at ?? event.created_at) >= since;
	const count = (matches: (event: DeliveryEventRow) => boolean) => events.filter(matches).length;

	const waiting = count((event) => event.status === 'pending' || event.status === 'sending');
	const failed = count((event) => event.status === 'failed' && isRecent(event));
	const unconfirmed = count((event) => event.status === 'ambiguous' && isRecent(event));

	const stored = new Set(events.map((event) => `${event.order_id}:${event.event_id}`));
	const listed = (matches: (order: PaidOrderRow) => boolean): OrderReference[] =>
		orders.filter(matches).map(({ id, order_number }) => ({ id, label: order_number ?? id }));
	// Past sales never reach Meta by design.
	const isPaidSale = (order: PaidOrderRow) =>
		(order.status === 'deposit_paid' || order.status === 'paid') && order.is_past_sale !== true;
	const total = (order: PaidOrderRow) => Number(order.total_amount);
	const paid = (order: PaidOrderRow) => Number(order.amount_paid);

	let status: DeliveryStatus = 'correct';
	if (mode === 'disabled') status = 'safe-disabled';
	else if (failed + unconfirmed > 0) status = 'error';
	else if (waiting > 0) status = 'attention';

	return {
		mode,
		status,
		waiting,
		failed,
		unconfirmed,
		olderFailures: count(
			(event) =>
				(event.status === 'failed' || event.status === 'ambiguous') && !isRecent(event),
		),
		expiredClaims: count(
			(event) =>
				event.status === 'sending' &&
				event.claim_expires_at !== null &&
				Date.parse(event.claim_expires_at) <= at,
		),
		scheduledRetries: count(
			(event) =>
				event.status === 'failed' &&
				event.next_attempt_at !== null &&
				Date.parse(event.next_attempt_at) > at,
		),
		depositsWithoutEvent: listed(
			(order) =>
				isPaidSale(order) && !stored.has(`${order.id}:purchase:${order.id}:deposit_paid`),
		),
		settlementsWithoutEvent: listed(
			(order) =>
				isPaidSale(order) &&
				total(order) > 0 &&
				paid(order) >= total(order) &&
				!stored.has(`${order.id}:order-settled:${order.id}`),
		),
		overpaidOrders: listed((order) => paid(order) > total(order)),
	};
}

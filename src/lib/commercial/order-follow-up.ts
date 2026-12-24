import type { OrderStageKey } from '@/lib/commercial/order-stages';

/** The slice of a listed order the follow-up views need. */
export interface FollowUpOrder {
	id: string;
	orderNumber: string;
	totalAmount: number;
	amountPaid: number;
	eventDate?: string | null;
	stage: OrderStageKey | null;
	dataReceived?: boolean;
	published?: boolean;
	/** Sold before it was registered. */
	isPastSale?: boolean;
}

export type PendingKind = 'data' | 'design' | 'balance';

export const PENDING_LABELS: Record<PendingKind, string> = {
	data: 'Faltan datos',
	design: 'Diseño pendiente',
	balance: 'Saldo',
};

export const balanceOf = (order: Pick<FollowUpOrder, 'totalAmount' | 'amountPaid'>) =>
	Math.max(0, order.totalAmount - order.amountPaid);

/** What is still open on an order: its invitation data, its design and its balance. */
export function pendingOf(order: FollowUpOrder): PendingKind[] {
	if (!order.stage) return [];
	const pending: PendingKind[] = [];
	const dataReceived =
		order.dataReceived ??
		(order.stage === 'data_received' ||
			order.stage === 'in_production' ||
			order.stage === 'published');
	const published = order.published ?? order.stage === 'published';
	if (!dataReceived) pending.push('data');
	if (!published) pending.push('design');
	if (balanceOf(order) > 0) pending.push('balance');
	return pending;
}

const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);

/** Whole days from `today` to the event date (negative when it already passed). */
export function daysUntil(eventDate: string, today: string): number {
	return dayNumber(eventDate) - dayNumber(today);
}

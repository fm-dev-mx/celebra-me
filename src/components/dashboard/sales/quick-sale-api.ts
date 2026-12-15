import { dashboardApi } from '@/lib/dashboard/api-client';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
import type { QuickSaleRecord, SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import { OrdersMutationError, getData, postData } from '@/components/dashboard/orders/orders-api';
import type { QuickSalePayload } from './quick-sale-form';

const BASE = '/api/dashboard/commercial/quick-sales';

export interface InvitationForSale {
	id: string;
	title: string;
	slug: string;
	eventType: string;
	clientName: string | null;
	clientEmail: string | null;
	clientWhatsapp: string | null;
	order: { id: string; orderNumber: string } | null;
}

export interface QuickSaleEdit {
	saleSource?: SaleSource;
	soldAt?: string;
	eventType?: string;
	invitationId?: string | null;
	packageId?: string;
	chargedAmount?: number;
	customerName?: string;
}

export { OrdersMutationError as QuickSaleMutationError };

export function loadRecentSales(): Promise<{ sales: QuickSaleRecord[]; summary: SalesSummary }> {
	return getData(`${BASE}?view=recent`);
}

export function loadInvitationsForSale(): Promise<InvitationForSale[]> {
	return getData(`${BASE}?view=invitations`);
}

export function createQuickSale(
	payload: QuickSalePayload,
): Promise<{ orderId: string; orderNumber: string }> {
	return postData(BASE, payload);
}

export async function editQuickSale(orderId: string, changes: QuickSaleEdit): Promise<void> {
	const result = await dashboardApi.patch<{ data: unknown }>(`${BASE}/${orderId}`, changes);
	if (!result.ok)
		throw new OrdersMutationError(
			result.message || 'No se pudo guardar. Intente de nuevo.',
			result.status,
		);
}

export type QuickSaleAction =
	| { action: 'cancel'; reason: string; refundedAmount: number }
	| { action: 'mark-test'; reason: string }
	| { action: 'correct-price'; newTotal: number; reason: string; courtesy: boolean }
	| { action: 'payment'; amount: number; paidAt: string; idempotencyKey: string };

export function runQuickSaleAction(orderId: string, body: QuickSaleAction): Promise<unknown> {
	return postData(`${BASE}/${orderId}`, body);
}

export interface PastSalesAnswer {
	rows: { line: number; key: string; action: string; detail: string }[];
	counts: Record<'load' | 'pay' | 'pending' | 'has-sale' | 'cancelled' | 'error', number>;
	/** Rows recorded by this call (always 0 in a dry run). */
	applied: number;
	/** Rows still to record; the load repeats until it is 0. */
	remaining?: number;
	failure: { line: number; key: string; message: string } | null;
}

/** `apply: false` is the dry run: it shows the plan and records nothing. */
export function sendPastSales(csv: string, apply: boolean): Promise<PastSalesAnswer> {
	return postData(`${BASE}/past-sales`, { csv, apply });
}

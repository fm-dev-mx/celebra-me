import { dashboardApi } from '@/lib/dashboard/api-client';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import type { SaleLead } from '@/lib/commercial/quick-sale/sale-lead';
import type { CustomerChoice, SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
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
	eventDate?: string | null;
	expectedUpdatedAt?: string;
}

export function loadRecentSales(
	api = dashboardApi,
): Promise<{ sales: QuickSaleRecord[]; summary: SalesSummary }> {
	return getData(`${BASE}?view=recent`, api);
}

export function loadInvitationsForSale(api = dashboardApi): Promise<InvitationForSale[]> {
	return getData(`${BASE}?view=invitations`, api);
}

/** `replayed`: an earlier attempt with the same key had already saved the sale. */
export function createQuickSale(
	payload: QuickSalePayload,
	api = dashboardApi,
): Promise<{
	orderId: string;
	orderNumber: string;
	replayed?: boolean;
	leadCard?: LeadCardSync;
}> {
	return postData(BASE, payload, api);
}

const LEAD_CODE_REJECTED = 'lead_code_rejected';

export type LeadLookup =
	| { status: 'found'; lead: SaleLead }
	| { status: 'rejected'; message: string }
	| { status: 'offline' };

/** `offline` is any failure that says nothing about the folio itself. */
export async function lookUpLead(leadCode: string, api = dashboardApi): Promise<LeadLookup> {
	const result = await api.get<{ data: SaleLead }>(
		`${BASE}?view=lead&folio=${encodeURIComponent(leadCode)}`,
	);
	if (result.ok) return { status: 'found', lead: result.data.data };
	return result.code === LEAD_CODE_REJECTED
		? { status: 'rejected', message: result.message }
		: { status: 'offline' };
}

/** Why the folio was refused when saving, to show it next to the field. */
export function leadCodeError(error: unknown): string | null {
	return error instanceof OrdersMutationError && error.code === LEAD_CODE_REJECTED
		? error.message
		: null;
}

/** Why the invitation was refused when saving, to show it next to the field. */
export function invitationError(error: unknown): string | null {
	return error instanceof OrdersMutationError && error.code === 'invitation_already_sold'
		? error.message
		: null;
}

/** A lost answer or a server error: the request may have been saved, so its key must be kept. */
export function mayHaveBeenSaved(error: unknown): boolean {
	return !(error instanceof OrdersMutationError) || error.status >= 500 || error.status === 408;
}

/** The key belongs to a sale already in the list; the form must start a new attempt. */
export function isSaleAlreadySaved(error: unknown): boolean {
	return error instanceof OrdersMutationError && error.code === 'sale_already_saved';
}

/** The key belongs to a payment already recorded; the next one needs its own. */
export function isPaymentAlreadySaved(error: unknown): boolean {
	return error instanceof OrdersMutationError && error.code === 'payment_already_saved';
}

/** Somebody changed the sale since the screen read it; nothing was saved. */
export function isSaleChanged(error: unknown): boolean {
	return error instanceof OrdersMutationError && error.code === 'sale_changed';
}

/** Why the referral code was refused when saving, to show it next to the field. */
export function referralCodeError(error: unknown): string | null {
	return error instanceof OrdersMutationError && error.code === 'referral_code_not_found'
		? error.message
		: null;
}

/** The customers to choose from when the email and the phone belong to different people. */
export function customerChoices(error: unknown): CustomerChoice[] {
	if (!(error instanceof OrdersMutationError) || error.code !== 'customer_conflict') return [];
	return (error.details as { customers?: CustomerChoice[] } | undefined)?.customers ?? [];
}

/** What a change did to the client's card; absent when it does not touch it. */
interface QuickSaleChange {
	leadCard?: LeadCardSync;
}

export async function editQuickSale(
	orderId: string,
	changes: QuickSaleEdit,
	api = dashboardApi,
): Promise<QuickSaleChange> {
	const result = await api.patch<{ data: QuickSaleChange }>(`${BASE}/${orderId}`, changes);
	if (!result.ok)
		throw new OrdersMutationError(
			result.message || 'No se pudo guardar. Intente de nuevo.',
			result.status,
			result.code,
		);
	return result.data.data;
}

export type QuickSaleAction =
	| { action: 'confirm'; expectedUpdatedAt?: string }
	| { action: 'cancel'; reason: string; refundedAmount: number; expectedUpdatedAt?: string }
	| { action: 'mark-test'; reason: string }
	| {
			action: 'correct-price';
			newTotal: number;
			reason: string;
			courtesy: boolean;
			expectedUpdatedAt?: string;
	  }
	| {
			action: 'payment';
			amount: number;
			paidAt: string;
			idempotencyKey: string;
			expectedUpdatedAt?: string;
	  };

export function runQuickSaleAction(
	orderId: string,
	body: QuickSaleAction,
	api = dashboardApi,
): Promise<QuickSaleChange> {
	return postData(`${BASE}/${orderId}`, body, api);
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

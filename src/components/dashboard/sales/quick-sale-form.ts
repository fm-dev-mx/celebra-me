/**
 * Quick sale form rules shared by the dashboard island and its tests. Client-safe: no server
 * imports.
 */
import {
	SALE_SOURCES,
	findQuickSalePackage,
	packagePriceOn,
	priceQuickSale,
	type SaleSource,
} from '@/lib/commercial/quick-sale/sale-sources';
import { LEAD_CODE_FORMAT_MESSAGE } from '@/lib/commercial/quick-sale/sale-lead';
import { normalizeLeadCode } from '@/lib/tracking/lead-origin';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';
import type { QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';

export type PaymentChoice = 'full' | 'partial' | 'none';

export interface QuickSaleFormState {
	isRetroactive: boolean;
	invitationId: string;
	/** Folio (CM-XXXXXX) of the client's card, as typed. */
	leadCode: string;
	customerName: string;
	customerPhone: string;
	customerEmail: string;
	eventType: string;
	packageId: string;
	/** Day whose price is proposed: when the client wrote. It is not saved with the sale. */
	quotedOn: string;
	/** Text as typed, in MXN. */
	chargedAmount: string;
	payment: PaymentChoice;
	/** Only read when the payment is partial. */
	amountPaid: string;
	soldAt: string;
	saleSource: SaleSource | '';
	/** Only for a past sale: the client dropped out or never paid. */
	isCancelled: boolean;
	cancelReason: string;
}

export interface QuickSalePayload {
	invitationId?: string;
	leadCode?: string;
	customerName: string;
	customerPhone?: string;
	customerEmail?: string;
	/** Chosen when the email and the phone belong to different customers. */
	customerId?: string;
	eventType: string;
	packageId: string;
	chargedAmount: number;
	amountPaid: number;
	soldAt: string;
	saleSource: SaleSource;
	isRetroactive: boolean;
	idempotencyKey: string;
	cancelReason?: string;
	/** Saved as a quote: the client has not said yes. */
	isQuote?: boolean;
	eventDate?: string;
	/** Code of the client who recommended this one. The server applies its discount. */
	/** Blank: nobody is rewarded, not even who shared the link the client came from. */
	referralCode?: string;
	applyReferrerCredit?: boolean;
}

export type QuickSaleFormErrors = Partial<Record<keyof QuickSaleFormState, string>>;

export function todayInCommercialZone(now: Date = new Date()): string {
	return now.toLocaleDateString('en-CA', { timeZone: COMMERCIAL_TIME_ZONE });
}

/** The price proposed for a package on a day, as form text; empty when it has none. */
export function proposedPrice(packageId: string, day: string): string {
	const price = packagePriceOn(packageId, day);
	return price === null ? '' : String(price);
}

export function emptyQuickSaleForm(today: string): QuickSaleFormState {
	return {
		isRetroactive: false,
		invitationId: '',
		leadCode: '',
		customerName: '',
		customerPhone: '',
		customerEmail: '',
		eventType: 'xv',
		packageId: 'completa',
		quotedOn: today,
		chargedAmount: proposedPrice('completa', today),
		payment: 'full',
		amountPaid: '',
		soldAt: today,
		saleSource: '',
		isCancelled: false,
		cancelReason: '',
	};
}

/** `1899`, `1899.50` or `.50`: a dot with at most two decimals. */
const PLAIN_AMOUNT = /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/;
/** `1,899` or `1,899.50`. */
const COMMA_THOUSANDS = /^\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?$/;
/** `1.899`: no peso amount has three decimals, so the dot separates thousands. */
const DOT_THOUSANDS = /^[1-9]\d{0,2}(?:\.\d{3})+$/;

/** Empty text is zero; an amount that can be read two ways, or none, is null. */
export function parseMoney(text: string): number | null {
	const cleaned = text.replace(/[$\s]/g, '');
	if (cleaned === '') return 0;
	if (PLAIN_AMOUNT.test(cleaned)) return Number(cleaned);
	if (COMMA_THOUSANDS.test(cleaned)) return Number(cleaned.replaceAll(',', ''));
	if (DOT_THOUSANDS.test(cleaned)) return Number(cleaned.replaceAll('.', ''));
	return null;
}

/** A past sale registered as cancelled: nothing was paid. */
export function cancelledPastSale(form: QuickSaleFormState): boolean {
	return form.isRetroactive && form.isCancelled;
}

function paidAmount(form: QuickSaleFormState, charged: number): number | null {
	if (cancelledPastSale(form)) return 0;
	if (form.payment === 'full') return charged;
	if (form.payment === 'none') return 0;
	return parseMoney(form.amountPaid);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function amountErrors(form: QuickSaleFormState, errors: QuickSaleFormErrors): void {
	const charged = parseMoney(form.chargedAmount);
	if (charged === null) {
		errors.chargedAmount = 'Escriba el precio con números, por ejemplo 1899.';
		return;
	}
	if (charged === 0 && !form.isRetroactive) {
		errors.chargedAmount = 'Escriba el precio cobrado.';
		return;
	}
	const paid = paidAmount(form, charged);
	if (paid === null) errors.amountPaid = 'Escriba el monto con números, por ejemplo 500.';
	else if (form.payment === 'partial' && paid <= 0)
		errors.amountPaid = 'Escriba cuánto pagó el cliente.';
	else if (paid > charged) errors.amountPaid = 'Lo pagado no puede ser mayor al precio cobrado.';
}

export function validateQuickSaleForm(
	form: QuickSaleFormState,
	today: string,
): QuickSaleFormErrors {
	const errors: QuickSaleFormErrors = {};
	if (form.leadCode.trim() && !normalizeLeadCode(form.leadCode))
		errors.leadCode = LEAD_CODE_FORMAT_MESSAGE;
	if (form.customerName.trim().length < 2) errors.customerName = 'Escriba el nombre del cliente.';
	const email = form.customerEmail.trim();
	if (email && !EMAIL_PATTERN.test(email)) errors.customerEmail = 'Correo inválido.';
	if (!form.eventType) errors.eventType = 'Elija el tipo de evento.';
	if (!findQuickSalePackage(form.packageId)) errors.packageId = 'Elija un paquete.';
	if (!/^\d{4}-\d{2}-\d{2}$/.test(form.soldAt)) errors.soldAt = 'Elija la fecha de la venta.';
	else if (form.soldAt > today) errors.soldAt = 'La fecha no puede ser futura.';
	if (!form.isRetroactive && !form.saleSource) errors.saleSource = 'Elija el origen de la venta.';
	amountErrors(form, errors);
	if (cancelledPastSale(form) && form.cancelReason.trim().length < 3)
		errors.cancelReason = 'Escriba el motivo de la cancelación.';
	return errors;
}

export function buildQuickSalePayload(
	form: QuickSaleFormState,
	idempotencyKey: string,
): QuickSalePayload {
	const charged = parseMoney(form.chargedAmount) ?? 0;
	const saleSource: SaleSource =
		form.saleSource && SALE_SOURCES.includes(form.saleSource) ? form.saleSource : 'unknown';
	const leadCode = normalizeLeadCode(form.leadCode);
	return {
		...(leadCode ? { leadCode } : {}),
		invitationId: form.invitationId || undefined,
		customerName: form.customerName.trim(),
		customerPhone: form.customerPhone.trim() || undefined,
		customerEmail: form.customerEmail.trim() || undefined,
		eventType: form.eventType,
		packageId: form.packageId,
		chargedAmount: charged,
		amountPaid: paidAmount(form, charged) ?? 0,
		soldAt: form.soldAt,
		saleSource,
		isRetroactive: form.isRetroactive,
		idempotencyKey,
		...(cancelledPastSale(form) ? { cancelReason: form.cancelReason.trim() } : {}),
	};
}

/** «Descuento de $400 sobre $2,299» when a catalog sale is charged below its price. */
export function discountHint(packageId: string, chargedText: string): string | null {
	const charged = parseMoney(chargedText);
	if (!charged) return null;
	const pricing = priceQuickSale(packageId, charged);
	if (pricing.discountAmount <= 0) return null;
	return `Descuento de ${formatMoney(pricing.discountAmount)} sobre ${formatMoney(pricing.listAmount)}`;
}

const moneyFormatter = new Intl.NumberFormat('es-MX', {
	style: 'currency',
	currency: 'MXN',
	maximumFractionDigits: 2,
	minimumFractionDigits: 0,
});

export function formatMoney(value: number): string {
	return moneyFormatter.format(value);
}

export type SaleStatusKey =
	'test' | 'cancelled' | 'courtesy' | 'unknown-price' | 'paid' | 'partial' | 'unpaid';

export const SALE_STATUS_LABELS: Record<SaleStatusKey, string> = {
	test: 'Prueba (QA)',
	cancelled: 'Cancelada',
	courtesy: 'Cortesía',
	'unknown-price': 'Precio desconocido',
	paid: 'Pagada',
	partial: 'Pago parcial',
	unpaid: 'Sin pago',
};

export function saleStatus(
	sale: Pick<
		QuickSaleRecord,
		'isTestQa' | 'status' | 'totalAmount' | 'amountPaid' | 'isCourtesy'
	>,
): SaleStatusKey {
	if (sale.isTestQa) return 'test';
	if (sale.status === 'cancelled') return 'cancelled';
	if (sale.isCourtesy) return 'courtesy';
	if (sale.totalAmount <= 0) return 'unknown-price';
	if (sale.amountPaid >= sale.totalAmount) return 'paid';
	return sale.amountPaid > 0 ? 'partial' : 'unpaid';
}

export function balanceDue(sale: Pick<QuickSaleRecord, 'totalAmount' | 'amountPaid'>): number {
	return Math.max(0, Math.round((sale.totalAmount - sale.amountPaid) * 100) / 100);
}

const MONTH_LABEL = new Intl.DateTimeFormat('es-MX', {
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC',
});

/** `2026-11` → «noviembre de 2026». */
export function monthLabel(month: string): string {
	const [year, monthNumber] = month.split('-').map(Number);
	if (!year || !monthNumber) return month;
	return MONTH_LABEL.format(new Date(Date.UTC(year, monthNumber - 1, 15)));
}

/** `2026-11-29T12:00:00Z` → `29/11/2026` in business time. */
export function saleDateLabel(iso: string | null): string {
	if (!iso) return 'Sin fecha';
	return new Date(iso).toLocaleDateString('es-MX', {
		timeZone: COMMERCIAL_TIME_ZONE,
		day: '2-digit',
		month: '2-digit',
		year: 'numeric',
	});
}

/** The `YYYY-MM-DD` of a stored sale date in business time, for the edit form. */
export function saleDateInput(iso: string | null): string {
	if (!iso) return '';
	return new Date(iso).toLocaleDateString('en-CA', { timeZone: COMMERCIAL_TIME_ZONE });
}

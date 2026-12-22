/**
 * What the new order form adds to the sale rules: one box for the folio or the phone, no payment
 * chosen beforehand, and data filled in from the client. Prices, amounts and the request itself
 * come from `quick-sale-form.ts`.
 */
import {
	emptyQuickSaleForm,
	parseMoney,
	proposedPrice,
	validateQuickSaleForm,
	type PaymentChoice,
	type QuickSaleFormState,
	type QuickSalePayload,
} from '@/components/dashboard/sales/quick-sale-form';
import type { InvitationForSale } from '@/components/dashboard/sales/quick-sale-api';
import type { OrderDraft, OrderDraftField } from '@/lib/client/order-draft';
import type { ClientDetail } from '@/lib/commercial/client-view';
import { normalizeCommercialPhone } from '@/lib/commercial/phone';
import type { LeadReferral, SaleLead } from '@/lib/commercial/quick-sale/sale-lead';
import { SALE_SOURCES } from '@/lib/commercial/quick-sale/sale-sources';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';
import { normalizeLeadCode } from '@/lib/tracking/lead-origin';

export interface OrderFormState extends Record<OrderDraftField, string> {
	isRetroactive: boolean;
	/** Empty until the person answers: a payment is never assumed. */
	payment: PaymentChoice | '';
	amountPaid: string;
}

export type OrderFormErrors = Partial<Record<keyof OrderFormState, string>>;

const PHONE_MESSAGE = 'Al teléfono le faltan o le sobran números. Escriba los 10.';

/** A folio has letters and a phone does not. */
export function contactKind(contact: string): 'empty' | 'folio' | 'phone' {
	if (!contact.trim()) return 'empty';
	return /[a-z]/i.test(contact) ? 'folio' : 'phone';
}

/** The folio or the 10 digits to look for; null while the contact is incomplete. */
export function contactKey(contact: string): string | null {
	const key =
		contactKind(contact) === 'folio'
			? normalizeLeadCode(contact)
			: normalizeCommercialPhone(contact)?.national;
	return key ?? null;
}

const IDENTITY_DEFAULTS = {
	customerName: '',
	customerPhone: '',
	customerEmail: '',
	eventType: 'xv',
	saleSource: 'unknown',
	referralCode: '',
} satisfies Partial<Record<OrderDraftField, string>>;
type Identity = Partial<Record<keyof typeof IDENTITY_DEFAULTS, string>>;

/** Puts in a client's data, or takes out the previous one's, never over what the person wrote. */
export function applyIdentity(
	form: OrderFormState,
	identity: Identity,
	edited: readonly OrderDraftField[],
): OrderFormState {
	const next = { ...form };
	for (const field of Object.keys(IDENTITY_DEFAULTS) as (keyof typeof IDENTITY_DEFAULTS)[])
		if (!edited.includes(field)) next[field] = identity[field] ?? IDENTITY_DEFAULTS[field];
	return next;
}

export function identityOf(detail: ClientDetail | null, lead: SaleLead | null): Identity {
	const client = detail?.client;
	const eventType = client?.eventType;
	return {
		customerName: client?.name ?? lead?.name ?? undefined,
		customerPhone: client?.phone ?? undefined,
		customerEmail: client?.email ?? undefined,
		eventType: eventType && EVENT_TYPE_LABELS[eventType] ? eventType : undefined,
		saleSource: lead?.saleSource ?? undefined,
		referralCode: lead?.referral?.code,
	};
}

/** The folio still waiting for its order. */
export function prospectFolio({ client, openLead, orders }: ClientDetail): string | null {
	return openLead?.leadCode ?? (orders.length === 0 ? client.folio : null);
}

export function emptyOrderForm(today: string): OrderFormState {
	return {
		...IDENTITY_DEFAULTS,
		contact: '',
		packageId: 'completa',
		quotedOn: today,
		chargedAmount: proposedPrice('completa', today),
		soldAt: today,
		invitationId: '',
		orderStatus: 'confirmed',
		eventDate: '',
		useCredit: '',
		cancelReason: '',
		isRetroactive: false,
		payment: '',
		amountPaid: '',
	};
}

/**
 * Links the invitation the order is for. Its data fills only what is still empty; the person
 * already chose the rest.
 */
export function invitationFields(
	form: OrderFormState,
	edited: readonly OrderDraftField[],
	invitationId: string,
	invitation: InvitationForSale | undefined,
): Partial<Record<OrderDraftField, string>> {
	const filled: Partial<Record<OrderDraftField, string>> = { invitationId };
	if (!invitation) return filled;
	if (!form.customerName && invitation.clientName) filled.customerName = invitation.clientName;
	if (!form.customerEmail && invitation.clientEmail)
		filled.customerEmail = invitation.clientEmail;
	if (!form.customerPhone && invitation.clientWhatsapp)
		filled.customerPhone = invitation.clientWhatsapp;
	if (!edited.includes('eventType') && EVENT_TYPE_LABELS[invitation.eventType])
		filled.eventType = invitation.eventType;
	return filled;
}

export function orderFormFromClient(detail: ClientDetail, today: string): OrderFormState {
	const { phone } = detail.client;
	const contact = prospectFolio(detail) ?? (phone && contactKey(phone) ? phone : '');
	return applyIdentity({ ...emptyOrderForm(today), contact }, identityOf(detail, null), []);
}

/** A day nobody wrote is today's again, with its price, when the draft is from another day. */
export function orderFormFromDraft(draft: OrderDraft, today: string): OrderFormState {
	const { fields, edited, isRetroactive } = draft;
	const form = { ...emptyOrderForm(today), ...fields, isRetroactive };
	if (!edited.includes('soldAt')) form.soldAt = today;
	if (edited.includes('quotedOn')) return form;
	if (form.quotedOn !== today && !edited.includes('chargedAmount'))
		form.chargedAmount = proposedPrice(form.packageId, today);
	return { ...form, quotedOn: today };
}

/**
 * `foundFolio`: the prospect the phone belongs to, so its card is not left behind.
 * `isForAnother`: the order is for someone else, so not even the folio typed goes with it.
 */
export function toSaleForm(
	form: OrderFormState,
	foundFolio: string | null,
	isForAnother = false,
): QuickSaleFormState {
	const kind = contactKind(form.contact);
	const folio = kind === 'folio' ? form.contact : (foundFolio ?? '');
	return {
		...emptyQuickSaleForm(form.soldAt),
		isRetroactive: form.isRetroactive,
		isCancelled: form.isRetroactive && form.cancelReason.trim() !== '',
		cancelReason: form.cancelReason,
		invitationId: form.invitationId,
		leadCode: isForAnother ? '' : folio,
		customerName: form.customerName,
		customerPhone: kind === 'phone' ? form.contact : form.customerPhone,
		customerEmail: form.customerEmail,
		eventType: form.eventType,
		packageId: form.packageId,
		quotedOn: form.quotedOn,
		chargedAmount: form.chargedAmount,
		payment: form.payment || 'none',
		amountPaid: form.amountPaid,
		soldAt: form.soldAt,
		saleSource: SALE_SOURCES.find((source) => source === form.saleSource) ?? 'unknown',
	};
}

/**
 * What a past sale cannot be: a quote, or an order with a reward. `referral`: who recommended the
 * client; without their code or another, the order says that nobody is rewarded.
 */
export function toOrderExtras(
	form: OrderFormState,
	referral: LeadReferral | null,
): Partial<QuickSalePayload> {
	const eventDate = form.eventDate ? { eventDate: form.eventDate } : {};
	if (form.isRetroactive) return eventDate;
	const referralCode = form.referralCode.trim().toUpperCase();
	return {
		...eventDate,
		...(referralCode || referral ? { referralCode } : {}),
		// A quote never spends the client's credit: it may not become a sale.
		...(form.orderStatus === 'quoted'
			? { isQuote: true }
			: form.useCredit && { applyReferrerCredit: true }),
	};
}

/** Orders saved before any payment: nobody owes them yet, or the server still has to price them. */
function paymentRefusal(form: OrderFormState): string | null {
	if (!form.payment || form.payment === 'none') return null;
	if (form.isRetroactive)
		return form.cancelReason.trim()
			? 'Una venta cancelada se guarda sin pago. Elija «Aún no».'
			: null;
	if (form.orderStatus === 'quoted')
		return 'Una cotización se guarda sin pago. Confirme el pedido y después registre el pago.';
	return form.referralCode.trim() || form.useCredit
		? 'Guarde primero el pedido sin pago: el descuento cambia el total. Después registre el pago.'
		: null;
}

export function validateOrderForm(form: OrderFormState, today: string): OrderFormErrors {
	const { leadCode, ...found } = validateQuickSaleForm(toSaleForm(form, null), today);
	const errors: OrderFormErrors = found;
	if (leadCode) errors.contact = leadCode;
	const isPhone = contactKind(form.contact) === 'phone';
	if (isPhone && !contactKey(form.contact)) errors.contact = PHONE_MESSAGE;
	if (!isPhone && form.customerPhone.trim() && !normalizeCommercialPhone(form.customerPhone))
		errors.customerPhone = PHONE_MESSAGE;
	const refusal = paymentRefusal(form);
	if (!form.payment) errors.payment = 'Indique si ya pagó.';
	else if (refusal) errors.payment = refusal;
	else if (form.payment === 'full' && parseMoney(form.chargedAmount) === 0)
		errors.chargedAmount = 'Escriba el precio para registrar el pago.';
	return errors;
}

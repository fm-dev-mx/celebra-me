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
} from '@/components/dashboard/sales/quick-sale-form';
import type { OrderDraft, OrderDraftField } from '@/lib/client/order-draft';
import type { ClientDetail } from '@/lib/commercial/client-view';
import { normalizeCommercialPhone } from '@/lib/commercial/phone';
import type { SaleLead } from '@/lib/commercial/quick-sale/sale-lead';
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
		isRetroactive: false,
		payment: '',
		amountPaid: '',
	};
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

/** `foundFolio`: the prospect the phone belongs to, so its card is not left behind. */
export function toSaleForm(form: OrderFormState, foundFolio: string | null): QuickSaleFormState {
	const kind = contactKind(form.contact);
	return {
		...emptyQuickSaleForm(form.soldAt),
		isRetroactive: form.isRetroactive,
		invitationId: form.invitationId,
		leadCode: kind === 'folio' ? form.contact : (foundFolio ?? ''),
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

export function validateOrderForm(form: OrderFormState, today: string): OrderFormErrors {
	const { leadCode, ...found } = validateQuickSaleForm(toSaleForm(form, null), today);
	const errors: OrderFormErrors = found;
	if (leadCode) errors.contact = leadCode;
	const isPhone = contactKind(form.contact) === 'phone';
	if (isPhone && !contactKey(form.contact)) errors.contact = PHONE_MESSAGE;
	if (!isPhone && form.customerPhone.trim() && !normalizeCommercialPhone(form.customerPhone))
		errors.customerPhone = PHONE_MESSAGE;
	if (!form.payment) errors.payment = 'Indique si ya pagó.';
	else if (form.payment === 'full' && parseMoney(form.chargedAmount) === 0)
		errors.chargedAmount = 'Escriba el precio para registrar el pago.';
	return errors;
}

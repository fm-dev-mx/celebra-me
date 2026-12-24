/**
 * Checks the folio (CM-XXXXXX) written on a sale: it exists, no other sale uses it and its card
 * belongs to the sale's client. Server-only; writes nothing about the sale.
 */
import {
	findCommercialCustomerById,
	findCommercialCustomerByReferralCode,
	findCommercialLeadByCode,
	updateCommercialCustomerAttributes,
} from '@/lib/commercial/customer.repository';
import type { CommercialCustomer, CommercialLeadCandidate } from '@/lib/commercial/customer.types';
import { findLiveSaleForLead } from '@/lib/commercial/lead-card-sync.service';
import { normalizeCommercialEmail, normalizeCommercialPhone } from '@/lib/commercial/phone';
import { ApiError } from '@/lib/rsvp/core/errors';
import { normalizeLeadCode } from '@/lib/tracking/lead-origin';
import { safeErr } from '@/lib/server/safe-error';
import { LEAD_CODE_FORMAT_MESSAGE, type LeadReferral } from './sale-lead';

/** One code for every refusal, so the form shows the message next to the folio. */
function rejected(status: number, message: string): ApiError {
	return new ApiError(status, 'lead_code_rejected', message);
}

export async function findLeadForSale(folio: string): Promise<CommercialLeadCandidate> {
	const leadCode = normalizeLeadCode(folio);
	if (!leadCode) throw rejected(400, LEAD_CODE_FORMAT_MESSAGE);
	const lead = await findCommercialLeadByCode(leadCode);
	if (!lead) {
		throw rejected(404, `No existe el folio ${leadCode}. Revíselo o deje el campo vacío.`);
	}
	const sale = await findLiveSaleForLead(lead.id);
	if (sale) throw rejected(409, `El folio ${leadCode} ya está en la venta ${sale.orderNumber}.`);
	return lead;
}

/**
 * Who recommended the client, for the form to fill in their code. A failed lookup shows nobody:
 * the order then follows the link by itself.
 */
export async function findLeadReferral(
	lead: CommercialLeadCandidate,
): Promise<LeadReferral | null> {
	const { referredByCustomerId, referralCodeUsed, customerId } = lead;
	if (!referredByCustomerId && !referralCodeUsed) return null;
	try {
		const referrer = referredByCustomerId
			? await findCommercialCustomerById(referredByCustomerId)
			: await findCommercialCustomerByReferralCode(referralCodeUsed ?? '');
		if (!referrer?.referralCode || referrer.id === customerId) return null;
		return { name: referrer.displayName, code: referrer.referralCode };
	} catch (error) {
		console.error('[sale-lead] Referrer lookup failed:', safeErr(error));
		return null;
	}
}

export interface SaleClient {
	customerName: string;
	customerPhone?: string;
	customerEmail?: string;
}

/** Whether a contact matches; null when the two sides share no kind of contact to compare. */
function sharesContact(
	saved: { phoneE164?: string | null; email?: string | null },
	client: SaleClient,
): boolean | null {
	const phone = normalizeCommercialPhone(client.customerPhone)?.e164;
	const email = normalizeCommercialEmail(client.customerEmail);
	const savedEmail = normalizeCommercialEmail(saved.email ?? undefined);
	if (phone && phone === saved.phoneE164) return true;
	if (email && email === savedEmail) return true;
	return (phone && saved.phoneE164) || (email && savedEmail) ? false : null;
}

/**
 * One matching contact is enough: that is how an earlier sale found the customer, and it leaves
 * the other contact as it was. Names decide only when there is no contact to compare, because two
 * people can share one.
 */
export function isSameCustomer(customer: CommercialCustomer, client: SaleClient): boolean {
	const sameContact = sharesContact(customer, client);
	if (sameContact !== null) return sameContact;
	const plain = (name: string) => name.trim().toLocaleLowerCase('es-MX');
	return plain(customer.displayName) === plain(client.customerName);
}

/**
 * A card nobody owns yet still carries the contact the person wrote from. Its name is not compared:
 * it is often a WhatsApp nickname.
 */
function assertUnownedLeadMatches(lead: CommercialLeadCandidate, client: SaleClient): void {
	const phoneE164 =
		lead.phoneE164 ?? normalizeCommercialPhone(lead.phone ?? undefined)?.e164 ?? null;
	if (sharesContact({ phoneE164, email: lead.email }, client) !== false) return;
	const owner = lead.name?.trim() || 'otra persona';
	throw rejected(
		409,
		`El folio ${lead.leadCode} es de ${owner}, con otro WhatsApp o correo. Corrija el folio, escriba el contacto de esa ficha, o deje el folio vacío.`,
	);
}

/**
 * The customer a card already belongs to, or null when nobody owns it yet. Another client's card
 * is refused before anything is saved.
 */
export async function findLeadCustomer(
	lead: CommercialLeadCandidate,
	client: SaleClient & { customerId?: string },
	isPastClient: boolean,
): Promise<CommercialCustomer | null> {
	const customer = lead.customerId ? await findCommercialCustomerById(lead.customerId) : null;
	if (!customer) {
		assertUnownedLeadMatches(lead, client);
		return null;
	}
	const isClient = client.customerId
		? client.customerId === customer.id
		: isSameCustomer(customer, client);
	if (!isClient) {
		throw rejected(
			409,
			`El folio ${lead.leadCode} es de ${customer.displayName}, no de este cliente. Corrija el folio, escriba el WhatsApp o correo de ${customer.displayName}, o deje el folio vacío.`,
		);
	}
	if (!isPastClient || customer.isPastClient) return customer;
	return (
		(await updateCommercialCustomerAttributes({ customerId: customer.id, isPastClient })) ??
		customer
	);
}

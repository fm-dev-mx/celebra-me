/**
 * What a folio (CM-XXXXXX) tells about a sale: whose card it is and where the client came from.
 * Client-safe: no server imports.
 */
import type { CommercialLeadCandidate } from '@/lib/commercial/customer.types';
import type { SaleSource } from './sale-sources';

/** Who shared the link the client came from, and the code that rewards them. */
export interface LeadReferral {
	name: string;
	code: string;
}

/** The card behind a folio, as the sale form shows it. */
export interface SaleLead {
	leadCode: string;
	name: string | null;
	/** Where the client came from, ready to read. */
	origin: string;
	/** The sale origin it suggests; null when the card does not make it clear. */
	saleSource: SaleSource | null;
	/** Null when nobody recommended the client, or it could not be looked up. */
	referral: LeadReferral | null;
	createdAt: string | null;
}

export const LEAD_CODE_FORMAT_MESSAGE =
	'El folio lleva CM- y 6 letras o números, por ejemplo CM-AB12CD.';

const META_SOURCES = new Set(['meta', 'facebook', 'fb', 'instagram', 'ig']);
const PAID_MEDIUM = /^(?:paid|cpc|ppc|cpm|ads?)(?:$|[_\s-])/;
const ORGANIC_MEDIUM = /^(?:organic|social|post|bio)(?:$|[_\s-])/;

type LeadOriginFields = Pick<
	CommercialLeadCandidate,
	| 'channel'
	| 'utmSource'
	| 'utmMedium'
	| 'utmCampaign'
	| 'referredByCustomerId'
	| 'referralCodeUsed'
>;

const plain = (value: string | null | undefined) => value?.trim().toLowerCase() ?? '';

/** Only a clear origin is suggested; the person chooses when the card leaves it in doubt. */
export function saleSourceFromLead(lead: LeadOriginFields): SaleSource | null {
	if (lead.referredByCustomerId || lead.referralCodeUsed) return 'referral';
	const source = plain(lead.utmSource);
	const medium = plain(lead.utmMedium);
	if (ORGANIC_MEDIUM.test(medium)) return 'organic';
	// Per-ad codes store the platform «meta» as the source and no medium.
	const isMetaAd = META_SOURCES.has(source) && (source === 'meta' || PAID_MEDIUM.test(medium));
	return isMetaAd && lead.channel === 'whatsapp' ? 'meta_whatsapp' : null;
}

export function describeLeadOrigin(lead: LeadOriginFields): string {
	if (lead.referredByCustomerId || lead.referralCodeUsed) return 'Llegó por recomendación';
	const parts = [lead.utmSource, lead.utmMedium, lead.utmCampaign]
		.map((part) => part?.trim())
		.filter(Boolean);
	return parts.length > 0 ? `Llegó por ${parts.join(' / ')}` : 'Sin campaña registrada';
}

export function toSaleLead(lead: CommercialLeadCandidate, referral: LeadReferral | null): SaleLead {
	return {
		leadCode: lead.leadCode,
		name: lead.name?.trim() || null,
		origin: describeLeadOrigin(lead),
		saleSource: saleSourceFromLead(lead),
		referral,
		createdAt: lead.createdAt ?? null,
	};
}

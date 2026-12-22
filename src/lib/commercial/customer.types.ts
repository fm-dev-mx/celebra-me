export interface LeadCandidate {
	id: string;
	leadCode: string;
	channel: string;
	status: string;
	/** Sales stage (`LEAD_STAGES`); `status` stays at `new` and says nothing about progress. */
	stage?: string | null;
	customerId?: string | null;
	name?: string | null;
	email?: string | null;
	phone?: string | null;
	phoneE164?: string | null;
	eventType?: string | null;
	packageInterest?: string | null;
	utmSource?: string | null;
	utmMedium?: string | null;
	utmCampaign?: string | null;
	createdAt?: string | null;
}

export interface CommercialLeadCandidate extends LeadCandidate {
	isPastSale?: boolean;
	referredByCustomerId?: string | null;
	referralCodeUsed?: string | null;
	referrerExternalId?: string | null;
}

export interface CommercialCustomer {
	id: string;
	displayName: string;
	email?: string | null;
	phoneE164?: string | null;
	referralCode: string;
	city?: string | null;
	country: string;
	isPastClient: boolean;
	referralCreditMxn: number;
}

export type Customer = Pick<
	CommercialCustomer,
	'id' | 'displayName' | 'email' | 'phoneE164' | 'city'
> &
	Partial<
		Pick<CommercialCustomer, 'referralCode' | 'country' | 'isPastClient' | 'referralCreditMxn'>
	>;

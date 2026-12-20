import type { PromoPackageId } from '@/data/promo-campaign.data';

export interface HeroData {
	/** Shown while no promo is active; the promo label takes its place otherwise. */
	eyebrow: string;
	title: string;
	/** Words of the title set in italics. */
	titleEmphasis: string;
	subtitle: string;
	/** Text after the starting price, which comes from the promo module. */
	priceSuffix: string;
	paymentNote: string;
	demosCtaLabel: string;
	whatsappLabel: string;
	/** Hint under the three phones; each phone opens its full demo. */
	phonesHint: string;
}

interface PricingTierDetail {
	label: string;
	value: string;
}

/**
 * Package card copy. Names, prices, promo codes and WhatsApp messages are resolved from
 * `src/data/promo-campaign.data.ts` through `packageId`.
 */
/** One icon tile of the price card; the icon name maps to a path in LandingPricing.astro. */
interface PricingHighlight {
	icon: 'design' | 'pass' | 'rsvp' | 'album';
	label: string;
	note: string;
}

interface PricingTier {
	packageId: PromoPackageId;
	badge?: string;
	isPrimary?: boolean;
	isExclusive?: boolean;
	/** Lead-in for incremental tiers, e.g. "Todo lo de Invitación Digital de Autor, más:". */
	includesFrom?: string;
	/** The few points shown on the card; `includes` then holds the rest, behind a disclosure. */
	highlights?: PricingHighlight[];
	/** Short reassurance shown next to the delivery time. */
	assurance?: string;
	includes: string[];
	details: PricingTierDetail[];
}

export interface PricingData {
	eyebrow?: string;
	title: string;
	intro?: string;
	extras?: {
		title: string;
		items: string[];
	};
	tiers: PricingTier[];
}

/** Anonymous client quote: role and event type only, never the client name. */
export interface TestimonialItem {
	text: string;
	role: string;
	eventLabel?: string;
}

export interface TestimonialsData {
	eyebrow?: string;
	title: string;
	subtitle?: string;
	testimonials: TestimonialItem[];
	notice?: string;
	proofLine?: string;
}

export interface FAQData {
	pretitle?: string;
	title: string;
	subtitle?: string;
	faqs: Array<{
		question: string;
		answer: string;
	}>;
	helpSection?: {
		title: string;
		description: string;
		cta: string;
	};
}

export interface ContactData {
	/** The closing sentence above the WhatsApp button. */
	title: string;
	about?: {
		title: string;
		text: string;
		email: string;
	};
}

export interface LandingPageData {
	seo: {
		title: string;
		description: string;
		ogTitle?: string;
		ogDescription?: string;
		ogImage?: string;
	};
	hero: HeroData;
	demos: {
		title: string;
		description: string;
	};
	pricing: PricingData;
	testimonials: TestimonialsData;
	faq: FAQData;
	contact: ContactData;
}

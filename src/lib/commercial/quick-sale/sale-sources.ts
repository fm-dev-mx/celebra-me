/**
 * Quick sale registry vocabulary, shared by the dashboard form and the server.
 * Client-safe: no server imports.
 */
import {
	PACKAGE_CATALOG,
	RETIRED_PACKAGES,
	getActiveCampaign,
	getPackagePrice,
	type PromoPackageId,
	type RetiredPackageId,
} from '@/data/promo-campaign.data';

export const SALE_SOURCES = [
	'meta_whatsapp',
	'meta_messenger',
	'meta_instagram',
	'organic',
	'referral',
	'past_client',
	'other',
	'unknown',
] as const;

export type SaleSource = (typeof SALE_SOURCES)[number];

export const SALE_SOURCE_LABELS: Record<SaleSource, string> = {
	meta_whatsapp: 'Anuncio Meta · WhatsApp',
	meta_messenger: 'Anuncio Meta · Messenger',
	meta_instagram: 'Anuncio Meta · Instagram',
	organic: 'Orgánico',
	referral: 'Recomendación',
	past_client: 'Cliente anterior',
	other: 'Otro',
	unknown: 'Desconocido',
};

/** Orders recorded before the origin existed have no source; they read as «Desconocido». */
export function saleSourceLabel(source: string | null | undefined): string {
	return SALE_SOURCE_LABELS[(source ?? 'unknown') as SaleSource] ?? SALE_SOURCE_LABELS.unknown;
}

/** «custom» is a price outside the catalog (special deal, extra pages, older price list). */
type QuickSalePackageId = PromoPackageId | RetiredPackageId | 'custom';

export const CUSTOM_PACKAGE_NAME = 'Otro precio';

export interface QuickSalePackageOption {
	id: QuickSalePackageId;
	name: string;
	regularPrice: number | null;
}

/** One of the two customers an email and a phone point to, for the person to choose. */
export interface CustomerChoice {
	id: string;
	name: string;
	matchedBy: 'email' | 'phone';
}

/** Options offered in the sale form: the packages on sale today and an off-catalog price. */
export const QUICK_SALE_PACKAGES: readonly QuickSalePackageOption[] = [
	...PACKAGE_CATALOG.map((pkg) => ({
		id: pkg.id,
		name: pkg.name,
		regularPrice: pkg.regularPrice,
	})),
	{ id: 'custom', name: CUSTOM_PACKAGE_NAME, regularPrice: null },
];

/** Retired packages: not offered, but orders and past-sale imports that name them still resolve. */
export const RETIRED_QUICK_SALE_PACKAGES: readonly QuickSalePackageOption[] = RETIRED_PACKAGES.map(
	(pkg) => ({
		id: pkg.id,
		name: pkg.name,
		regularPrice: pkg.regularPrice,
	}),
);

export function findQuickSalePackage(id: string): QuickSalePackageOption | undefined {
	return (
		QUICK_SALE_PACKAGES.find((pkg) => pkg.id === id) ??
		RETIRED_QUICK_SALE_PACKAGES.find((pkg) => pkg.id === id)
	);
}

/**
 * What a package cost on a business day (`YYYY-MM-DD`): the price of the campaign running that
 * day, or the regular one. Retired packages only keep their regular price; off catalog has none.
 */
export function packagePriceOn(packageId: string, day: string): number | null {
	const onSale = PACKAGE_CATALOG.find((pkg) => pkg.id === packageId);
	if (!onSale) return findQuickSalePackage(packageId)?.regularPrice ?? null;
	// Campaigns start and end at local midnight (UTC-7), so any hour of the day gives its price.
	return getPackagePrice(onSale.id, getActiveCampaign(new Date(`${day}T12:00:00-07:00`)));
}

/**
 * Options for the package select. An order sold under a retired package keeps that package as
 * its first option, so editing the order does not silently change it.
 */
export function quickSalePackageOptions(currentId: string): readonly QuickSalePackageOption[] {
	const retired = RETIRED_QUICK_SALE_PACKAGES.find((pkg) => pkg.id === currentId);
	return retired ? [retired, ...QUICK_SALE_PACKAGES] : QUICK_SALE_PACKAGES;
}

export interface QuickSalePricing {
	/** Order total before the discount (the catalog price, or the charged price off catalog). */
	listAmount: number;
	discountAmount: number;
	/** What the customer pays. */
	chargedAmount: number;
}

/**
 * A catalog sale charged below its regular price records the difference as a discount, so the
 * summary shows both the promo and the real revenue. Off-catalog or above-list prices have none.
 */
export function priceQuickSale(packageId: string, chargedAmount: number): QuickSalePricing {
	const regular = findQuickSalePackage(packageId)?.regularPrice ?? null;
	if (regular === null || chargedAmount <= 0 || chargedAmount >= regular) {
		return { listAmount: chargedAmount, discountAmount: 0, chargedAmount };
	}
	return {
		listAmount: regular,
		discountAmount: Math.round((regular - chargedAmount) * 100) / 100,
		chargedAmount,
	};
}

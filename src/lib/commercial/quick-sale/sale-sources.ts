/**
 * Quick sale registry vocabulary, shared by the dashboard form and the server.
 * Client-safe: no server imports.
 */
import { PACKAGE_CATALOG, PRICE_TIERS, type PromoPackageId } from '@/data/promo-campaign.data';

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
type QuickSalePackageId = PromoPackageId | 'custom';

export const CUSTOM_PACKAGE_NAME = 'Otro precio';

export interface QuickSalePackageOption {
	id: QuickSalePackageId;
	name: string;
	regularPrice: number | null;
	/** Campaign promo price; a sale at it is stored as a discount from the regular price. */
	promoPrice: number | null;
}

export const QUICK_SALE_PACKAGES: readonly QuickSalePackageOption[] = [
	...PACKAGE_CATALOG.map((pkg) => ({
		id: pkg.id,
		name: pkg.name,
		regularPrice: pkg.regularPrice,
		promoPrice: PRICE_TIERS.promo[pkg.id],
	})),
	{ id: 'custom', name: CUSTOM_PACKAGE_NAME, regularPrice: null, promoPrice: null },
];

export function findQuickSalePackage(id: string): QuickSalePackageOption | undefined {
	return QUICK_SALE_PACKAGES.find((pkg) => pkg.id === id);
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

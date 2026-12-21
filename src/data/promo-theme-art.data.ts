/**
 * Line artwork of the promo themes (`PromoTheme` in `src/data/promo-campaign.data.ts`).
 *
 * Every piece is a single stroked path drawn with `currentColor`. Each theme has an emblem (24x24)
 * that the landing seal (`src/components/home/LandingSeal.astro`) shows while its season runs.
 *
 * Keep each theme under PROMO_THEME_ART_MAX_BYTES of markup; the unit test measures it.
 */

import { PROMO_THEMES, type PromoTheme } from '@/data/promo-campaign.data';

export interface PromoThemeArt {
	/** Path data in a 24x24 box. */
	readonly emblem: string;
}

export const PROMO_THEME_ART_MAX_BYTES = 2048;
const PROMO_EMBLEM_VIEWBOX = '0 0 24 24';

export const PROMO_THEME_ART: Readonly<Record<PromoTheme, PromoThemeArt>> = {
	amor: {
		emblem: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
	},
	primavera: {
		emblem: 'M12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4zM12 10a3.5 3.5 0 1 1 0-7 3.5 3.5 0 1 1 0 7zM12 14a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7zM10 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0zM14 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0z',
	},
	verano: {
		emblem: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8',
	},
	patrias: {
		emblem: 'M12 3l2.6 5.6 6.1.7-4.5 4.1 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.1 6.1-.7z',
	},
	buenfin: {
		emblem: 'M3 12V4h8l10 10-8 8zM7.5 6.5a1 1 0 1 0 0 2 1 1 0 1 0 0-2z',
	},
	temporada: {
		emblem: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5',
	},
};

const STROKE = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"';

export const promoEmblemSymbolId = (theme: PromoTheme) => `promo-emblem-${theme}`;

/** Sprite symbol (the emblem) of one theme, for `<use href="#…">`. */
export function buildPromoThemeSymbols(theme: PromoTheme): string {
	const art = PROMO_THEME_ART[theme];
	return (
		`<symbol id="${promoEmblemSymbolId(theme)}" viewBox="${PROMO_EMBLEM_VIEWBOX}">` +
		`<path d="${art.emblem}" ${STROKE} stroke-width="1.5"/></symbol>`
	);
}

/** Every theme's sprite symbols, in the order of PROMO_THEMES. */
export function buildPromoThemeSprite(): string {
	return PROMO_THEMES.map(buildPromoThemeSymbols).join('');
}

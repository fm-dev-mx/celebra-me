export const LOCATION_PRESENTATIONS = ['simple', 'with-map', 'with-photo'] as const;

export type LocationPresentation = (typeof LOCATION_PRESENTATIONS)[number];
export type LocationMediaMode = 'none' | 'map' | 'image';

export const LOCATION_MAP_STYLES = ['dark', 'colorful', 'minimal', 'satellite', 'rustic'] as const;

export type LocationMapStyle = (typeof LOCATION_MAP_STYLES)[number];

type LocationRevealSurface = 'section' | 'rsvp';

/**
 * How the indications list is laid out:
 * - `list` (default): icon + copy rows styled by the theme tokens.
 * - `numbered-board`: each indication becomes a board with a large ordinal, the icon and the copy.
 */
export const LOCATION_INDICATIONS_STYLES = ['list', 'numbered-board'] as const;

export type LocationIndicationsStyle = (typeof LOCATION_INDICATIONS_STYLES)[number];

export interface LocationPresentationOptions {
	showFlourishes?: boolean;
	/**
	 * When false and the venue has a map URL but no embeddable media
	 * (`mediaMode === 'none'`), VenueCard renders the linked map-preview
	 * surface instead of the Apple/Google/Waze navigation button row.
	 */
	showNavigationButtons?: boolean;
	/**
	 * Where after-rsvp location details surface:
	 * - `section` (default): keep Location in the public plan as a locked section
	 * - `rsvp`: omit Location from the public plan and reveal via RSVP when confirmed
	 */
	revealSurface?: LocationRevealSurface;
	/**
	 * `list` (default) keeps indications as numbered notes; `band` presents them as their own
	 * titled band: the first indication featured, the rest as notes under a separator; `enclosure`
	 * prints them on a small card; `still-life` prints them on one photograph that fills the section.
	 */
	indicationsLayout?: LocationIndicationsLayout;
	/** Indications layout; `list` when omitted. */
	indicationsStyle?: LocationIndicationsStyle;
	/** Adds a no-JS "Agendar en el calendario" disclosure to each venue with a date and time. */
	showCalendarLinks?: boolean;
	/**
	 * Scroll scene for editorial invitations (`program-sheet`, two or more venues). The pinned
	 * routes draw the way between the venues while a traveler follows it and the entries take
	 * turns: a lantern under a starry night (`lantern-route`) or a butterfly over the section's own
	 * day (`butterfly-route`). `mirror-ball-route` does not pin: over a dance-floor night the
	 * venues are club passes that stack as the page scrolls. Without editorial motion or under
	 * reduced motion the program shows as is.
	 */
	scene?: LocationScene;
	/**
	 * Venue card form; `compact` (stacked-venue-plates only) leads each card with its time, drops
	 * the decorative map tile and keeps one «Cómo llegar» directions button. `plate-last` keeps the
	 * map plate after the address in the DOM, for themes that style it below the address, so Tab
	 * reaches «Copiar» before «Ver mapa».
	 */
	venueCard?: LocationVenueCard;
}

export const LOCATION_SCENES = ['lantern-route', 'butterfly-route', 'mirror-ball-route'] as const;
export type LocationScene = (typeof LOCATION_SCENES)[number];

export const LOCATION_VENUE_CARDS = ['compact', 'plate-last'] as const;
export type LocationVenueCard = (typeof LOCATION_VENUE_CARDS)[number];

export const LOCATION_INDICATIONS_LAYOUTS = ['list', 'band', 'enclosure', 'still-life'] as const;
export type LocationIndicationsLayout = (typeof LOCATION_INDICATIONS_LAYOUTS)[number];

export function resolveLocationMediaMode(
	presentation: LocationPresentation | undefined,
	media: { hasCoordinates: boolean; hasImage: boolean },
): LocationMediaMode {
	if (presentation === 'simple') return 'none';
	if (presentation === 'with-map') {
		if (media.hasCoordinates) return 'map';
		return media.hasImage ? 'image' : 'none';
	}
	if (presentation === 'with-photo') {
		if (media.hasImage) return 'image';
		return media.hasCoordinates ? 'map' : 'none';
	}
	if (media.hasCoordinates) return 'map';
	return media.hasImage ? 'image' : 'none';
}

/** Renderer-facing canonical default for venue-card flourishes. */
export function resolveLocationShowFlourishes(
	options: LocationPresentationOptions | undefined,
	variant?: string,
): boolean {
	if (options?.showFlourishes !== undefined) return options.showFlourishes;
	return variant !== 'split-map';
}

/** Renderer-facing canonical default for venue navigation buttons. */
export function resolveLocationShowNavigationButtons(
	options: LocationPresentationOptions | undefined,
): boolean {
	return options?.showNavigationButtons ?? true;
}

/** Renderer-facing canonical default for the indications layout. */
export function resolveLocationIndicationsStyle(
	options: LocationPresentationOptions | undefined,
): LocationIndicationsStyle {
	return options?.indicationsStyle ?? 'list';
}

import type { VenueBase, VenueEntry } from '@/lib/adapters/types';

interface VenueEventItem {
	name: string;
	time: string;
}

export interface GroupedVenue extends VenueEntry {
	events?: VenueEventItem[];
}

/**
 * True for http(s) navigation targets. Preparation placeholders
 * (`[[PENDIENTE:...]]`) and other non-URL strings must fail closed.
 */
export function isNavigableVenueMapUrl(url: string | undefined): url is string {
	if (!url) return false;
	if (/\[\[PENDIENTE:/u.test(url)) return false;
	return /^https?:\/\//iu.test(url);
}

/**
 * Returns the safest public navigation URL available for a venue preview.
 * Coordinates remain the source for an embedded map; this fallback lets a
 * venue with an approved public map URL still expose a visible map affordance
 * without inventing coordinates or requiring a provider key.
 * Unresolved preparation placeholders never become clickable map actions.
 */
export function resolveVenueMapPreviewUrl(
	venue: Pick<VenueBase, 'googleMapsUrl' | 'mapUrl' | 'appleMapsUrl' | 'wazeUrl'>,
): string | undefined {
	const candidates = [venue.googleMapsUrl, venue.mapUrl, venue.appleMapsUrl, venue.wazeUrl];
	return candidates.find(isNavigableVenueMapUrl);
}

/**
 * Normalizes a string for comparison by removing leading/trailing spaces and lowering case.
 */
function normalize(str?: string): string {
	return (str || '').trim().toLowerCase();
}

/**
 * Groups location cards that share the same venue based on Google Maps URL or fallback details.
 * If multiple locations share the same googleMapsUrl, they are grouped.
 * If googleMapsUrl is missing, it falls back to matching normalized venueName + address.
 */
export function groupVenues(venues: VenueEntry[]): GroupedVenue[] {
	if (!venues || venues.length <= 1) {
		return venues;
	}

	const grouped: GroupedVenue[] = [];
	const visited = new Set<number>();

	for (let i = 0; i < venues.length; i++) {
		if (visited.has(i)) continue;

		const current = venues[i];
		const groupIndices = [i];

		for (let j = i + 1; j < venues.length; j++) {
			if (visited.has(j)) continue;

			const other = venues[j];

			let shouldGroup = false;

			const currentGMap = normalize(current.googleMapsUrl);
			const otherGMap = normalize(other.googleMapsUrl);

			if (currentGMap && otherGMap) {
				shouldGroup = currentGMap === otherGMap;
			} else if (!currentGMap && !otherGMap) {
				const currentVenueName = normalize(current.venueName);
				const otherVenueName = normalize(other.venueName);
				const currentAddress = normalize(current.address);
				const otherAddress = normalize(other.address);

				shouldGroup =
					currentVenueName === otherVenueName && currentAddress === otherAddress;
			}

			if (shouldGroup) {
				groupIndices.push(j);
				visited.add(j);
			}
		}

		visited.add(i);

		if (groupIndices.length > 1) {
			const itemsToGroup = groupIndices.map((idx) => venues[idx]);

			// Create a consolidated list of events/times
			const events: VenueEventItem[] = itemsToGroup.map((item) => ({
				name: item.venueEvent,
				time: item.time,
			}));

			// Consolidate into one card
			const groupedVenue: GroupedVenue = {
				...current,
				venueEvent: current.label || 'ITINERARIO EN SEDE',
				type: 'grouped',
				events,
			};

			grouped.push(groupedVenue);
		} else {
			grouped.push(current);
		}
	}

	return grouped;
}

/** A program sheet pins its intro and program as a scene, which needs two stops to travel. */
export function hasRouteScene(location: {
	scene?: string;
	variant?: string;
	isLocked?: boolean;
	venues: VenueEntry[];
}): boolean {
	return (
		location.scene !== undefined &&
		(location.variant === 'program-sheet' || location.variant === 'pinned-program') &&
		!location.isLocked &&
		groupVenues(location.venues).length >= 2
	);
}

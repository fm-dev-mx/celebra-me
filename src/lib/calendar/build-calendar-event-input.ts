import type { CalendarEventInput } from '@/lib/calendar/types';
import type { LocationSection } from '@/lib/adapters/types';

function getPreferredVenueField(
	location: LocationSection,
	field: 'venueName' | 'address' | 'googleMapsUrl',
): string | undefined {
	return location.venues.find((venue) => venue.isVisible !== false)?.[field];
}

function buildLocation(revealedLocation: LocationSection): CalendarEventInput['location'] {
	const venueName = getPreferredVenueField(revealedLocation, 'venueName');
	const address = getPreferredVenueField(revealedLocation, 'address');
	const mapsUrl = getPreferredVenueField(revealedLocation, 'googleMapsUrl');

	if (!venueName && !address && !mapsUrl) return undefined;

	const loc: NonNullable<CalendarEventInput['location']> = {};
	if (venueName) loc.venueName = venueName;
	if (address) loc.address = address;
	if (mapsUrl) loc.mapsUrl = mapsUrl;
	return loc;
}

export function buildCalendarEventInput(input: {
	title: string;
	description?: string;
	startsAt?: string;
	endsAt?: string;
	timezone?: string;
	revealedLocation?: LocationSection;
	fileName?: string;
}): CalendarEventInput | null {
	const { title, description, startsAt } = input;

	if (!startsAt) return null;

	const result: CalendarEventInput = { title, startsAt };

	if (input.endsAt) result.endsAt = input.endsAt;
	if (description) result.description = description;
	if (input.timezone) result.timezone = input.timezone;
	if (input.fileName) result.fileName = input.fileName;
	if (input.revealedLocation) {
		const loc = buildLocation(input.revealedLocation);
		if (loc) result.location = loc;
	}

	return result;
}

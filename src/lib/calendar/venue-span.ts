import { toCanonicalVenueDate, toCanonicalVenueTime } from '@/lib/invitation/venue-datetime';
import { deriveStartsAtUtc } from '@/lib/time/event-time';

interface TimedVenue {
	date: string;
	time: string;
	durationMinutes?: number;
	isVisible?: boolean;
}

export interface VenueSpan {
	startsAt: string;
	/** Present only when the venue declares a duration; none is ever invented. */
	endsAt?: string;
}

/**
 * The one duration rule for calendar entries: a venue ends its declared minutes after it starts.
 * Returns null when the venue has no parseable date/time or the time zone is unknown.
 */
export function resolveVenueSpan(venue: TimedVenue, timeZone?: string): VenueSpan | null {
	const date = toCanonicalVenueDate(venue.date);
	const time = toCanonicalVenueTime(venue.time);
	if (!date || !time || !timeZone) return null;

	const startsAt = deriveStartsAtUtc(`${date}T${time}`, timeZone);
	if (!startsAt) return null;
	if (!venue.durationMinutes) return { startsAt };

	// The end is an instant too, so a reception that runs past midnight ends on the next day.
	const endsAt = new Date(Date.parse(startsAt) + venue.durationMinutes * 60_000).toISOString();
	return { startsAt, endsAt };
}

/**
 * End of the whole-event calendar entry: the end of the last visible venue to start. Undefined when
 * that venue declares no duration, so an earlier one never cuts the entry short.
 */
export function resolveEventEndsAt(
	venues: readonly TimedVenue[] | undefined,
	context: { startsAt?: string; timeZone?: string },
): string | undefined {
	if (!context.startsAt) return undefined;

	const spans = (venues ?? [])
		.filter((venue) => venue.isVisible !== false)
		.map((venue) => resolveVenueSpan(venue, context.timeZone))
		.filter((span): span is VenueSpan => span !== null)
		.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
	const endsAt = spans.at(-1)?.endsAt;

	return endsAt && Date.parse(endsAt) > Date.parse(context.startsAt) ? endsAt : undefined;
}

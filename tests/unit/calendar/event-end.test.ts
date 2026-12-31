import { describe, it, expect } from '@jest/globals';
import { adaptEvent } from '@/lib/adapters/event';
import { contentDocumentFromEntry, type EventContentEntry } from '@/lib/content/events';
import { buildCalendarEventInput } from '@/lib/calendar/build-calendar-event-input';
import { generateIcsString } from '@/lib/calendar/ics';
import { buildGoogleCalendarUrl, buildOutlookCalendarUrl } from '@/lib/calendar/provider-urls';
import { resolveEventEndsAt, resolveVenueSpan } from '@/lib/calendar/venue-span';
import demoBrisa from '../../../src/invitations/demos/demo-brisa/content.json';

const timeZone = 'America/Mexico_City';
const startsAt = '2027-07-10T23:00:00.000Z';
const ceremony = { date: '2027-07-10', time: '17:00' };
const reception = { date: '2027-07-10', time: '20:00' };

describe('resolveVenueSpan', () => {
	it('ends a venue its declared minutes after it starts, past midnight included', () => {
		expect(resolveVenueSpan({ ...reception, durationMinutes: 300 }, timeZone)).toEqual({
			startsAt: '2027-07-11T02:00:00.000Z',
			endsAt: '2027-07-11T07:00:00.000Z',
		});
	});

	it('invents no end without a declared duration', () => {
		expect(resolveVenueSpan(reception, timeZone)).toEqual({
			startsAt: '2027-07-11T02:00:00.000Z',
		});
	});

	it('returns null without a time zone', () => {
		expect(resolveVenueSpan(reception, undefined)).toBeNull();
	});
});

describe('resolveEventEndsAt', () => {
	const context = { startsAt, timeZone };

	it('uses the end of the last venue to start, whatever the list order', () => {
		const venues = [
			{ ...reception, durationMinutes: 300 },
			{ ...ceremony, durationMinutes: 60 },
		];
		expect(resolveEventEndsAt(venues, context)).toBe('2027-07-11T07:00:00.000Z');
	});

	it('gives no end when the last venue declares no duration', () => {
		const venues = [{ ...ceremony, durationMinutes: 60 }, reception];
		expect(resolveEventEndsAt(venues, context)).toBeUndefined();
	});

	it('ignores hidden venues', () => {
		const venues = [
			{ ...ceremony, durationMinutes: 60 },
			{ ...reception, isVisible: false },
		];
		expect(resolveEventEndsAt(venues, context)).toBe('2027-07-11T00:00:00.000Z');
	});

	it('gives no end that is not after the event start', () => {
		const venues = [{ ...ceremony, durationMinutes: 60 }];
		expect(
			resolveEventEndsAt(venues, { startsAt: '2027-07-11T02:00:00.000Z', timeZone }),
		).toBeUndefined();
	});

	it('gives no end without venues or start', () => {
		expect(resolveEventEndsAt(undefined, context)).toBeUndefined();
		expect(resolveEventEndsAt([reception], { timeZone })).toBeUndefined();
	});
});

describe('calendar entry after confirming attendance', () => {
	function rsvpEntry(content: unknown) {
		const rsvp = adaptEvent(
			contentDocumentFromEntry({
				id: 'event-demos/boda/demo-brisa.json',
				data: content,
			} as unknown as EventContentEntry),
		).sections.rsvp!;
		return buildCalendarEventInput({
			title: 'Boda',
			startsAt: rsvp.eventStartsAt,
			endsAt: rsvp.eventEndsAt,
			timezone: rsvp.eventTimeZone,
		})!;
	}

	function providerEnds(entry: ReturnType<typeof rsvpEntry>) {
		return {
			google: new URL(buildGoogleCalendarUrl(entry)).searchParams.get('dates')?.split('/')[1],
			outlook: new URL(buildOutlookCalendarUrl(entry)).searchParams.get('enddt'),
		};
	}

	it('gives the .ics, Google and Outlook the same end when a duration is declared', () => {
		const entry = rsvpEntry(demoBrisa);

		// Reception at 19:30 in Bahía de Banderas (UTC-6), six hours long.
		expect(generateIcsString(entry)).toContain('DTEND:20271114T073000Z');
		expect(providerEnds(entry)).toEqual({
			google: '20271114T073000Z',
			outlook: '2027-11-14T07:30:00Z',
		});
	});

	it('gives all three a zero-length entry when no duration is declared', () => {
		const venues = demoBrisa.location.venues.map(
			({ durationMinutes: _durationMinutes, ...venue }) => venue,
		);
		const entry = rsvpEntry({ ...demoBrisa, location: { ...demoBrisa.location, venues } });

		// Without DTEND an .ics entry ends when it starts (RFC 5545 §3.6.1).
		expect(generateIcsString(entry)).not.toContain('DTEND');
		expect(providerEnds(entry)).toEqual({
			google: '20271113T233000Z',
			outlook: '2027-11-13T23:30:00Z',
		});
	});
});

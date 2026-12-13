import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findVitrinaDemo } from '@/data/landing-vitrina.data';
import { buildVenueCalendarLinks } from '@/lib/calendar/venue-calendar-links';
import { toCanonicalVenueDate, toCanonicalVenueTime } from '@/lib/invitation/venue-datetime';
import { deriveStartsAtUtc } from '@/lib/time/event-time';

const DEMOS_DIR = join(process.cwd(), 'src/invitations/demos');

interface DemoDateContent {
	eventTiming: { localDateTime: string; timeZone: string; startsAtUtc: string };
	hero: { name: string; date: string };
	location?: {
		venues?: Array<{
			venueEvent: string;
			venueName: string;
			address?: string;
			date: string;
			time: string;
			googleMapsUrl?: string;
		}>;
	};
}

const demos = readdirSync(DEMOS_DIR, { withFileTypes: true })
	.filter((entry) => entry.isDirectory())
	.map((entry) => ({
		slug: entry.name,
		content: JSON.parse(
			readFileSync(join(DEMOS_DIR, entry.name, 'content.json'), 'utf8'),
		) as DemoDateContent,
	}));

describe('demo event dates', () => {
	it.each(demos)('$slug is dated in the future so its countdown still runs', ({ content }) => {
		expect(new Date(content.eventTiming.startsAtUtc).getTime()).toBeGreaterThan(Date.now());
	});

	it.each(demos)('$slug shows the same day on the cover as in its timing', ({ content }) => {
		expect(content.hero.date.slice(0, 10)).toBe(content.eventTiming.localDateTime.slice(0, 10));
	});

	it.each(demos)('$slug falls on a weekend and keeps startsAtUtc consistent', ({ content }) => {
		const localDate = content.eventTiming.localDateTime.slice(0, 10);
		const utcDay = new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
		expect([0, 6]).toContain(utcDay);
		expect(content.eventTiming.startsAtUtc).toBe(
			deriveStartsAtUtc(content.eventTiming.localDateTime, content.eventTiming.timeZone),
		);
	});

	it.each(demos)(
		'$slug aligns venue dates, calendar/ICS links and vitrina date with timing',
		({ slug, content }) => {
			const localDate = content.eventTiming.localDateTime.slice(0, 10);
			const vitrinaDemo = findVitrinaDemo(slug);
			if (vitrinaDemo) {
				expect(vitrinaDemo.date).toBe(localDate);
			}

			for (const venue of content.location?.venues ?? []) {
				expect(toCanonicalVenueDate(venue.date)).toBe(localDate);
				const localTime = toCanonicalVenueTime(venue.time);
				if (localTime) {
					const expectedUtc = deriveStartsAtUtc(
						`${localDate}T${localTime}`,
						content.eventTiming.timeZone,
					);
					const links = buildVenueCalendarLinks(venue, {
						eventTitle: content.hero.name,
						timeZone: content.eventTiming.timeZone,
					});
					expect(links).not.toBeNull();
					expect(expectedUtc).not.toBeNull();
					expect(decodeURIComponent(links?.icsHref ?? '')).toContain(
						`DTSTART:${expectedUtc!.replace(/[-:]/g, '').replace('.000', '')}`,
					);
				}
			}
		},
	);
});

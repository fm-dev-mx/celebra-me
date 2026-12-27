import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildVenueCalendarLinks } from '@/lib/calendar/venue-calendar-links';

const DEMO_DIR = join(process.cwd(), 'src/invitations/demos/demo-brisa');

interface Venue {
	venueEvent: string;
	venueName: string;
	date: string;
	time: string;
	type: 'ceremony' | 'reception';
	durationMinutes?: number;
}

interface BrisaContent {
	eventTiming: { timeZone: string; startsAtUtc: string };
	location: { venues: Venue[] };
	thankYou: { focalPoint: string };
	gallery: { variant: string; items: { image: string; aspectRatio?: string }[] };
	rsvp: { calendar: { title: string; startsAt: string } };
}

const content = JSON.parse(readFileSync(join(DEMO_DIR, 'content.json'), 'utf8')) as BrisaContent;
const composition = readFileSync(join(DEMO_DIR, 'composition.scss'), 'utf8');
const styles = ['profile.scss', 'composition.scss']
	.map((file) => readFileSync(join(DEMO_DIR, file), 'utf8'))
	.join('\n');

describe('Brisa demo venues', () => {
	it('saves both stops in Punta de Mita time with a real ending', () => {
		const dates = content.location.venues.map((venue) => {
			const links = buildVenueCalendarLinks(venue, {
				eventTitle: content.rsvp.calendar.title,
				timeZone: content.eventTiming.timeZone,
			});
			return new URL(links!.googleUrl).searchParams.get('dates');
		});

		expect(dates).toEqual([
			'20271113T233000Z/20271114T003000Z',
			'20271114T013000Z/20271114T073000Z',
		]);
	});

	it('starts the event when the ceremony starts', () => {
		expect(content.rsvp.calendar.startsAt).toBe('2027-11-13T23:30:00.000Z');
		expect(content.eventTiming.startsAtUtc).toBe(content.rsvp.calendar.startsAt);
	});

	it.each(['ceremony', 'reception'])('opens the %s with its own photograph', (stop) => {
		const file = `./assets/decor/venue-${stop}.webp`;

		expect(styles).toContain(`--brisa-venue-${stop}: url('${file}')`);
		expect(styles).toContain(`--brisa-venue-photo: var(--brisa-venue-${stop})`);
		expect(existsSync(join(DEMO_DIR, file))).toBe(true);
	});
});

describe('Brisa demo sales button', () => {
	it.each(['personalized-access', 'rsvp'])('steps aside over the %s section', (kind) => {
		const rule = new RegExp(
			`\\[data-section-kind='${kind}'\\][^{}]*\\{[^{}]*--demo-floating-quote-over: hidden;`,
		);

		expect(styles).toMatch(rule);
	});
});

describe('Brisa demo thank-you photograph', () => {
	it('keeps the message under the faces on low screens', () => {
		expect(composition).toMatch(
			/\.thank-you-section\[data-variant='full-bleed-photo'\] \{[^{}]*min-height: max\(46rem, 100svh\);/,
		);
	});

	it('keeps the couple to the right of the message and both heads whole on a wide screen', () => {
		expect(content.thankYou.focalPoint).toBe('88% 45%');
		expect(composition).toMatch(/\.photo-frame \{[^{}]*--thank-you-focal-point: 88% 33%;/);
	});
});

describe('Brisa demo gallery', () => {
	it('fills the two mirrored blocks and leaves the photo ratios to the sheet', () => {
		expect(content.gallery.variant).toBe('mirrored-mosaic');
		expect(content.gallery.items).toHaveLength(6);
		// An item ratio becomes an inline style, which would open gaps in the sheet.
		expect(content.gallery.items.filter((item) => item.aspectRatio)).toEqual([]);
	});
});

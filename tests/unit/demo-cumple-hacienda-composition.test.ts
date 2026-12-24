import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findVitrinaDemo } from '@/data/landing-vitrina.data';
import { buildVenueCalendarLinks } from '@/lib/calendar/venue-calendar-links';
import { invitationCompositionSchema } from '@/lib/invitation/composition-contract';
import { formatVenueDateForDisplay, toCanonicalVenueDate } from '@/lib/invitation/venue-datetime';
import { deriveStartsAtUtc } from '@/lib/time/event-time';

const CONTENT_PATH = join(
	process.cwd(),
	'src/invitations/demos/demo-cumple-luxury-hacienda/content.json',
);
const PROFILE_SCSS_PATH = join(
	process.cwd(),
	'src/invitations/demos/demo-cumple-luxury-hacienda/profile.scss',
);
const PRESET_SCSS_PATH = join(process.cwd(), 'src/styles/themes/presets/_luxury-hacienda.scss');

interface HaciendaDemoContent {
	sectionOrder: string[];
	composition: unknown;
	eventTiming: { localDateTime: string; timeZone: string; startsAtUtc: string };
	hero: { variant: string; name: string; label: string; date: string };
	location: {
		venues: Array<{
			venueEvent: string;
			venueName: string;
			address?: string;
			date: string;
			time: string;
			durationMinutes?: number;
			googleMapsUrl?: string;
		}>;
	};
	envelope: { stampText: string; stampYear: string };
	interludes: Array<{ afterSection: string }>;
}

const content = JSON.parse(readFileSync(CONTENT_PATH, 'utf8')) as HaciendaDemoContent;
const profileScss = readFileSync(PROFILE_SCSS_PATH, 'utf8');
const presetScss = readFileSync(PRESET_SCSS_PATH, 'utf8');

/** Render targets in page order: the cover, each section, then the interludes placed after it. */
function renderTargets(): string[] {
	return [
		'hero',
		...content.sectionOrder.flatMap((section) => [
			section === 'personalizedAccess' ? 'personalized-access' : section,
			...content.interludes
				.filter((interlude) => interlude.afterSection === section)
				.map((interlude) => `interlude-after-${interlude.afterSection}`),
		]),
	];
}

describe('demo-cumple-luxury-hacienda composition', () => {
	it('dates the event on a future Saturday in 2028 consistently across copy, calendar, stamps and vitrina', () => {
		const localDate = content.eventTiming.localDateTime.slice(0, 10);
		const localUtcDay = new Date(`${localDate}T00:00:00.000Z`).getUTCDay();
		const startsAt = new Date(content.eventTiming.startsAtUtc);

		expect(startsAt.getUTCFullYear()).toBeGreaterThanOrEqual(2028);
		expect(localUtcDay).toBe(6);
		expect(content.eventTiming.startsAtUtc).toBe(
			deriveStartsAtUtc(content.eventTiming.localDateTime, content.eventTiming.timeZone),
		);
		expect(content.hero.date.slice(0, 10)).toBe(localDate);

		const venue = content.location.venues[0];
		expect(toCanonicalVenueDate(venue.date)).toBe(localDate);
		expect(formatVenueDateForDisplay(venue.date)).toBe('19 de febrero de 2028');

		const links = buildVenueCalendarLinks(venue, {
			eventTitle: content.hero.name,
			timeZone: content.eventTiming.timeZone,
		});
		expect(links).not.toBeNull();
		expect(links?.googleUrl).toContain('20280220T020000Z');
		expect(decodeURIComponent(links?.icsHref ?? '')).toContain('DTSTART:20280220T020000Z');
		// The party has an end, so the saved event does not last zero minutes.
		expect(links?.googleUrl).toContain('20280220T080000Z');
		expect(decodeURIComponent(links?.icsHref ?? '')).toContain('DTEND:20280220T080000Z');

		const ageMatch = content.hero.label.match(/\d+/);
		const stampBirthYear = Number(content.envelope.stampText.match(/\d{4}/)?.[0]);
		expect(content.envelope.stampYear).toBe(localDate.slice(0, 4));
		expect(Number(content.envelope.stampYear) - stampBirthYear).toBe(Number(ageMatch?.[0]));

		const vitrinaDemo = findVitrinaDemo('demo-cumple-luxury-hacienda');
		expect(vitrinaDemo?.date).toBe(localDate);
	});

	it('defines light-on-dark contrast tokens for the memories album card', () => {
		expect(presetScss).toContain('--memories-card-ink: var(--color-text-on-dark)');
		expect(presetScss).toContain('--memories-action-ink: var(--color-text-primary)');
		expect(profileScss).toContain(".memories-section[data-variant='card']");
		expect(profileScss).toContain('--memories-card-ink: var(--hacienda-cream)');
		expect(profileScss).toContain('--memories-action-bg: var(--hacienda-gold)');
		expect(profileScss).toContain('--memories-action-ink: var(--hacienda-night)');
	});

	it('opens with the countdown after the quote and keeps the pass beside the reply', () => {
		const order = content.sectionOrder;
		expect(order.slice(0, 2)).toEqual(['quote', 'countdown']);
		expect(order.indexOf('rsvp') - order.indexOf('personalizedAccess')).toBe(1);
	});

	it('uses the arched night cover', () => {
		expect(content.hero.variant).toBe('night-arch');
	});

	it('joins adjacent targets with portal and arcade arches', () => {
		const composition = invitationCompositionSchema.parse(content.composition);
		const targets = renderTargets();
		const joins = Object.entries(composition.intersections).sort(
			([a], [b]) => targets.indexOf(a) - targets.indexOf(b),
		);

		expect(joins.map(([, join]) => join.family)).toEqual([
			'atmospheric-blend',
			'arch',
			'arch',
			'overlap',
			'arch',
			'stack',
			'arch',
		]);
		for (const [target, join] of joins) {
			expect(targets).toContain(target);
			expect(targets[targets.indexOf(target) - 1]).toBe(join.source);
		}
		expect(joins.at(-1)?.[0]).toBe('thankYou');
	});
});

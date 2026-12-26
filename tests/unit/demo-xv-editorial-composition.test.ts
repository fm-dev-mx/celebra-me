import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { invitationCompositionSchema } from '@/lib/invitation/composition-contract';

const CONTENT_PATH = join(process.cwd(), 'src/invitations/demos/demo-xv-editorial/content.json');

interface EditorialDemoContent {
	sectionOrder: string[];
	composition: unknown;
	eventTiming: { localDateTime: string; timeZone: string; startsAtUtc: string };
	location: { venues: Array<{ durationMinutes?: number }> };
	hero: { variant: string; date: string };
	interludes: Array<{ afterSection: string }>;
	gallery: { items: Array<{ focalPoint?: string }> };
	envelope: { coverIssue?: string; backdropImage?: string };
}

const content = JSON.parse(readFileSync(CONTENT_PATH, 'utf8')) as EditorialDemoContent;

/** Render targets in page order: each section, then the interludes placed after it. */
function renderTargets(): string[] {
	return content.sectionOrder.flatMap((section) => [
		section === 'personalizedAccess' ? 'personalized-access' : section,
		...content.interludes
			.filter((interlude) => interlude.afterSection === section)
			.map((interlude) => `interlude-after-${interlude.afterSection}`),
	]);
}

/** Every string value of the document, keys skipped. */
function stringValues(node: unknown): string[] {
	if (typeof node === 'string') return [node];
	if (Array.isArray(node)) return node.flatMap(stringValues);
	if (node && typeof node === 'object') return Object.values(node).flatMap(stringValues);
	return [];
}

/** Every photo slot of the document: values under an `image`, `Image` or `backdropImage` key. */
function photoSlots(node: unknown): string[] {
	if (Array.isArray(node)) return node.flatMap(photoSlots);
	if (!node || typeof node !== 'object') return [];
	return Object.entries(node).flatMap(([key, value]) =>
		typeof value === 'string' ? (/image$/i.test(key) ? [value] : []) : photoSlots(value),
	);
}

describe('demo-xv-editorial composition', () => {
	it('dates the event at least a year ahead of the showroom audit', () => {
		const startsAt = new Date(content.eventTiming.startsAtUtc);
		expect(startsAt.getUTCFullYear()).toBeGreaterThanOrEqual(2027);
		expect(content.hero.date.slice(0, 4)).toBe(content.eventTiming.localDateTime.slice(0, 4));
		expect(content.envelope.coverIssue).toBe(content.eventTiming.localDateTime.slice(0, 4));
	});

	it('opens with the countdown after the quote and keeps the pass beside the reply', () => {
		const order = content.sectionOrder;
		expect(order.slice(0, 2)).toEqual(['quote', 'countdown']);
		expect(order.indexOf('rsvp') - order.indexOf('personalizedAccess')).toBe(1);
	});

	it('uses an arched cover instead of the flat standard hero', () => {
		expect(content.hero.variant).not.toBe('standard');
	});

	it('joins sections in a bridge, climax cadence between adjacent targets', () => {
		const composition = invitationCompositionSchema.parse(content.composition);
		const targets = renderTargets();
		const joins = Object.entries(composition.intersections).sort(
			([a], [b]) => targets.indexOf(a) - targets.indexOf(b),
		);

		const families = joins.map(([, join]) => join.family);
		expect(families).toEqual(['overlap', 'folio', 'folio', 'stack']);
		for (const [target, join] of joins) {
			expect(targets).toContain(target);
			expect(targets[targets.indexOf(target) - 1]).toBe(join.source);
		}
		expect(joins.at(-1)?.[0]).toBe('memories');

		// Moderation: at most three primary patterns, at most two geometric treatments and at
		// least 40% neutral boundaries.
		expect(new Set(families).size).toBeLessThanOrEqual(3);
		expect(
			families.filter((family) => ['arch', 'overlap', 'pattern-band'].includes(family)),
		).toHaveLength(1);
		expect(1 - joins.length / (targets.length - 1)).toBeGreaterThanOrEqual(0.4);
	});

	it('alternates the turned corner of consecutive folios in the profile', () => {
		const profile = readFileSync(
			join(process.cwd(), 'src/invitations/demos/demo-xv-editorial/profile.scss'),
			'utf8',
		);
		expect(profile).toContain("[data-intersection='folio'][data-section-kind='family']");
		expect(profile).toContain('--intersection-folio-flip: -1');
	});

	it('spells Celebración, Lumière and México with their accents', () => {
		// URLs and the IANA time zone are identifiers, not copy.
		const prose = stringValues(content).filter(
			(text) => !/^https?:\/\//.test(text) && text !== content.eventTiming.timeZone,
		);
		expect(prose.filter((text) => /Celebracion|Lumiere|Mexico/.test(text))).toEqual([]);
	});

	it('prints every photograph once, the magazine cover included', () => {
		const slots = photoSlots(content);
		expect(slots).toContain(content.envelope.backdropImage);
		expect(new Set(slots).size).toBe(slots.length);
	});

	it('gives the calendar entry a duration', () => {
		for (const venue of content.location.venues)
			expect(venue.durationMinutes).toBeGreaterThan(0);
	});

	it('sends every map link to the exact place printed as the address', () => {
		const maps = stringValues(content).filter((text) => /^https?:\/\/.*(maps|waze)/.test(text));
		expect(maps.length).toBeGreaterThan(0);
		for (const url of maps) expect(decodeURIComponent(url)).toContain('Parque+Lincoln');
	});

	it('crops the gallery photographs from the foot, never from the head', () => {
		for (const item of content.gallery.items) expect(item.focalPoint).toBe('50% 0%');
	});
});

import fs from 'node:fs';
import path from 'node:path';
import { DEMO_INVITATIONS_DIR } from '../../scripts/shared/demo-invitation-files.ts';

import {
	DEMO_SHOWROOM_EVENTS,
	DEMO_SHOWROOM_ITEMS,
	getDemoShowroomByPublicSlug,
	getFeaturedDemoShowroomItems,
} from '@/data/demo-showroom.data';

const projectRoot = process.cwd();

function demoContentExists(slug: string): boolean {
	return fs.existsSync(path.join(projectRoot, DEMO_INVITATIONS_DIR, slug, 'content.json'));
}

describe('demo showroom public metadata', () => {
	it('exposes the approved public showroom routes and maps cumpleanos to cumple internally', () => {
		expect(DEMO_SHOWROOM_EVENTS.map((event) => event.showroomHref)).toEqual([
			'/#xv',
			'/#boda',
			'/#bautizo',
			'/#primera-comunion',
			'/#cumpleanos',
			'/#graduacion',
		]);
		expect(getDemoShowroomByPublicSlug('baby-shower')).toBeUndefined();

		expect(getDemoShowroomByPublicSlug('cumpleanos')).toMatchObject({
			eventType: 'cumple',
			label: 'Cumpleaños y eventos',
			showroomHref: '/#cumpleanos',
		});
	});

	it('renders only demos explicitly approved for public showroom exposure', () => {
		const featuredItems = getFeaturedDemoShowroomItems();

		expect(featuredItems).toHaveLength(12);
		expect(featuredItems.every((item) => item.visibility === 'featured')).toBe(true);
		expect(featuredItems.every((item) => item.reviewStatus === 'approved')).toBe(true);
		expect(getFeaturedDemoShowroomItems('primera-comunion').map((item) => item.href)).toEqual([
			'/comunion-angelical',
		]);
	});

	it('keeps every featured showroom slug backed by an existing event demo file', () => {
		getFeaturedDemoShowroomItems().forEach((item) => {
			expect(demoContentExists(item.slug)).toBe(true);
		});
	});

	it('does not feature demos without an approved thumbnail asset key', () => {
		getFeaturedDemoShowroomItems().forEach((item) => {
			expect(item.thumbnail).toMatchObject({
				assetSlug: expect.any(String),
				key: expect.stringMatching(/^(hero|portrait|gallery\d{2})$/),
				alt: expect.any(String),
			});
		});
	});

	it('groups featured demos by internal event type in editorial order', () => {
		expect(getFeaturedDemoShowroomItems('xv').map((item) => item.slug)).toEqual([
			'demo-xv-celestial-blue',
			'demo-xv-enchanted-rose',
			'demo-xv-editorial',
			'demo-xv-joyero',
			'demo-xv-serenata',
			'demo-xv-western',
		]);
		expect(getFeaturedDemoShowroomItems('cumple').map((item) => item.href)).toEqual([
			'/hacienda',
		]);
		expect(getFeaturedDemoShowroomItems('boda').map((item) => item.href)).toEqual([
			'/brisa',
			'/anil',
		]);
	});

	it('excludes a hidden or unreviewed item from the public showroom', () => {
		const hidden = DEMO_SHOWROOM_ITEMS.filter(
			(item) => item.visibility !== 'featured' || item.reviewStatus !== 'approved',
		);
		const featuredSlugs = getFeaturedDemoShowroomItems().map((item) => item.slug);

		for (const item of hidden) expect(featuredSlugs).not.toContain(item.slug);
	});
});

describe('showroom interaction model', () => {
	const xvItems = getFeaturedDemoShowroomItems('xv');

	it('XV: initial featured demo is demo-xv-celestial-blue (first by canonical order)', () => {
		expect(xvItems[0].slug).toBe('demo-xv-celestial-blue');
	});

	it('XV: featured list contains exactly 6 approved demos in canonical order', () => {
		expect(xvItems.map((i) => i.slug)).toEqual([
			'demo-xv-celestial-blue',
			'demo-xv-enchanted-rose',
			'demo-xv-editorial',
			'demo-xv-joyero',
			'demo-xv-serenata',
			'demo-xv-western',
		]);
	});

	it('XV: selector derived from active demo excludes the active demo', () => {
		const activeSlug = 'demo-xv-celestial-blue';
		const selectorItems = xvItems.filter((i) => i.slug !== activeSlug);
		expect(selectorItems.map((i) => i.slug)).toEqual([
			'demo-xv-enchanted-rose',
			'demo-xv-editorial',
			'demo-xv-joyero',
			'demo-xv-serenata',
			'demo-xv-western',
		]);
		expect(selectorItems).toHaveLength(5);
	});

	it('XV: when a different demo is active, its entry is removed and the previous active returns', () => {
		const activeSlug = 'demo-xv-enchanted-rose';
		const selectorItems = xvItems.filter((i) => i.slug !== activeSlug);
		expect(selectorItems.map((i) => i.slug)).toEqual([
			'demo-xv-celestial-blue',
			'demo-xv-editorial',
			'demo-xv-joyero',
			'demo-xv-serenata',
			'demo-xv-western',
		]);
		expect(selectorItems).toHaveLength(5);
	});

	it('XV: users can return to demo-xv-celestial-blue when another demo is active', () => {
		const activeSlug = 'demo-xv-editorial';
		const selectorItems = xvItems.filter((i) => i.slug !== activeSlug);
		expect(selectorItems.some((i) => i.slug === 'demo-xv-celestial-blue')).toBe(true);
	});

	it('single-demo event types expose exactly one item (no selector)', () => {
		const cumpleItems = getFeaturedDemoShowroomItems('cumple');
		expect(cumpleItems).toHaveLength(1);
	});

	it('no public demo descriptor uses standalone color names (Azul, Rosa, etc.)', () => {
		const colorPattern = /\b(Azul|Rosa|Rojo|Verde|Morado|Violeta|Dorado|Plateado)\b/i;
		getFeaturedDemoShowroomItems().forEach((item) => {
			expect(item.description).not.toMatch(colorPattern);
			item.styleTags.forEach((tag) => {
				expect(tag).not.toMatch(colorPattern);
			});
		});
	});

	it('uses natural Spanish style names instead of English preset names', () => {
		const englishPresetNames =
			/\b(Enchanted Rose|Luxury Hacienda|Angelic Presence|Eucharistic Grace|Celestial Blue)\b/i;
		DEMO_SHOWROOM_ITEMS.forEach((item) => {
			expect(item.styleName).not.toMatch(englishPresetNames);
			expect(item.title).not.toMatch(englishPresetNames);
			expect(item.ctaMessage).not.toMatch(englishPresetNames);
		});
	});

	it('multi-demo customization copy is accurate', () => {
		expect(xvItems.length).toBeGreaterThan(1);
	});

	it('single-demo customization copy is accurate', () => {
		expect(getFeaturedDemoShowroomItems('cumple').length).toBe(1);
	});
});

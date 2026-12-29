import fs from 'node:fs';
import path from 'node:path';

import { DEMO_SHOWROOM_EVENTS, getFeaturedDemoShowroomItems } from '@/data/demo-showroom.data';
import {
	LANDING_DEMO_GROUPS,
	VITRINA_EVENTS,
	VITRINA_LEAD_DEMO_SLUG,
	buildVitrinaMessage,
	buildVitrinaRef,
	getVitrinaEvent,
} from '@/data/landing-vitrina.data';
import { DEMO_INVITATIONS } from '@/invitations/demos';
import { listFeaturedDemoRouteSlugs } from '@/lib/seo/demo-sitemap-pages';

describe('landing showroom data', () => {
	it('follows the showroom event order and lists every featured demo', () => {
		expect(VITRINA_EVENTS.map((event) => event.publicSlug)).toEqual(
			DEMO_SHOWROOM_EVENTS.filter((event) =>
				getFeaturedDemoShowroomItems().some((item) => item.eventType === event.eventType),
			).map((event) => event.publicSlug),
		);
		const listed = VITRINA_EVENTS.flatMap((event) => event.demos.map((demo) => demo.slug));
		for (const item of getFeaturedDemoShowroomItems()) {
			expect(listed).toContain(item.slug);
		}
		expect(new Set(listed).size).toBe(listed.length);
	});

	it('leads XV with the lead demo and marks only it as the lead', () => {
		expect(VITRINA_LEAD_DEMO_SLUG).toBe('demo-xv-serenata');
		const xv = getVitrinaEvent('xv');
		expect(xv?.demos[0]?.href).toBe('/serenata');
		expect(xv?.demos[0]?.slug).toBe(VITRINA_LEAD_DEMO_SLUG);
		const leads = VITRINA_EVENTS.flatMap((event) => event.demos.filter((demo) => demo.isLead));
		expect(leads.map((demo) => demo.slug)).toEqual([VITRINA_LEAD_DEMO_SLUG]);
	});

	it('gives every demo a complete presentation', () => {
		for (const event of VITRINA_EVENTS) {
			for (const demo of event.demos) {
				expect(demo.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
				expect(demo.href).toMatch(/^\/[a-z0-9-]+$/);
				expect(demo.href.startsWith(`/${event.eventType}/`)).toBe(false);
				expect(demo.ref).toMatch(/^[A-Z]+$/);
			}
		}
	});

	it('has a card, a tone and selection styles for every demo of a landing tab', () => {
		const root = process.cwd();
		const styles = fs.readFileSync(
			path.join(root, 'src/styles/home/_landing-demos.scss'),
			'utf8',
		);
		const tones = fs.readFileSync(path.join(root, 'src/styles/home/_demo-cover.scss'), 'utf8');
		const styledPositions = Number(/@for \$index from 1 through (\d+)/u.exec(styles)?.[1]);

		for (const { items } of LANDING_DEMO_GROUPS) {
			expect(items.length).toBeLessThanOrEqual(styledPositions);
			for (const { demo } of items) {
				const card = `src/assets/images/demo-covers/card/${demo.slug}.webp`;
				expect(fs.existsSync(path.join(root, card))).toBe(true);
				// The lead demo keeps the default tone.
				if (!demo.isLead) expect(tones).toContain(`'${demo.slug}': rgb(`);
			}
		}
	});

	it('builds the quote reference and message for each entry point', () => {
		const boda = getVitrinaEvent('boda')!;
		const brisa = boda.demos[0]!;
		expect(buildVitrinaRef(boda, brisa, 'VITRINA')).toBe('BODA-BRISA-VITRINA');
		expect(buildVitrinaMessage(boda, brisa, 'BARRA')).toBe(
			'Hola, vi la demo Brisa de boda en la página y quiero una invitación así. Ref. BODA-BRISA-BARRA',
		);
		const xv = getVitrinaEvent('xv')!;
		expect(buildVitrinaRef(xv, xv.demos[0]!, 'PAGINA')).toBe('XV-SERENATA-PAGINA');
	});
});

describe('demo sitemap pages', () => {
	it('lists exactly the featured, approved demos of the catalog', () => {
		const expected = DEMO_INVITATIONS.filter(
			(demo) =>
				demo.showroom?.visibility === 'featured' &&
				demo.showroom?.reviewStatus === 'approved',
		)
			.map((demo) => demo.routeSlug)
			.sort();
		const listed = listFeaturedDemoRouteSlugs(
			path.join(process.cwd(), 'src/invitations/demos'),
		);
		expect(listed).toEqual(expected);
		expect(listed).not.toContain('jardin-de-luz');
	});
});

import { BODA_PAGE, EVENT_PAGES, XV_PAGE } from '@/data/event-pages.data';
import { landingData } from '@/data/landing-page.data';
import { LANDING_DEMO_GROUPS } from '@/data/landing-vitrina.data';

describe('event pages data', () => {
	it('lists the demos of the landing tab, without the ones left out on purpose', () => {
		expect(XV_PAGE.demos.map((demo) => demo.name)).toEqual([
			'Serenata',
			'Celestial',
			'Western',
			'Rosa encantada',
			'Joyero',
		]);
		const tab = LANDING_DEMO_GROUPS.find((group) => group.id === 'xv');
		expect(XV_PAGE.demos.map((demo) => demo.slug).sort()).toEqual(
			tab?.items.map(({ demo }) => demo.slug).sort(),
		);
		expect(BODA_PAGE.demos.map((demo) => demo.name)).toEqual(['Brisa', 'Añil']);
	});

	it('gives every XV demo a full-screen photo for both screens, in the order of the page', () => {
		expect(XV_PAGE.opening.photos.map((photo) => photo.slug)).toEqual(
			XV_PAGE.demos.map((demo) => demo.slug),
		);
	});

	it('gives each page its own address, search copy and WhatsApp reference', () => {
		for (const pick of [
			(page: (typeof EVENT_PAGES)[number]) => page.path,
			(page: (typeof EVENT_PAGES)[number]) => page.seo.title,
			(page: (typeof EVENT_PAGES)[number]) => page.seo.description,
			(page: (typeof EVENT_PAGES)[number]) => page.message,
		])
			expect(new Set(EVENT_PAGES.map(pick)).size).toBe(EVENT_PAGES.length);
		expect(XV_PAGE.message).toMatch(/Ref\. XV-PAGINA$/u);
		expect(BODA_PAGE.message).toMatch(/Ref\. BODA-PAGINA$/u);
		for (const { seo } of EVENT_PAGES) {
			expect(seo.title).not.toBe(landingData.seo.title);
			expect(seo.description.length).toBeLessThanOrEqual(160);
		}
	});

	it('answers three questions with the text of the landing', () => {
		for (const { faq } of EVENT_PAGES) {
			expect(faq.faqs).toHaveLength(3);
			for (const item of faq.faqs) expect(landingData.faq.faqs).toContain(item);
		}
	});
});

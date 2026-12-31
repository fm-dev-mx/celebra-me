import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ustedFormPattern } from '../helpers/tu-register';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

/** Extracts quoted string and template literal contents (the visible copy) from a TS source. */
function stringLiterals(source: string): string[] {
	return [...source.matchAll(/'((?:[^'\\]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)].map(
		(match) => match[1] ?? match[2] ?? '',
	);
}

describe('landing copy register', () => {
	it('addresses visitors with "tú" in the landing data', () => {
		const offenders = stringLiterals(read('src/data/landing-page.data.ts')).filter((text) =>
			ustedFormPattern.test(text),
		);
		expect(offenders).toEqual([]);
	});

	it.each([
		'src/pages/terminos.astro',
		'src/pages/privacidad.astro',
		'src/pages/404.astro',
		'src/pages/demos/index.astro',
		'src/pages/demos/xv.astro',
		'src/pages/demos/boda.astro',
		'src/components/home/EventNameScreens.astro',
		'src/components/home/EventNameStyles.astro',
		'src/components/home/EventPage.astro',
		'src/data/event-pages.data.ts',
		'src/components/home/Hero.astro',
		'src/components/home/LandingDemos.astro',
		'src/components/home/LandingSteps.astro',
		'src/components/home/LandingPartyDay.astro',
		'src/components/home/LandingTestimonials.astro',
		'src/components/home/LandingPricing.astro',
		'src/components/home/LandingFaq.astro',
		'src/components/home/LandingClosing.astro',
		'src/components/home/StickyWhatsAppBar.astro',
		'src/data/footer.data.ts',
		'src/data/demo-showroom.data.ts',
		'src/data/product-pages.data.ts',
		'src/components/product/ProductPage.astro',
	])('addresses visitors with "tú" in %s', (path) => {
		const offenders = read(path)
			.split('\n')
			.filter((line) => ustedFormPattern.test(line));
		expect(offenders).toEqual([]);
	});

	it('publishes the privacy notice without review placeholders', () => {
		const privacy = read('src/pages/privacidad.astro');
		expect(privacy).not.toContain('[');
		expect(privacy).not.toMatch(/borrador técnico/i);
		expect(privacy).not.toMatch(/nodemailer|gmail/i);
		expect(privacy).toContain('Francisco Mendoza');
		expect(privacy).toContain('Los Mochis, Sinaloa');
		expect(privacy).toContain('contacto@celebra-me.com');
	});
});

import path from 'node:path';
import { compile } from 'sass-embedded';

const projectRoot = path.resolve(__dirname, '../..');
const profileSelector = '.event--demo-xv-celestial-blue.theme-preset--celestial-blue';

function compileRules(relativePath: string): CSSStyleRule[] {
	const style = document.createElement('style');
	style.textContent = compileCss(relativePath);
	document.head.append(style);
	try {
		return Array.from(style.sheet!.cssRules).filter(
			(rule): rule is CSSStyleRule => rule instanceof CSSStyleRule,
		);
	} finally {
		style.remove();
	}
}

function compileCss(relativePath: string): string {
	return compile(path.join(projectRoot, relativePath), {
		loadPaths: [path.join(projectRoot, 'node_modules')],
	}).css;
}

describe('Quote and family presentation controls', () => {
	let quoteRules: CSSStyleRule[];
	let familyRules: CSSStyleRule[];
	let profileRules: CSSStyleRule[];
	let celestialHeroRules: CSSStyleRule[];
	let intersectionRules: CSSStyleRule[];

	beforeAll(() => {
		quoteRules = compileRules('src/styles/invitation/_quote.scss');
		familyRules = compileRules('src/styles/invitation/_family.scss');
		profileRules = compileRules('src/invitations/demos/demo-xv-celestial-blue/profile.scss');
		celestialHeroRules = compileRules('src/styles/themes/sections/hero/_celestial-blue.scss');
		intersectionRules = compileRules('src/styles/invitation/_section-intersections.scss');
	});

	it('retains the shared presentation defaults at their property consumers', () => {
		const cases = [
			['.quote-section', 'min-height', 'var(--quote-min-height, 40svh)'],
			['.quote-section', 'text-align', 'var(--quote-text-align, center)'],
			['.quote-container', 'max-width', 'var(--quote-container-max-width, 800px)'],
			['.quote-mark', 'margin', 'var(--quote-mark-margin, 0 auto 1.5rem)'],
			['.quote-line', 'margin-block-start', 'var(--quote-line-margin-start, 1em)'],
			[
				'.quote-line + .quote-line',
				'padding-inline-start',
				'var(--quote-continuation-indent, 0)',
			],
			['.quote-author-container', 'justify-content', 'var(--quote-author-justify, center)'],
			['.family__item', 'align-items', 'var(--family-item-align, center)'],
		];
		for (const [selector, property, value] of cases) {
			const rule = [...quoteRules, ...familyRules].find(
				(candidate) => candidate.selectorText === selector,
			);
			expect(rule).toBeDefined();
			expect(rule!.style.getPropertyValue(property)).toBe(value);
		}
	});

	it('gives an opted-in quote arch its restrained asymmetric entrance shape', () => {
		const rule = intersectionRules.find(
			(candidate) =>
				candidate.selectorText.includes('[data-section-kind=quote]') &&
				candidate.selectorText.includes('[data-intersection=arch]'),
		);
		expect(rule).toBeDefined();
		expect(rule!.style.getPropertyValue('--intersection-surface')).toBe(
			'var(--color-surface-primary)',
		);
		expect(rule!.style.getPropertyValue('--intersection-arch-height-fallback')).toBe(
			'clamp(1.5rem, 3vw, 2.75rem)',
		);
		expect(rule!.style.getPropertyValue('--intersection-arch-mask')).toContain('32 7C44 3');
	});

	it('keeps the first fold hero-only and carries its night into the quote and countdown', () => {
		const nightBandRule = profileRules.find(
			(candidate) =>
				candidate.selectorText.includes('[data-section-kind=quote]') &&
				candidate.selectorText.includes('[data-section-kind=countdown]'),
		);
		const heroHeightRule = celestialHeroRules.find(
			(candidate) =>
				candidate.selectorText.includes('.invitation-hero') &&
				candidate.style.getPropertyValue('min-height') === '100svh',
		);
		expect(heroHeightRule).toBeDefined();
		expect(nightBandRule).toBeDefined();
		expect(nightBandRule!.style.getPropertyValue('--section-band-paper')).toContain(
			'var(--color-deep-blue-graphite)',
		);
		// The quote base still paints its own surface; the profile only clears it over the band.
		const quoteSurfaceRule = quoteRules.find(
			(candidate) => candidate.selectorText === '.quote-section',
		);
		expect(quoteSurfaceRule!.style.getPropertyValue('background')).toBe(
			'var(--quote-bg, var(--quote-bg-fallback))',
		);
		// The blend seams belong to the interlude and the itinerary, never to the quote.
		expect(
			profileRules.some(
				(candidate) =>
					candidate.selectorText.includes('[data-intersection=atmospheric-blend]') &&
					candidate.selectorText.includes('quote'),
			),
		).toBe(false);
	});

	it('scopes the editorial quote and the letter family overrides to Celestial Blue without a blur or compositing workaround', () => {
		const quote = profileRules.find(
			(rule) => rule.selectorText === `${profileSelector} .quote-section`,
		)!;
		const family = profileRules.find((rule) => rule.selectorText === profileSelector)!;
		expect(quote).toBeDefined();
		expect(family).toBeDefined();
		expect(quote.style.getPropertyValue('--quote-text-align')).toBe('start');
		expect(quote.style.getPropertyValue('--quote-content-weight')).toBe('500');
		expect(quote.style.getPropertyValue('--quote-content-style')).toBe('italic');
		expect(quote.style.getPropertyValue('--quote-content-shadow')).toBe('none');
		expect(quote.style.getPropertyValue('--quote-continuation-indent')).toBe('1.5em');
		expect(quote.style.getPropertyValue('--quote-line-margin-start')).toBe('0');
		expect(family.style.getPropertyValue('--family-item-align')).toBe('flex-start');
		expect(family.style.getPropertyValue('--family-group-text-align')).toBe('left');
		// The letter has no rule under its headline, so the divider keeps no token of its own.
		expect(family.style.getPropertyValue('--family-divider')).toBe('');
		for (const property of [
			'filter',
			'backdrop-filter',
			'transform',
			'will-change',
			'text-shadow',
		]) {
			expect(quote.style.getPropertyValue(property)).toBe('');
		}
		for (const rule of profileRules) {
			if (
				rule.style.getPropertyValue('--quote-text-align') ||
				rule.style.getPropertyValue('--family-item-align')
			) {
				expect(rule.selectorText.startsWith(profileSelector)).toBe(true);
			}
		}
	});

	it('indents only an explicit continuation paragraph, leaving the first paragraph unchanged', () => {
		const quote = document.createElement('blockquote');
		quote.innerHTML = '<p class="quote-line">First</p><p class="quote-line">Continuation</p>';
		const indentRules = quoteRules.filter((rule) =>
			rule.style
				.getPropertyValue('padding-inline-start')
				.includes('--quote-continuation-indent'),
		);
		expect(indentRules).toHaveLength(1);
		expect(quote.children[0].matches(indentRules[0].selectorText)).toBe(false);
		expect(quote.children[1].matches(indentRules[0].selectorText)).toBe(true);
	});
});

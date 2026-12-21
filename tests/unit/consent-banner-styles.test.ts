import fs from 'node:fs';
import path from 'node:path';

import { compile } from 'sass-embedded';

import { tuFormPattern } from '../helpers/tu-register';

const ROOT = process.cwd();
const BANNER_ASTRO_PATH = 'src/components/common/ConsentBanner.astro';
const BANNER_SCSS_PATH = 'src/styles/components/_consent-banner.scss';

function findCssRuleBody(css: string, selector: string): string {
	const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const match = css.match(new RegExp(`^${escaped}\\s*\\{([^{}]*)\\}`, 'mu'));
	if (!match) {
		throw new Error(`Missing CSS rule for ${selector}`);
	}
	return match[1];
}

describe('consent banner mobile compactness and touch targets', () => {
	const astroSource = fs.readFileSync(path.join(ROOT, BANNER_ASTRO_PATH), 'utf8');
	const scssSource = fs.readFileSync(path.join(ROOT, BANNER_SCSS_PATH), 'utf8');
	const { css } = compile(path.join(ROOT, BANNER_SCSS_PATH), {
		loadPaths: [path.join(ROOT, 'src/styles')],
	});

	it('uses shared a11y mixins instead of handwritten 44px declarations', () => {
		expect(scssSource).toContain("@use '../global/a11y' as a11y;");
		expect(scssSource).not.toMatch(/^\s*min-height:\s*44px\s*;/mu);
		expect(scssSource).not.toMatch(/^\s*outline-offset:\s*2px\s*;/mu);
		expect(scssSource.match(/@include a11y\.touch-target;/gu)).toHaveLength(3);
		expect(scssSource).toContain('@include a11y.focus-ring(');
		expect(scssSource).toContain('@include a11y.reduced-motion');
	});

	it('emits >=44px touch targets for banner and modal interactive controls', () => {
		for (const selector of [
			'#consent-banner-root .consent-link-btn',
			'#consent-banner-root .consent-btn',
		]) {
			const body = findCssRuleBody(css, selector);
			expect(body).toMatch(/\bmin-height:\s*44px\s*;/u);
			expect(body).toMatch(/\bmin-width:\s*44px\s*;/u);
		}

		const toggleBody = findCssRuleBody(css, '#consent-preferences-modal .consent-toggle');
		expect(toggleBody).toMatch(/\bmin-height:\s*44px\s*;/u);
		expect(toggleBody).toMatch(/\bwidth:\s*44px\s*;/u);
		expect(toggleBody).toMatch(/\bflex-shrink:\s*0\s*;/u);
	});

	it('keeps preferences trigger in the action row rather than inline inside text', () => {
		const barMatch = astroSource.match(
			/<div id="consent-banner-bar"[\s\S]*?<div class="consent-banner-btn-group">([\s\S]*?)<\/div>/,
		);
		expect(barMatch).not.toBeNull();
		const textSectionMatch = astroSource.match(
			/<p class="consent-banner-text">([\s\S]*?)<\/p>/,
		);
		expect(textSectionMatch).not.toBeNull();
		expect(textSectionMatch![1]).not.toContain('consent-open-preferences');
		expect(barMatch![1]).toContain('id="consent-open-preferences"');
		expect(barMatch![1]).not.toContain('id="consent-reject"');
		expect(barMatch![1]).toContain('id="consent-accept"');
	});

	it('keeps visitor-facing copy in the "usted" register without "tu" forms', () => {
		const markupSection = astroSource.slice(
			astroSource.indexOf('<div id="consent-banner-root">'),
			astroSource.indexOf('<script>'),
		);
		const visibleText = markupSection
			.replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
			.replace(/<[^>]+>/g, ' ');
		expect(tuFormPattern.test(visibleText)).toBe(false);
	});
	it('fills Aceptar on the card and offers Rechazar next to Guardar in the preferences', () => {
		const actions = astroSource.match(/<div class="consent-modal-actions">([\s\S]*?)<\/div>/u);
		expect(actions?.[1]).toMatch(/id="consent-reject" class="consent-btn">Rechazar</u);
		expect(actions?.[1]).toMatch(/id="consent-modal-save" class="consent-btn">Guardar</u);
		expect(astroSource).toMatch(
			/id="consent-accept" class="consent-btn consent-btn--primary"/u,
		);
		expect(astroSource).toMatch(/id="consent-open-preferences" class="consent-link-btn"/u);
		const primary = findCssRuleBody(css, '#consent-banner-root .consent-btn--primary');
		expect(primary).toMatch(/\bbackground:\s*var\(--color-text-primary\)/u);
		expect(primary).toMatch(/(?:^|[\s;{])color:\s*var\(--color-surface-elevated/u);
		expect(findCssRuleBody(css, '#consent-banner-bar .consent-banner-btn-group')).toMatch(
			/\bflex-wrap:\s*wrap/u,
		);
		expect(primary).not.toMatch(/\b(padding|min-height|min-width|font-size|font-weight):/u);
	});

	it('renders a floating light card with 12px margins that does not block the page', () => {
		const bar = findCssRuleBody(css, '#consent-banner-bar');
		expect(bar).toMatch(/\bposition:\s*fixed\s*;/u);
		expect(bar).toMatch(
			/\binset:\s*auto 12px calc\(12px \+ env\(safe-area-inset-bottom\)\)\s*;/u,
		);
		expect(bar).toMatch(/\bborder-radius:/u);
		expect(bar).toContain('var(--color-surface-elevated');
		expect(astroSource).toContain(
			'¿Unas cookies? Nos dicen qué diseños gustan y qué anuncios funcionan.',
		);
	});

	it('uses semantic color variables only, with no hard-coded dark palette', () => {
		expect(scssSource).not.toMatch(/rgb\(\s*(17 17 17|26 26 26|201 168 76)/u);
		expect(scssSource).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
		expect(scssSource).toContain('var(--color-action-primary)');
	});

	it('moves preferences into a native modal dialog with optional cookies off', () => {
		expect(astroSource).toMatch(/<dialog id="consent-preferences-modal"/u);
		expect(astroSource).not.toContain('role="dialog"');
		expect(astroSource).toContain('showModal()');
		expect(astroSource).not.toMatch(/<input[^>]*\bchecked\b/u);
		expect(astroSource).toContain("addEventListener('close'");
		// tracking-chain.spec.ts switches each purpose through its visible track.
		expect(astroSource).toContain('id="consent-analytics-track"');
		expect(astroSource).toContain('id="consent-marketing-track"');
	});
});

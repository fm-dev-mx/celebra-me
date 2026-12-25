import { test, expect, type Page } from '@playwright/test';
import { buildSync } from 'esbuild';
import { compile } from 'sass-embedded';

const css = compile('src/styles/layout/_event-wrapper.scss', { loadPaths: [process.cwd()] }).css;

const script = buildSync({
	stdin: {
		contents: `import { initSmoothScroll } from './src/lib/invitation/smooth-scroll';
			initSmoothScroll();`,
		resolveDir: process.cwd(),
		loader: 'ts',
	},
	bundle: true,
	format: 'iife',
	write: false,
}).outputFiles[0].text;

const markup = `<style>
		body { margin: 0; }
		#event-header { position: fixed; inset: 0 0 auto; height: 70px; }
		section { height: 1200px; }
		#rsvp { scroll-margin-top: 28px; }
		.scene { height: 3000px; }
		#family-section { position: sticky; top: 0; height: 625px; scroll-margin-top: -1000px; }
		${css}
	</style>
	<main class="event-theme-wrapper" data-motion="editorial">
		<header id="event-header">
			<a href="#family-section">Familia</a><a href="#galeria">Galería</a><a href="#rsvp">RSVP</a>
		</header>
		<section></section>
		<div class="scene"><section id="family-section"></section></div>
		<section id="galeria"></section>
		<section id="rsvp"></section>
		<section></section>
	</main>`;

const scrollTop = (page: Page) => page.evaluate(() => window.scrollY);

test.describe('smooth glide to an internal link', () => {
	test.use({ viewport: { width: 1366, height: 625 } });

	// `#family-section` is a pinned scene whose negative margin starts it already under way.
	for (const [id, sectionTop, restingTop] of [
		['family-section', 1200, -906],
		['galeria', 4200, 94],
		['rsvp', 5400, 122],
	] as const) {
		test(`#${id} stops where the native jump does`, async ({ page }) => {
			await page.setContent(markup);
			await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView());
			const native = await scrollTop(page);
			expect(native).toBeCloseTo(sectionTop - restingTop, 0);
			await page.evaluate(() => window.scrollTo(0, 0));

			await page.addScriptTag({ content: script });
			await expect(page.locator('html')).toHaveClass(/lenis/);
			await page.locator(`a[href="#${id}"]`).click();

			// The glide and any correction after it are over once the page has moved and stays put.
			await expect.poll(() => scrollTop(page)).toBeGreaterThan(0);
			await expect
				.poll(async () => {
					const before = await scrollTop(page);
					await page.waitForTimeout(250);
					return (await scrollTop(page)) === before;
				})
				.toBe(true);
			expect(Math.abs((await scrollTop(page)) - native)).toBeLessThanOrEqual(1);
		});
	}
});

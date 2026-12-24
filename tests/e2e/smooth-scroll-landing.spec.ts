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
		${css}
	</style>
	<main class="event-theme-wrapper" data-motion="editorial">
		<header id="event-header"><a href="#galeria">Galería</a><a href="#rsvp">RSVP</a></header>
		<section></section>
		<section id="galeria"></section>
		<section id="rsvp"></section>
		<section></section>
	</main>`;

const topOf = (page: Page, id: string) =>
	page.locator(`#${id}`).evaluate((el) => el.getBoundingClientRect().top);

test.describe('smooth glide to an internal link', () => {
	test.use({ viewport: { width: 1366, height: 625 } });

	for (const [id, restingTop] of [
		['galeria', 94],
		['rsvp', 122],
	] as const) {
		test(`#${id} stops where the native jump does`, async ({ page }) => {
			await page.setContent(markup);
			await page.locator(`#${id}`).evaluate((el) => el.scrollIntoView());
			expect(await topOf(page, id)).toBeCloseTo(restingTop, 0);
			await page.evaluate(() => window.scrollTo(0, 0));

			await page.addScriptTag({ content: script });
			await expect(page.locator('html')).toHaveClass(/lenis/);
			await page.locator(`a[href="#${id}"]`).click();

			await expect
				.poll(async () => Math.abs((await topOf(page, id)) - restingTop))
				.toBeLessThanOrEqual(1);
			// The corrections that follow a glide must not move the section away from there.
			await expect(page.locator('html')).not.toHaveClass(/lenis-scrolling/);
			expect(Math.abs((await topOf(page, id)) - restingTop)).toBeLessThanOrEqual(1);
		});
	}
});

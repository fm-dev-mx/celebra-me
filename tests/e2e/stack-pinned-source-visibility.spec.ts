import { expect, test, type Page } from '@playwright/test';
import { waitForSettledAnimations } from './harness/settled-animations';

/**
 * A stack intersection pins its source while the next section rises over it. A source taller than
 * the viewport must still be read to its end before it is covered: scrolled through the whole
 * intersection, the deepest point of each pinned section that was ever on screen and not under the
 * section after it reaches its height minus 24 px. Every sticky section wrapper counts, so a pin a
 * composition adds on its own is held to the same rule.
 */
const ROUTES = [
	{ name: 'editorial', path: '/xv/demo-xv-editorial?skipEnvelope=true', stackSource: 'rsvp' },
	{
		name: 'celestial',
		path: '/xv/demo-xv-celestial-blue?skipEnvelope=true',
		stackSource: 'gifts',
	},
] as const;

const VIEWPORTS = [
	{ name: 'mobile', width: 375, height: 812 },
	{ name: 'desktop', width: 1440, height: 900 },
] as const;

const TOLERANCE_PX = 24;
const STEP_PX = 24;

interface PinnedReading {
	kind: string;
	height: number;
	deepest: number;
}

async function measurePinnedSections(page: Page): Promise<PinnedReading[]> {
	return page.evaluate(async (step) => {
		const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
		const scrollTo = async (top: number) => {
			window.scrollTo({ top, behavior: 'instant' });
			await frame();
			await frame();
		};
		const pinned = [
			...document.querySelectorAll<HTMLElement>(
				'#invitation-sections-container > .invitation-section-wrapper',
			),
		].filter((wrapper) => getComputedStyle(wrapper).position === 'sticky');

		const readings = [];
		for (const wrapper of pinned) {
			const incoming = wrapper.nextElementSibling as HTMLElement | null;
			if (!incoming) continue;
			await scrollTo(0);
			const start = wrapper.getBoundingClientRect().top + window.scrollY - window.innerHeight;
			const end = incoming.getBoundingClientRect().top + window.scrollY;
			let deepest = 0;
			for (let y = Math.max(0, start); y <= end; y += step) {
				await scrollTo(y);
				const box = wrapper.getBoundingClientRect();
				const visibleBottom = Math.min(
					box.bottom,
					incoming.getBoundingClientRect().top,
					window.innerHeight,
				);
				deepest = Math.max(deepest, visibleBottom - box.top);
			}
			readings.push({
				kind: wrapper.dataset.sectionKind ?? '',
				height: wrapper.offsetHeight,
				deepest,
			});
		}
		return readings;
	}, STEP_PX);
}

for (const route of ROUTES) {
	for (const viewport of VIEWPORTS) {
		test(`shows each pinned section of ${route.name} to its end on ${viewport.name}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.emulateMedia({ reducedMotion: 'no-preference' });
			await page.goto(route.path);

			const source = page.locator(
				`.invitation-section-wrapper[data-section-kind="${route.stackSource}"][data-intersection-anchor="stack"]`,
			);
			await expect(source).toHaveCount(1);
			await expect(source).toHaveCSS('position', 'sticky');
			// Scroll the sections in once so lazy islands hydrate and entrances reach their final size.
			await page.evaluate(() =>
				window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
			);
			await source.scrollIntoViewIfNeeded();
			await waitForSettledAnimations(page);

			const readings = await measurePinnedSections(page);
			expect(readings.map((reading) => reading.kind)).toContain(route.stackSource);
			for (const reading of readings) {
				expect(
					reading.deepest,
					`${reading.kind} is ${reading.height}px tall in a ${viewport.height}px viewport`,
				).toBeGreaterThanOrEqual(reading.height - TOLERANCE_PX);
			}
		});
	}
}

// A source whose pin is turned off (a mobile composition override, the keepsake pass) must not keep
// the bottom-pin offset: on a relatively positioned box a negative `top` shifts the section up over
// the one before it.
for (const route of [
	{ path: '/cumple/demo-cumple-luxury-hacienda?skipEnvelope=true', width: 390, height: 844 },
	{ path: '/boda/demo-brisa?skipEnvelope=true', width: 1440, height: 900 },
]) {
	test(`keeps an unpinned stack source in place on ${route.path} at ${route.width}px`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: route.width, height: route.height });
		await page.goto(route.path);
		const source = page.locator(
			'.invitation-section-wrapper[data-intersection-anchor="stack"]',
		);
		await expect(source).toHaveCount(1);
		await expect(source).toHaveCSS('position', 'relative');
		await expect(source).toHaveCSS('top', '0px');
	});
}

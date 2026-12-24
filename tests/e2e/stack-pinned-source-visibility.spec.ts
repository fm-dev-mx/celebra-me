import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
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
// Recompositing alone moves a channel by up to 30 levels; a section showing through moves it further.
const SHOW_THROUGH_LEVELS = 40;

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

interface FollowerReading {
	kind: string;
	samples: number;
	coveredBy: string[];
}

// Every section after the incoming one scrolls past the pinned source, which holds until the
// sections container ends; no sampled point of a later section may resolve to a pinned wrapper.
async function measureFollowers(page: Page): Promise<FollowerReading[]> {
	return page.evaluate(async (step) => {
		const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
		const wrappers = [
			...document.querySelectorAll<HTMLElement>(
				'#invitation-sections-container > .invitation-section-wrapper',
			),
		];
		const anchor = wrappers.findIndex(
			(wrapper) => wrapper.dataset.intersectionAnchor === 'stack',
		);
		const pinned = new Set(
			wrappers.filter((wrapper) => getComputedStyle(wrapper).position === 'sticky'),
		);
		const readings = [];
		for (const follower of wrappers.slice(anchor + 2)) {
			if (pinned.has(follower)) continue;
			const top = follower.getBoundingClientRect().top + window.scrollY;
			const coveredBy = new Set<string>();
			let samples = 0;
			for (
				let y = top - window.innerHeight / 2;
				y < top + follower.offsetHeight;
				y += step * 8
			) {
				window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
				await frame();
				await frame();
				const box = follower.getBoundingClientRect();
				for (
					let py = Math.max(box.top, 0) + 2;
					py < Math.min(box.bottom, window.innerHeight) - 2;
					py += step * 2
				) {
					for (const px of [0.25, 0.5, 0.75].map((f) => box.left + box.width * f)) {
						const hit = document.elementFromPoint(px, py);
						const owner = hit?.closest<HTMLElement>(
							'#invitation-sections-container > .invitation-section-wrapper',
						);
						if (!owner) continue;
						samples += 1;
						if (owner !== follower && pinned.has(owner)) {
							coveredBy.add(owner.dataset.sectionKind ?? '');
						}
					}
				}
			}
			readings.push({
				kind: follower.dataset.sectionKind ?? '',
				samples,
				coveredBy: [...coveredBy],
			});
		}
		return readings;
	}, STEP_PX);
}

for (const route of ROUTES) {
	for (const viewport of VIEWPORTS) {
		test(`paints every later section of ${route.name} over the pin on ${viewport.name}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.emulateMedia({ reducedMotion: 'no-preference' });
			await page.goto(route.path);
			await page.evaluate(() =>
				window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
			);
			await waitForSettledAnimations(page);
			// The check measures nothing unless the declared source renders as the pinned anchor.
			const source = page.locator(
				`.invitation-section-wrapper[data-section-kind="${route.stackSource}"][data-intersection-anchor="stack"]`,
			);
			await expect(source).toHaveCount(1);
			await expect(source).toHaveCSS('position', 'sticky');

			const readings = await measureFollowers(page);
			expect(readings.length).toBeGreaterThan(0);
			for (const reading of readings) {
				expect(reading.samples, `${reading.kind} was sampled`).toBeGreaterThan(0);
				expect(
					reading.coveredBy,
					`${reading.kind} paints over every pinned section`,
				).toEqual([]);
			}
		});
	}
}

async function countChangedPixels(before: Buffer, after: Buffer): Promise<number> {
	const [a, b] = await Promise.all(
		[before, after].map((image) => sharp(image).removeAlpha().raw().toBuffer()),
	);
	let changed = 0;
	for (let i = 0; i < a.length; i += 3) {
		const moved = [0, 1, 2].some(
			(channel) => Math.abs(a[i + channel] - b[i + channel]) > SHOW_THROUGH_LEVELS,
		);
		if (moved) changed += 1;
	}
	return changed;
}

// Winning the hit test is not enough: a transparent section still lets the pin show through it. With
// each later section filling the viewport, hiding the pinned sections must leave it as it was.
for (const route of ROUTES) {
	for (const viewport of VIEWPORTS) {
		test(`hides the pin behind every later section of ${route.name} on ${viewport.name}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await page.goto(route.path);
			await page.evaluate(() =>
				window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }),
			);
			await waitForSettledAnimations(page);

			const { pinned, followers } = await page.evaluate(() => {
				const wrappers = [
					...document.querySelectorAll<HTMLElement>(
						'#invitation-sections-container > .invitation-section-wrapper',
					),
				];
				const sticky = wrappers.filter(
					(wrapper) => getComputedStyle(wrapper).position === 'sticky',
				);
				for (const wrapper of sticky) wrapper.dataset.pinned = '';
				const anchor = wrappers.findIndex(
					(wrapper) => wrapper.dataset.intersectionAnchor === 'stack',
				);
				return {
					pinned: sticky.length,
					followers: wrappers
						.slice(anchor + 2)
						.filter((wrapper) => !sticky.includes(wrapper))
						.map((wrapper) => wrapper.dataset.sectionKind ?? ''),
				};
			});
			expect(pinned).toBeGreaterThan(0);
			expect(followers.length).toBeGreaterThan(0);

			for (const kind of followers) {
				const clip = await page.evaluate((sectionKind) => {
					const wrapper = document.querySelector<HTMLElement>(
						`#invitation-sections-container > [data-section-kind="${sectionKind}"]`,
					)!;
					const top = wrapper.getBoundingClientRect().top + window.scrollY;
					window.scrollTo({ top, behavior: 'instant' });
					const box = wrapper.getBoundingClientRect();
					const y = Math.max(0, Math.ceil(box.top));
					return {
						x: 0,
						y,
						width: document.documentElement.clientWidth,
						height: Math.floor(Math.min(box.bottom, window.innerHeight)) - y,
					};
				}, kind);
				await waitForSettledAnimations(page);
				const shown = await page.screenshot({ clip, animations: 'disabled' });
				const hide = await page.addStyleTag({
					content: '[data-pinned], [data-pinned] * { visibility: hidden !important; }',
				});
				const hidden = await page.screenshot({ clip, animations: 'disabled' });
				await hide.evaluate((node) => (node as Element).remove());
				expect(
					await countChangedPixels(shown, hidden),
					`${kind} lets the pinned section show through`,
				).toBe(0);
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

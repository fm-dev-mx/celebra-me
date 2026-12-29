import {
	hideOperationalTooling,
	assertNoOperationalTooling,
	initializeVisualCapture,
	captureStablePage,
	waitForVisualHydration,
	prepareCompletePage,
} from './harness/complete-page-capture';
import { auditCriticalLayout, CRITICAL_TEXT_SELECTORS } from './harness/critical-layout-audit';
import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {
	CANONICAL_VARIANT_REGISTRY,
	type CanonicalVariantSection,
	type CanonicalVariantCssOwner,
} from '../../src/lib/invitation/section-variants';
import { buildSyntheticVariantEvent } from '../fixtures/structural-variants/synthetic-variant-fixtures';
import {
	CROSS_PRESET_REPRESENTATIVE_VARIANTS,
	VISUAL_VIEWPORTS,
	visualVariantCaseFile,
} from '../../scripts/screenshot/visual-coverage-contract';
import { hashVisualValue } from './harness/visual-parity-metadata';
import {
	assertVisualComparisonReady,
	isVisualParityDeferred,
	resolveVisualParityMode,
	VISUAL_PARITY_DEFERRED_REASON,
} from './harness/visual-baseline-policy';
import { markVisualSuiteStarted, resolveVisualOutputRoot } from './harness/visual-capture-record';
import {
	collectCaptureGeometry,
	shouldProbeCaptureGeometry,
	writeCaptureGeometry,
} from './harness/capture-geometry-probe';
import {
	recordVisualCapture,
	settleVisualCaptureWithRecapture,
} from './harness/visual-capture-settlement';

const VIEWPORTS = VISUAL_VIEWPORTS;

const VISUAL_PARITY_MODE = resolveVisualParityMode();
const ACCEPTED_BASELINES_MANIFEST = path.resolve(
	process.cwd(),
	'tests/e2e/visual-baselines/manifest.json',
);
assertVisualComparisonReady(VISUAL_PARITY_MODE, ACCEPTED_BASELINES_MANIFEST);

function isExpectedVisualDependency(rawUrl: string, documentOrigin: string): boolean {
	try {
		return new URL(rawUrl).origin === documentOrigin;
	} catch {
		return false;
	}
}
function getSectionSelector(section: CanonicalVariantSection): string {
	if (section === 'hero')
		return '#inicio, section.invitation-hero, [data-screenshot-section="hero"]';
	const componentName = section === 'personalizedAccess' ? 'personalized-access' : section;
	return `.invitation-section-wrapper[data-section-kind="${componentName}"]`;
}
function getSectionLocator(page: Page, section: CanonicalVariantSection) {
	return page.locator(getSectionSelector(section));
}

test('gift registry event identifier geometry stays fixed during the first complete-page capture', async ({
	page,
}) => {
	test.setTimeout(60_000);
	await page.setViewportSize({ width: 1440, height: 900 });
	await initializeVisualCapture(page);
	await page.goto('/xv/valentina-hernandez?skipEnvelope=true&screenshot=true&animations=off');
	await prepareCompletePage(page);
	const number = page.locator('.gift-card__table-number-code').first();
	await expect(number).toBeVisible();
	const before = await number.boundingBox();
	const height = await page.evaluate(() => document.documentElement.scrollHeight);
	await page.screenshot({ fullPage: true, animations: 'disabled' });
	expect(await number.boundingBox()).toEqual(before);
	expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height);
});

// Forcing an entrance to its end while the compositor was starting it left a stale raster in the
// capture (the editorial cover, a block low or painted twice), so running animations end by
// themselves. That raster is intermittent; the waiting that prevents it is what is asserted.
test('capture waits for a running entrance animation instead of forcing its end', async ({
	page,
}) => {
	await initializeVisualCapture(page);
	await page.setContent(
		'<style>@keyframes enter { from { opacity: 0; transform: translateY(20px) } }' +
			'h1 { animation: enter 600ms 400ms both }</style><h1>Entrance</h1>',
	);
	const started = await page.evaluate(() => performance.now());
	await waitForVisualHydration(page);
	const waited = (await page.evaluate(() => performance.now())) - started;
	expect(waited).toBeGreaterThan(700);
});

test('certified comparison rejects a deliberately different rendered page', async ({ page }) => {
	test.skip(
		VISUAL_PARITY_MODE !== 'compare',
		'Negative comparison proof only applies to certification.',
	);
	const file = 'jewelry-box-desktop-countdown-standard.png';
	const reference = fs.readFileSync(path.resolve('tests/e2e/visual-baselines', file));
	await page.setViewportSize({
		width: reference.readUInt32BE(16),
		height: reference.readUInt32BE(20),
	});
	await page.setContent(
		'<html><body style="margin:0;background:#ff0000;height:100vh"></body></html>',
	);
	await expect(
		expect(page).toHaveScreenshot(file, { timeout: 1500, maxDiffPixels: 0 }),
	).rejects.toThrow(/pixels.*different/);
});

test.describe('Registry-Driven Visual Portability Suite', () => {
	// Captures are independent; the run teardown aggregates their records across workers.
	test.describe.configure({ mode: 'parallel', retries: 0 });
	test.skip(isVisualParityDeferred(), VISUAL_PARITY_DEFERRED_REASON);
	test.beforeAll(() => markVisualSuiteStarted(resolveVisualOutputRoot(), 'variants'));
	// Baseline Preset: jewelry-box (all registered canonical variants)
	for (const entry of CANONICAL_VARIANT_REGISTRY) {
		for (const vp of VIEWPORTS) {
			test(`capture baseline: ${entry.section}.${entry.variant} @ ${vp.name} (jewelry-box)`, async ({
				page,
			}) => {
				await runVariantVisualTest(
					page,
					entry.section,
					entry.variant,
					'jewelry-box',
					vp,
					entry.cssOwner,
				);
			});
		}
	}

	// Cross-Preset Verification: celestial-blue (10 representative variants)
	for (const rep of CROSS_PRESET_REPRESENTATIVE_VARIANTS) {
		const registryEntry = CANONICAL_VARIANT_REGISTRY.find(
			(e) => e.section === rep.section && e.variant === rep.variant,
		);

		for (const vp of VIEWPORTS) {
			test(`capture cross-preset: ${rep.section}.${rep.variant} @ ${vp.name} (celestial-blue)`, async ({
				page,
			}) => {
				expect(
					registryEntry,
					`Cross-preset representative is missing from the canonical registry: ${rep.section}.${rep.variant}`,
				).toBeDefined();
				if (!registryEntry) {
					throw new Error(
						`Missing canonical registry entry for ${rep.section}.${rep.variant}`,
					);
				}
				await runVariantVisualTest(
					page,
					rep.section,
					rep.variant,
					'celestial-blue',
					vp,
					registryEntry.cssOwner,
				);
			});
		}
	}
});

async function runVariantVisualTest(
	page: Page,
	section: CanonicalVariantSection,
	variant: string,
	preset: string,
	vp: { name: string; width: number; height: number },
	cssOwner: CanonicalVariantCssOwner | string,
) {
	await initializeVisualCapture(page);
	if (section === 'countdown') {
		await page.addInitScript(() => {
			const intervalIds: number[] = [];
			const browserWindow: Window = window;
			const setInterval = browserWindow.setInterval.bind(browserWindow);
			browserWindow.setInterval = (
				handler: TimerHandler,
				timeout?: number,
				...args: unknown[]
			) => {
				const id = setInterval(handler, timeout, ...args);
				intervalIds.push(id);
				return id;
			};
			Object.assign(window, { __countdownCaptureIntervalIds: intervalIds });
		});
	}
	const consoleErrors: string[] = [];
	const pageErrors: string[] = [];
	const externalRequests: string[] = [];
	let documentOrigin: string | undefined;
	await page.route('**/*', async (route) => {
		const request = route.request();
		const requestUrl = request.url();
		if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
			documentOrigin ??= new URL(requestUrl).origin;
		}
		if (
			/^https?:/iu.test(requestUrl) &&
			documentOrigin &&
			!isExpectedVisualDependency(requestUrl, documentOrigin)
		) {
			externalRequests.push(requestUrl);
			await route.abort();
			return;
		}
		await route.continue();
	});

	page.on('console', (msg) => {
		if (msg.type() === 'error') {
			const text = msg.text();
			if (!text.includes('ERR_NO_BUFFER_SPACE')) {
				consoleErrors.push(text);
			}
		}
	});

	page.on('pageerror', (err) => {
		pageErrors.push(err.message);
	});

	await page.setViewportSize({ width: vp.width, height: vp.height });

	const url = `/test/variant?section=${encodeURIComponent(section)}&variant=${encodeURIComponent(variant)}&preset=${encodeURIComponent(preset)}`;
	const response = await page.goto(url, { waitUntil: 'load' });

	expect(response?.status()).toBe(200);

	// 1. Verify expected theme class on body
	const body = page.locator('body');
	await expect(body).toHaveClass(new RegExp(`theme-preset--${preset}`));

	// 2. Verify target section element and variant attribute
	const target = getSectionLocator(page, section);
	await expect(target).toBeVisible();
	await target.scrollIntoViewIfNeeded();

	// Wait for document fonts and images to load
	await page.evaluate(() => document.fonts?.ready);
	await page.evaluate(async () => {
		const maxScroll = Math.max(document.documentElement.scrollHeight, window.innerHeight);
		for (let y = 0; y <= maxScroll; y += Math.max(window.innerHeight, 1)) {
			window.scrollTo(0, y);
			await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
		}
		window.scrollTo(0, 0);
	});
	await page.evaluate(async () => {
		const images = Array.from(document.querySelectorAll('img'));
		await Promise.all(
			images.map((img) =>
				img.complete
					? Promise.resolve()
					: new Promise((res) => {
							img.onload = res;
							img.onerror = res;
						}),
			),
		);
	});
	const brokenImages = await page.evaluate(() =>
		Array.from(document.images)
			.filter((image) => image.currentSrc && image.naturalWidth === 0)
			.map((image) => image.currentSrc),
	);
	expect(brokenImages).toEqual([]);
	expect(
		externalRequests,
		`External dependencies are forbidden for ${section}.${variant}.`,
	).toEqual([]);

	const hasVariant = await target.evaluate((el, v) => {
		return (
			el.getAttribute('data-variant') === v ||
			Boolean(el.querySelector(`[data-variant="${v}"]`))
		);
	}, variant);
	expect(hasVariant).toBe(true);

	// 3. Verify exact CSS ownership across all categories and absence of origin-profile CSS
	const stylesheets = await page.evaluate(() =>
		Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')).map(
			(link) => ({
				href: link.href,
				canonicalOwner: link.dataset.canonicalCssOwner ?? null,
			}),
		),
	);
	const hasOriginProfile = stylesheets.some(({ href }) => href.includes('invitation-profiles'));
	expect(hasOriginProfile).toBe(false);

	const canonicalOwners = stylesheets
		.map(({ canonicalOwner }) => canonicalOwner)
		.filter((owner): owner is string => Boolean(owner));
	if (cssOwner.startsWith('src/styles/themes/sections/')) {
		expect(
			canonicalOwners,
			'CSS owner verification failed for ' +
				section +
				'.' +
				variant +
				': expected exact owner "' +
				cssOwner +
				'". Observed canonical owners: ' +
				JSON.stringify(canonicalOwners),
		).toContain(cssOwner);
	} else if (cssOwner.startsWith('section-base:')) {
		const hasPresetBundle = stylesheets.some(
			({ href }) =>
				href.includes('invitation-presets/' + preset) ||
				href.includes('invitation-sections-by-preset/' + preset) ||
				href.includes(preset),
		);
		expect(
			hasPresetBundle,
			'CSS owner verification failed for ' +
				section +
				'.' +
				variant +
				': expected active preset bundle "' +
				preset +
				'" for owner "' +
				cssOwner +
				'". Observed stylesheets: ' +
				JSON.stringify(stylesheets),
		).toBe(true);
		const sectionDir =
			section === 'personalizedAccess'
				? 'personalized-access'
				: section === 'thankYou'
					? 'thank-you'
					: section;
		expect(
			canonicalOwners.some((owner) =>
				owner.startsWith('src/styles/themes/sections/' + sectionDir + '/'),
			),
			'CSS owner verification failed for ' +
				section +
				'.' +
				variant +
				': a section-base variant must not load modular section CSS. Observed canonical owners: ' +
				JSON.stringify(canonicalOwners),
		).toBe(false);
	}
	// 4. Bounded clipping and overlap layout audit
	const layoutAudit = await target.evaluate((sectionEl) => {
		const docWidth = window.innerWidth;
		const issues: string[] = [];

		const isExempt = (el: Element): boolean => {
			if (
				el.getAttribute('aria-hidden') === 'true' ||
				el.getAttribute('data-decorative') === 'true' ||
				el.getAttribute('role') === 'presentation'
			) {
				return true;
			}
			const token = `${el.className} ${el.id}`.toLowerCase();
			if (
				/ambient|backdrop|background|bg|overlay|grain|mesh|pattern|flourish|glow|texture|divider|watermark|scroll-indicator|photo-frame|hero__background|animated-line/.test(
					token,
				)
			) {
				return true;
			}
			return Boolean(
				el.closest(
					'[aria-hidden="true"], [data-decorative="true"], [role="presentation"], .invitation-hero__background, .invitation-hero__scroll-indicator, .photo-frame',
				),
			);
		};

		const candidateSelectors = [
			'h1, h2, h3, h4, h5, h6',
			'p',
			'a[href], button, input, select, textarea, label',
			'.countdown__value, .countdown__label',
			'.invitation-hero__title, .invitation-hero__label, .invitation-hero__date, .invitation-hero__time, .invitation-hero__venue',
			'.thank-you-message, .closing-name',
			'.access-card, .rsvp__radio-card',
			'.event-location__card-content-list',
			'.gallery__item img, .thank-you-editorial__media img',
		].join(', ');

		const isVisibleElement = (el: HTMLElement): boolean => {
			if (isExempt(el)) return false;
			const style = window.getComputedStyle(el);
			if (
				style.display === 'none' ||
				style.visibility === 'hidden' ||
				parseFloat(style.opacity || '1') === 0
			) {
				return false;
			}
			const rect = el.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) return false;
			const isMedia = /^(A|BUTTON|INPUT|SELECT|TEXTAREA|IMG|PICTURE|SVG)$/i.test(el.tagName);
			return isMedia || Boolean(el.textContent?.trim());
		};

		const checkAncestorClipping = (el: HTMLElement, rect: DOMRect) => {
			let parent = el.parentElement;
			while (parent && parent !== document.body) {
				const style = window.getComputedStyle(parent);
				const clips = /^(hidden|clip|scroll|auto)$/i;
				if (clips.test(style.overflowX) || clips.test(style.overflowY)) {
					const pRect = parent.getBoundingClientRect();
					const clippedX =
						clips.test(style.overflowX) &&
						(rect.left < pRect.left - 4 || rect.right > pRect.right + 4);
					const clippedY =
						clips.test(style.overflowY) &&
						(rect.top < pRect.top - 4 || rect.bottom > pRect.bottom + 4);
					if (clippedX || clippedY) {
						issues.push(
							`Clipped by ancestor <${parent.tagName.toLowerCase()} class="${parent.className}">: <${el.tagName.toLowerCase()} class="${el.className}">`,
						);
						break;
					}
				}
				parent = parent.parentElement;
			}
		};

		const checkOverlap = (elements: HTMLElement[]) => {
			for (let i = 0; i < elements.length; i++) {
				for (let j = i + 1; j < elements.length; j++) {
					const el1 = elements[i];
					const el2 = elements[j];
					if (el1.contains(el2) || el2.contains(el1)) continue;

					const r1 = el1.getBoundingClientRect();
					const r2 = el2.getBoundingClientRect();
					const overlapX = Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left);
					const overlapY = Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top);

					if (overlapX > 8 && overlapY > 8) {
						const z1 = parseInt(window.getComputedStyle(el1).zIndex || '0', 10);
						const z2 = parseInt(window.getComputedStyle(el2).zIndex || '0', 10);
						const bothMeaningfulText = Boolean(
							el1.textContent?.trim() && el2.textContent?.trim(),
						);
						if (!bothMeaningfulText && z1 !== z2 && (z1 <= 0 || z2 <= 0)) continue;
						issues.push(
							`Unintended overlap (${Math.round(overlapX)}x${Math.round(overlapY)}px) between <${el1.tagName.toLowerCase()} class="${el1.className}"> and <${el2.tagName.toLowerCase()} class="${el2.className}">`,
						);
					}
				}
			}
		};

		const criticalElements = Array.from(
			sectionEl.querySelectorAll<HTMLElement>(candidateSelectors),
		).filter(isVisibleElement);

		for (const el of criticalElements) {
			const rect = el.getBoundingClientRect();
			if (rect.left < -2 || rect.right > docWidth + 2) {
				issues.push(
					`Horizontal overflow: <${el.tagName.toLowerCase()} class="${el.className}"> [${Math.round(rect.left)}, ${Math.round(rect.right)}] exceeds viewport width ${docWidth}`,
				);
			}
			checkAncestorClipping(el, rect);
		}

		checkOverlap(criticalElements);

		return {
			issues,
			checkedCount: criticalElements.length,
		};
	});

	expect(
		layoutAudit.issues,
		`Layout clipping/overlap audit failed for ${section}.${variant} @ ${vp.name} (${preset}):\n${layoutAudit.issues.join('\n')}`,
	).toEqual([]);

	expect(
		await target.evaluate(auditCriticalLayout, {
			criticalTextSelectors: CRITICAL_TEXT_SELECTORS,
		}),
		`Critical text audit failed for ${section}.${variant} @ ${vp.name} (${preset})`,
	).toEqual([]);

	// 5. Verify no horizontal document overflow
	const hasOverflow = await page.evaluate(() => {
		return document.documentElement.scrollWidth > window.innerWidth;
	});
	expect(hasOverflow).toBe(false);

	// 6. Verify no console or unhandled errors
	expect(consoleErrors).toEqual([]);
	expect(pageErrors).toEqual([]);

	await hideOperationalTooling(page);
	await assertNoOperationalTooling(page);

	// 7. Deterministic normalizations
	// Normalize dynamic countdown digits and clear intervals so visual structure, styling,
	// and typography are tested deterministically without live clock-ticking drift.
	if (section === 'countdown') {
		await page.evaluate(() => {
			// Clock-backed timer IDs are opaque and can start at very large values.
			const captureWindow = window as Window & { __countdownCaptureIntervalIds?: number[] };
			if (!captureWindow.__countdownCaptureIntervalIds)
				throw new Error('Missing capture timer registry.');
			for (const id of captureWindow.__countdownCaptureIntervalIds) window.clearInterval(id);
			const values = document.querySelectorAll<HTMLElement>('.countdown__value');
			const defaults = ['173', '12', '34', '56'];
			values.forEach((v, i) => {
				v.textContent = defaults[i] ?? '00';
			});
		});
	}

	await waitForVisualHydration(page);

	// 8. Capture the viewport image, compare it and record it for the run manifest
	const snapshotName = visualVariantCaseFile({ preset, viewport: vp.name, section, variant });
	// Layout inputs just before the first capture, recorded only for local probe loops.
	const geometryBeforeCapture =
		process.env.VISUAL_GEOMETRY_PROBE === '1'
			? await collectCaptureGeometry(page, getSectionSelector(section))
			: undefined;
	const captureStarted = Date.now();
	const viewportSnapshotBuffer = await captureStablePage(page);
	const captureMs = Date.now() - captureStarted;
	const settlement = await settleVisualCaptureWithRecapture({
		testInfo: test.info(),
		mode: VISUAL_PARITY_MODE,
		file: snapshotName,
		image: viewportSnapshotBuffer,
		recapture: async () => {
			// Late on purpose: tells slow painting from a real change.
			await page.waitForTimeout(500);
			await waitForVisualHydration(page);
			return captureStablePage(page);
		},
	});
	if (shouldProbeCaptureGeometry(settlement.comparisonResult)) {
		await writeCaptureGeometry(
			test.info(),
			page,
			getSectionSelector(section),
			settlement.observedSha256,
			geometryBeforeCapture,
		);
	}
	const syntheticEvent = buildSyntheticVariantEvent({
		section,
		variant,
		themePreset: preset,
	});
	const contentHash = hashVisualValue(syntheticEvent.data);
	const assetHash = hashVisualValue({ source: 'synthetic-variant-fixture', preset });

	recordVisualCapture(
		'variants',
		{
			kind: 'variant',
			section,
			variant,
			preset,
			viewport: vp.name,
			cssOwner,
			fixtureIdentity: `synthetic:${section}.${variant}`,
			file: snapshotName,
			sha256: settlement.storedSha256,
			contentHash,
			assetHash,
			comparisonResult: settlement.comparisonResult,
		},
		settlement,
		captureMs,
	);
}

test('portrait-letter preserves the production mobile portrait and serif letter geometry', async ({
	page,
}) => {
	await page.setViewportSize({ width: 414, height: 896 });
	await page.goto(
		'/test/variant?section=thankYou&variant=portrait-letter&preset=enchanted-rose',
		{ waitUntil: 'load' },
	);
	await page.evaluate(() => document.fonts.ready);
	const section = page.locator('.thank-you-section');
	await section.scrollIntoViewIfNeeded();
	const geometry = await section.evaluate((root) => {
		const media = root.querySelector<HTMLElement>('.thank-you-editorial__media')!;
		const message = root.querySelector<HTMLElement>('.thank-you-message')!;
		return {
			portraitWidth: media.getBoundingClientRect().width,
			fontSize: Number.parseFloat(getComputedStyle(message).fontSize),
			fontFamily: getComputedStyle(message).fontFamily,
			paddingTop: Number.parseFloat(getComputedStyle(root).paddingTop),
		};
	});
	// Measured on the accepted Production deployment at the same viewport.
	expect(geometry.portraitWidth).toBeCloseTo(256.68, 1);
	expect(geometry.fontSize).toBeCloseTo(25.668, 2);
	expect(geometry.fontFamily).toContain('Cormorant Garamond');
	expect(geometry.paddingTop).toBeCloseTo(152, 1);
});

for (const preset of ['celestial-blue', 'jewelry-box']) {
	test(`portrait-keepsake preserves a narrow portrait and serif letter in ${preset}`, async ({
		page,
	}) => {
		await page.setViewportSize({ width: 414, height: 896 });
		await page.goto(
			`/test/variant?section=thankYou&variant=portrait-keepsake&preset=${preset}`,
			{ waitUntil: 'load' },
		);
		await page.evaluate(() => document.fonts.ready);
		const section = page.locator('.thank-you-section');
		const geometry = await section.evaluate((root) => {
			const media = root.querySelector<HTMLElement>('.thank-you-editorial__media')!;
			const message = root.querySelector<HTMLElement>('.thank-you-message')!;
			return {
				width: media.getBoundingClientRect().width,
				height: media.getBoundingClientRect().height,
				fontSize: parseFloat(getComputedStyle(message).fontSize),
				font: getComputedStyle(message).fontFamily,
				displayFont: getComputedStyle(root).getPropertyValue('--font-display').trim(),
			};
		});
		expect(geometry.width).toBeCloseTo(256, 1);
		expect(geometry.height).toBeCloseTo(256, 1);
		// A 4:5 portrait must retain its intrinsic ratio, as delivered in Production.
		await section.locator('.photo-image').evaluate(async (element) => {
			const image = element as HTMLImageElement;
			image.removeAttribute('srcset');
			image.src =
				'data:image/svg+xml,' +
				encodeURIComponent(
					'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="tan"/></svg>',
				);
			await image.decode();
		});
		const intrinsicHeight = await section
			.locator('.thank-you-editorial__media')
			.evaluate((element) => element.getBoundingClientRect().height);
		expect(intrinsicHeight).toBeCloseTo(320, 1);

		expect(geometry.fontSize).toBeCloseTo(25.668, 2);
		expect(geometry.font.replace(/["']/g, '')).toBe(geometry.displayFont.replace(/["']/g, ''));
	});
}

test('public celestial demo resolves portrait-keepsake from its content', async ({ page }) => {
	await page.setViewportSize({ width: 414, height: 896 });
	await page.goto('/xv/demo-xv-celestial-blue', { waitUntil: 'load' });
	const section = page.locator('.thank-you-section');
	await expect(section).toHaveAttribute('data-variant', 'portrait-keepsake');
	const geometry = await section.evaluate((root) => ({
		width: root.querySelector('.thank-you-editorial__media')!.getBoundingClientRect().width,
		fontSize: parseFloat(getComputedStyle(root.querySelector('.thank-you-message')!).fontSize),
	}));
	expect(geometry.width).toBeCloseTo(256, 1);
	expect(geometry.fontSize).toBeCloseTo(25.668, 2);
});

test('critical text audit rejects clipped numerals and overflowing section titles', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.setContent(`<main>
		<div style="width:40px;overflow:hidden;line-height:1"><span class="countdown__value" style="white-space:nowrap;font-size:32px;line-height:1">173173</span></div>
		<h2 class="gifts-section__title" style="white-space:nowrap;width:120px;font-size:40px">Mesa de regalos para la celebración</h2>
		<div style="height:12px;overflow:hidden"><h2 class="family__title" style="font-size:40px;line-height:1.2;margin:0">Familia</h2></div>
	</main>
	<section id="fine">
		<span class="countdown__value sr-only">99</span>
		<div style="height:32px;overflow:hidden"><span class="countdown__value" style="font-size:32px;line-height:1">12</span></div>
	</section>`);
	const issues = await page
		.locator('main')
		.evaluate(auditCriticalLayout, { criticalTextSelectors: CRITICAL_TEXT_SELECTORS });
	expect(issues).toEqual(
		expect.arrayContaining([
			'Critical text .countdown__value clipped by ancestor',
			'Critical text .gifts-section__title exceeds the viewport',
			'Critical text .gifts-section__title overflows its own box',
			'Critical text .family__title clipped by ancestor',
		]),
	);
	// Screen-reader copies and a tight line box that only cuts empty ascender space pass.
	expect(
		await page
			.locator('#fine')
			.evaluate(auditCriticalLayout, { criticalTextSelectors: CRITICAL_TEXT_SELECTORS }),
	).toEqual([]);
	// Without the opt-in, only the hero checks run.
	expect(await page.locator('main').evaluate(auditCriticalLayout)).toEqual([]);
});

test('section captures exclude a consent banner mounted after capture setup', async ({ page }) => {
	const { hideFixedOverlaysForCapture } =
		await import('../../scripts/screenshot/element-capture');
	await page.setContent(
		'<main><p>Contenido de la invitación</p></main><aside data-music-player>Audio</aside>',
	);
	const restore = await hideFixedOverlaysForCapture(page);
	await page.evaluate(() => {
		const root = document.createElement('div');
		root.id = 'consent-banner-root';
		root.textContent = 'Aviso de cookies';
		document.body.append(root);
	});
	await expect(page.locator('#consent-banner-root')).toBeHidden();
	await expect(page.locator('[data-music-player]')).toBeHidden();
	await expect(page.locator('main')).toBeVisible();
	await restore();
	await expect(page.locator('#consent-banner-root')).toBeVisible();
});

test('venue maps render in-house illustrations without external requests', async ({ page }) => {
	const externalRequests: string[] = [];
	page.on('request', (request) => {
		const { protocol, hostname } = new URL(request.url());
		if (/^https?:$/u.test(protocol) && !['127.0.0.1', 'localhost'].includes(hostname))
			externalRequests.push(request.url());
	});
	await page.goto('/test/variant?section=location&variant=standard&preset=jewelry-box', {
		waitUntil: 'networkidle',
	});
	const location = page.locator('#event-location');
	await location.scrollIntoViewIfNeeded();
	await expect(location.locator('[data-map-provider="illustration"]').first()).toBeVisible();
	await expect(location.locator('a[href="https://maps.app.goo.gl/example1"]')).toBeVisible();
	await expect(location.locator('iframe[src*="maps"]')).toHaveCount(0);
	expect(
		await location
			.locator('.venue-map-illustration')
			.first()
			.evaluate((node) => getComputedStyle(node).filter),
	).toBe('grayscale(0.12) contrast(1.02) brightness(0.82)');
	expect(externalRequests).toEqual([]);
});

test('diagnostic randomness repeats across fresh documents without becoming constant', async ({
	page,
}) => {
	const { stabilizeCaptureRandomness } = await import('../../scripts/screenshot/element-capture');
	await stabilizeCaptureRandomness(page);
	const values: number[][] = [];
	for (let pass = 0; pass < 2; pass++) {
		await page.goto('about:blank');
		values.push(await page.evaluate(() => Array.from({ length: 4 }, () => Math.random())));
	}
	expect(values[0]).toEqual(values[1]);
	expect(new Set(values[0]).size).toBe(4);
});

test('ornamented access preserves explicit inherited presentation tokens', async ({ page }) => {
	await page.goto(
		'/test/variant?section=personalizedAccess&variant=ornamented&preset=jewelry-box',
	);
	const access = page.locator('.personalized-access');
	await expect(access).toBeVisible();
	await access.evaluate((element) => {
		const parent = element.parentElement!;
		parent.style.setProperty('--pa-corner-opacity', '0.25');
		parent.style.setProperty('--pa-card-glow', 'none');
	});
	await expect(access.locator('.access-card__corner').first()).toHaveCSS('opacity', '0.25');
	const glow = await access
		.locator('.access-card')
		.evaluate((element) => getComputedStyle(element, '::after').backgroundImage);
	expect(glow).toBe('none');
});

test('complete-page stabilization allows slow encoding across a changed first frame', async ({
	page,
}) => {
	await page.setContent('<style>body { margin: 0; background: red; }</style>');
	const screenshot = page.screenshot.bind(page);
	const first = await screenshot();
	await page.evaluate(() => {
		document.body.style.background = 'blue';
	});
	const final = await screenshot();
	let calls = 0;
	page.screenshot = async () => {
		// Simulates the slow capture this test is about.
		await page.waitForTimeout(3000);
		return ++calls === 1 ? first : final;
	};
	try {
		expect((await captureStablePage(page, true)).equals(final)).toBe(true);
		expect(calls).toBe(3);
	} finally {
		page.screenshot = screenshot;
	}
});

for (const fullPage of [false, true]) {
	test(`${fullPage ? 'complete-page' : 'viewport'} capture rejects a visible frame change`, async ({
		page,
	}) => {
		await page.setContent(
			'<style>body { margin: 0; min-height: 2000px; background: red; }</style>',
		);
		const screenshot = page.screenshot.bind(page);
		const first = await screenshot({ fullPage, animations: 'disabled' });
		let calls = 0;
		page.screenshot = async (options) => {
			const image = await screenshot(options);
			if (++calls === 1) {
				await page.evaluate(() => {
					document.body.style.background = 'blue';
				});
			}
			return image;
		};
		try {
			const stable = await captureStablePage(page, fullPage);
			expect(calls).toBeGreaterThanOrEqual(3);
			expect(stable.equals(first)).toBe(false);
			expect(stable.equals(await screenshot({ fullPage, animations: 'disabled' }))).toBe(
				true,
			);
		} finally {
			page.screenshot = screenshot;
		}
	});
}

test('capture accepts imperceptible raster noise without requiring byte identity', async ({
	page,
}) => {
	await page.setContent('<style>body { margin: 0; background: rgb(100,100,100); }</style>');
	const screenshot = page.screenshot.bind(page);
	const first = await screenshot();
	await page.evaluate(() => {
		document.body.style.background = 'rgb(101,101,101)';
	});
	const second = await screenshot();
	expect(first.equals(second)).toBe(false);
	let calls = 0;
	page.screenshot = async () => (++calls % 2 === 1 ? first : second);
	try {
		expect((await captureStablePage(page)).equals(second)).toBe(true);
		expect(calls).toBe(2);
	} finally {
		page.screenshot = screenshot;
	}
});

test('section pixel alignment preserves geometry and visible differences', async ({ page }) => {
	const { alignSectionCaptureToPixelGrid } =
		await import('../../scripts/screenshot/element-capture');
	await page.setContent(
		'<div id="section" style="position:absolute;left:20.25px;top:10.75px;width:100px;height:60px;background:red"></div>',
	);
	const target = page.locator('#section');
	const original = await target.boundingBox();
	const alignment = await alignSectionCaptureToPixelGrid(target);
	expect(alignment.bounds).toEqual(original);
	expect(await target.boundingBox()).toEqual({ x: 20, y: 11, width: 100, height: 60 });
	const red = await target.screenshot();
	await target.evaluate((element) => {
		(element as HTMLElement).style.background = 'blue';
	});
	const blue = await target.screenshot();
	expect(red.equals(blue)).toBe(false);
	await alignment.restore();
	expect(await target.boundingBox()).toEqual(original);
	await target.evaluate((element) => {
		(element as HTMLElement).style.translate = '3px 4px';
	});
	await expect(alignSectionCaptureToPixelGrid(target)).rejects.toThrow('authored CSS translate');
	await expect(target).toHaveCSS('translate', '3px 4px');
});

test('location profile preserves the production map marker palette', async ({ page }) => {
	const { compile } = await import('sass-embedded');
	const styles = [
		'src/styles/invitation/_venue-map.scss',
		'src/styles/invitation-profiles/alba-rosa-quinonez.scss',
	]
		.map((file) => compile(file, { loadPaths: ['node_modules'] }).css)
		.join('\n');
	await page.setContent(`<style>${styles}</style>
		<div class="event--alba-rosa-quinonez theme-preset--luxury-hacienda">
			<div class="event-location"><div class="google-map-container">
				<div class="rustic-map-pin"></div><div class="rustic-map-pulse"></div>
			</div></div>
		</div>`);
	await expect(page.locator('.rustic-map-pin')).toHaveCSS('color', 'rgb(118, 124, 116)');
	await expect(page.locator('.rustic-map-pulse')).toHaveCSS(
		'background-color',
		'rgba(118, 124, 116, 0.4)',
	);
	await expect(page.locator('.rustic-map-pulse')).toHaveCSS(
		'box-shadow',
		'rgb(118, 124, 116) 0px 0px 12px 0px',
	);
});

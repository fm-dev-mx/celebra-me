import { auditCriticalLayout } from './harness/critical-layout-audit';
import {
	initializeVisualCapture,
	prepareCompletePage,
	captureCompletePage,
} from './harness/complete-page-capture';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { listInvitationDefinitions } from '../../scripts/provision/invitations/registry';
import {
	hashAssetDirectory,
	hashAssetFiles,
	hashVisualValue,
} from './harness/visual-parity-metadata';
import { buildSemanticAssetMap } from '../../scripts/provision/normalized-invitation-release';
import {
	assertVisualComparisonReady,
	isVisualParityDeferred,
	resolveVisualParityMode,
	VISUAL_PARITY_DEFERRED_REASON,
} from './harness/visual-baseline-policy';
import { markVisualSuiteStarted, resolveVisualOutputRoot } from './harness/visual-capture-record';
import { resolveEventAssetDirectory } from '../../scripts/shared/demo-invitation-files.ts';
import {
	recordVisualCapture,
	settleVisualCaptureWithRecapture,
} from './harness/visual-capture-settlement';
import {
	buildVisualPageCases,
	visualPageRoute,
	selectVisualPageCases,
	VISUAL_VIEWPORTS,
	visualPageCaseFile,
	type VisualPageCase,
} from '../../scripts/screenshot/visual-coverage-contract';

const VIEWPORTS = VISUAL_VIEWPORTS;
const VISUAL_PARITY_MODE = resolveVisualParityMode();
const ACCEPTED_BASELINES_MANIFEST = path.resolve(
	process.cwd(),
	'tests/e2e/visual-baselines/manifest.json',
);
assertVisualComparisonReady(VISUAL_PARITY_MODE, ACCEPTED_BASELINES_MANIFEST);

const PAGE_CASES: VisualPageCase[] = selectVisualPageCases(buildVisualPageCases());

function isAllowedVisualAssetUrl(rawUrl: string, baseOrigin: string): boolean {
	let url: URL;
	try {
		url = new URL(rawUrl);
	} catch {
		return false;
	}
	if (url.origin === baseOrigin) return true;

	const configuredOrigins = [process.env.PUBLIC_SUPABASE_URL, process.env.SUPABASE_URL]
		.filter((value): value is string => Boolean(value))
		.map((value) => {
			try {
				return new URL(value).origin;
			} catch {
				return null;
			}
		})
		.filter((origin): origin is string => origin !== null);
	if (
		configuredOrigins.includes(url.origin) &&
		url.pathname.startsWith('/storage/v1/object/public/invitation-assets/')
	) {
		return true;
	}
	if (
		url.hostname === '127.0.0.1' &&
		url.port === '54321' &&
		url.pathname.startsWith('/storage/v1/object/public/invitation-assets/')
	) {
		return true;
	}

	return false;
}

test.describe('Canonical invitation complete-page visual parity', () => {
	// Captures are independent; each writes its own record and the run teardown aggregates them,
	// so they spread across workers instead of holding one worker for the whole suite.
	test.describe.configure({ mode: 'parallel', retries: 0 });
	test.skip(isVisualParityDeferred(), VISUAL_PARITY_DEFERRED_REASON);
	test.beforeAll(() => markVisualSuiteStarted(resolveVisualOutputRoot(), 'pages'));
	// The dev server compiles each route's styles and scripts on its first request, and several
	// workers hit a cold server at once. Whichever capture ran first on a worker (the hacienda
	// demo on 2026-12-08) paid that cost inside its 60 s budget: 48.6 s on a passing run, past
	// the limit on three of five. Warm every route here, where the cost is not timed per capture.
	// A failed visit is ignored on purpose: the capture itself reports a broken route.
	test.beforeAll(async ({ browser }, testInfo) => {
		test.setTimeout(240_000);
		const baseURL = String(testInfo.project.use.baseURL);
		const context = await browser.newContext({ baseURL });
		const warmPage = await context.newPage();
		const query = new URLSearchParams({ skipEnvelope: 'true', screenshot: 'true' });
		for (const entry of PAGE_CASES) {
			await warmPage
				.goto(`${visualPageRoute(entry)}?${query.toString()}`, {
					waitUntil: 'load',
					timeout: 90_000,
				})
				.catch(() => undefined);
		}
		await context.close();
	});
	for (const entry of PAGE_CASES) {
		for (const viewport of VIEWPORTS) {
			test(`capture ${entry.kind}: ${entry.eventType}/${entry.slug} @ ${viewport.name}`, async ({
				page,
			}, testInfo) => {
				// Complete-page decoding and stabilization need headroom on shared CI runners.
				test.setTimeout(60_000);
				await initializeVisualCapture(page);
				const externalRequests: string[] = [];
				const failedResponses: string[] = [];
				const consoleErrors: string[] = [];
				const pageErrors: string[] = [];
				const baseOrigin = new URL(String(testInfo.project.use.baseURL)).origin;
				await page.route('**/*', async (route) => {
					const requestUrl = route.request().url();
					if (
						/^https?:/i.test(requestUrl) &&
						!isAllowedVisualAssetUrl(requestUrl, baseOrigin)
					) {
						externalRequests.push(requestUrl);
						await route.abort();
						return;
					}
					await route.continue();
				});

				page.on('response', (response) => {
					if (response.url().startsWith(baseOrigin) && response.status() >= 400)
						failedResponses.push(String(response.status()) + ' ' + response.url());
				});
				page.on('console', (message) => {
					if (message.type() === 'error') consoleErrors.push(message.text());
				});
				page.on('pageerror', (error) => pageErrors.push(error.message));

				await page.setViewportSize({ width: viewport.width, height: viewport.height });
				const query = new URLSearchParams({
					skipEnvelope: 'true',
					screenshot: 'true',
					animations: 'off',
				});
				const response = await page.goto(`${visualPageRoute(entry)}?${query.toString()}`, {
					waitUntil: 'load',
				});
				expect(response?.status()).toBe(200);
				// Only configured application assets and map tiles may leave the page origin.
				expect(
					externalRequests,
					'Unexpected external dependencies must fail the visual gate.',
				).toEqual([]);
				await page.evaluate(() => document.fonts.ready);
				expect(await page.locator('body').evaluate(auditCriticalLayout)).toEqual([]);
				// The accepted mobile reference shows the first look partially cropped.
				await prepareCompletePage(page, {
					galleryScrollLeft:
						entry.slug === 'valentina-hernandez' && viewport.name === 'mobile'
							? 146
							: undefined,
				});

				const audit = await page.evaluate(() => {
					const issues: string[] = [];
					for (const section of Array.from(
						document.querySelectorAll<HTMLElement>(
							'[data-section-id], .invitation-section-wrapper[data-section-kind]',
						),
					)) {
						const rect = section.getBoundingClientRect();
						if (rect.left < -2 || rect.right > window.innerWidth + 2)
							issues.push(section.dataset.sectionId ?? 'unknown');
					}
					const brokenImages = Array.from(document.images)
						.filter((image) => image.currentSrc && image.naturalWidth === 0)
						.map((image) => image.currentSrc);
					return {
						scrollWidth: document.documentElement.scrollWidth,
						viewportWidth: window.innerWidth,
						sections: document.querySelectorAll(
							'[data-section-id], .invitation-section-wrapper[data-section-kind]',
						).length,
						root: Boolean(
							document.querySelector('#test-invitation-root, .event-theme-wrapper'),
						),
						issues,
						brokenImages,
					};
				});
				expect(audit.root).toBe(true);
				expect(audit.sections).toBeGreaterThan(0);
				expect(audit.scrollWidth).toBeLessThanOrEqual(audit.viewportWidth);
				expect(audit.issues).toEqual([]);
				expect(audit.brokenImages).toEqual([]);
				expect(failedResponses).toEqual([]);
				expect(consoleErrors).toEqual([]);
				expect(pageErrors).toEqual([]);

				const definition =
					entry.kind === 'invitation'
						? listInvitationDefinitions().find(
								(candidate) => candidate.slug === entry.slug,
							)
						: undefined;
				if (definition) {
					const publishedContent = definition.buildPublishedContent(
						buildSemanticAssetMap(definition),
					) as {
						sectionOrder?: unknown;
						location?: { indications?: unknown[] };
					};
					const expectedSectionOrder = Array.isArray(publishedContent.sectionOrder)
						? publishedContent.sectionOrder.map((section) =>
								// Mirrors the section kinds the render plan emits.
								String(
									section === 'personalizedAccess'
										? 'personalized-access'
										: section === 'dressCode'
											? 'dress-code'
											: section,
								),
							)
						: [];
					// Indications render only through the standalone dress-code section, which the
					// render plan inserts right after location when the order does not name it.
					const locationIndex = expectedSectionOrder.indexOf('location');
					if (
						locationIndex !== -1 &&
						!expectedSectionOrder.includes('dress-code') &&
						publishedContent.location?.indications?.length
					) {
						expectedSectionOrder.splice(locationIndex + 1, 0, 'dress-code');
					}
					const actualSectionOrder = await page
						.locator('.invitation-section-wrapper[data-section-kind]')
						.evaluateAll((sections) =>
							sections
								.map((section) => section.getAttribute('data-section-kind'))
								.filter(
									(section): section is string =>
										section !== null && section !== 'interlude',
								),
						);
					expect(actualSectionOrder).toEqual(expectedSectionOrder);
					expect(
						await page
							.locator('.event-theme-wrapper')
							.getAttribute('data-content-source'),
					).toBe('published');
					expect(
						await page
							.locator('.event-theme-wrapper')
							.getAttribute('data-content-version'),
					).toMatch(/^[1-9]\d*$/u);
				}

				// Part of the cadence the approved baselines were captured with.
				await page.waitForTimeout(100);
				const snapshotName = visualPageCaseFile(entry, viewport.name);
				const captureStarted = Date.now();
				const image = await captureCompletePage(page);
				const captureMs = Date.now() - captureStarted;
				const settlement = await settleVisualCaptureWithRecapture({
					testInfo,
					mode: VISUAL_PARITY_MODE,
					file: snapshotName,
					image,
					recapture: async () => {
						// Late on purpose: tells slow painting from a real change.
						await page.waitForTimeout(500);
						return captureCompletePage(page);
					},
				});
				const contentHash = definition
					? hashVisualValue(
							definition.buildPublishedContent(buildSemanticAssetMap(definition)),
						)
					: hashVisualValue(
							entry.sourcePath
								? JSON.parse(fs.readFileSync(entry.sourcePath, 'utf8'))
								: {
										source: 'event-demo',
										eventType: entry.eventType,
										slug: entry.slug,
									},
						);
				const assetHash = definition
					? hashAssetFiles(
							path.resolve(
								process.cwd(),
								definition.assetDir ?? `src/assets/invitations/${definition.slug}`,
							),
							definition.assets.map((asset) => asset.relativePath),
						)
					: entry.assetSlug
						? hashAssetDirectory(
								resolveEventAssetDirectory(entry.assetSlug) ??
									path.resolve(
										process.cwd(),
										'src/assets/images/events',
										entry.assetSlug,
									),
							)
						: (() => {
								throw new Error(
									`Demo ${entry.slug} is missing _assetSlug for visual asset hashing.`,
								);
							})();
				recordVisualCapture(
					'pages',
					{
						kind: entry.kind,
						slug: entry.slug,
						eventType: entry.eventType,
						preset: entry.preset,
						viewport: viewport.name,
						file: snapshotName,
						sha256: settlement.storedSha256,
						contentHash,
						assetHash,
						comparisonResult: settlement.comparisonResult,
					},
					settlement,
					captureMs,
				);
			});
		}
	}
});

test.describe('Portrait keepsake production spacing regression', () => {
	// mia-pintor is the remaining published celestial-blue consumer of the portrait-keepsake
	// thank-you variant (the original guard pointed at a retired invitation).
	for (const viewport of [
		{ width: 390, height: 844, top: 112, bottom: 112 },
		{ width: 414, height: 896, top: 112, bottom: 112 },
		{ width: 1440, height: 900, top: 144, bottom: 144 },
	]) {
		test(`mia-pintor keeps the published spacing at ${viewport.width}px`, async ({ page }) => {
			await page.setViewportSize(viewport);
			const response = await page.goto('/xv/mia-pintor?skipEnvelope=true&animations=off', {
				waitUntil: 'load',
			});
			expect(response?.status()).toBe(200);
			const section = page.locator('#thank-you-section');
			await section.scrollIntoViewIfNeeded();
			await expect(section).toHaveAttribute('data-variant', 'portrait-keepsake');
			await expect(page.locator('.event-theme-wrapper')).toHaveAttribute(
				'data-content-source',
				'published',
			);
			const padding = await section.evaluate((node) => {
				const style = getComputedStyle(node);
				return {
					top: parseFloat(style.paddingTop),
					bottom: parseFloat(style.paddingBottom),
				};
			});
			expect(padding.top).toBeCloseTo(viewport.top, 1);
			expect(padding.bottom).toBeCloseTo(viewport.bottom, 1);
		});
	}
});

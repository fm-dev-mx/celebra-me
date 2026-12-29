// =============================================================================
// CELEBRA-ME | Device check — one URL on phone, tablet and desktop screens
// =============================================================================
//
// Read-only: renders a single invitation, demo or page and writes a contact
// sheet with layout warnings. Accepted visual baselines are never touched.

import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { chromium, devices, webkit, type Browser, type Page } from '@playwright/test';
import { buildScreenshotUrl, navigateTo } from './navigation.js';
import { scrollForLazyLoad } from './page-preparation.js';
import { ensureInvitationOpenForCapture } from './reveal.js';
import {
	MIN_TARGET_PX,
	MIN_TEXT_PX,
	SIZE_WARNING_KINDS,
	probeLayout,
	probeSizes,
	type DeviceWarning,
	type DeviceWarningKind,
	type SafeAreaInsets,
} from './device-check-probes.js';
import { createPageSlug, ensureDir, redactScreenshotUrl, resolveUrl } from './utils.js';

type Engine = 'chromium' | 'webkit';

interface DeviceProfile {
	name: string;
	width: number;
	height: number;
	engine: Engine;
	preset: string;
	phone?: boolean;
}

/** Visible sizes, with the browser bars already subtracted. */
const DEVICE_PROFILES: DeviceProfile[] = [
	{
		name: 'Android chico',
		width: 360,
		height: 740,
		engine: 'chromium',
		preset: 'Pixel 7',
		phone: true,
	},
	{
		name: 'iPhone estándar',
		width: 390,
		height: 664,
		engine: 'webkit',
		preset: 'iPhone 14',
		phone: true,
	},
	{
		name: 'Ancho México',
		width: 414,
		height: 715,
		engine: 'webkit',
		preset: 'iPhone 11',
		phone: true,
	},
	{
		name: 'iPhone grande',
		width: 430,
		height: 739,
		engine: 'webkit',
		preset: 'iPhone 14 Pro Max',
		phone: true,
	},
	{ name: 'Tableta', width: 768, height: 1024, engine: 'webkit', preset: 'iPad Mini' },
	{ name: 'Computadora', width: 1366, height: 768, engine: 'chromium', preset: 'Desktop Chrome' },
	{
		name: 'Computadora grande',
		width: 1440,
		height: 900,
		engine: 'chromium',
		preset: 'Desktop Chrome',
	},
];

/** iPhone portrait insets: notch on top, home indicator at the bottom. */
const NOTCH: SafeAreaInsets = { top: 47, bottom: 34 };

const FONT_NOTE =
	'Las letras se juzgan solo en las capturas Chromium: WebKit en Windows dibuja las fuentes variables (Montserrat) demasiado delgadas. WebKit tampoco tiene cámara ni grabación; eso se revisa en un teléfono real.';

interface Shot {
	title: string;
	file: string;
}

interface DeviceResult {
	profile: DeviceProfile;
	shots: Shot[];
	warnings: DeviceWarning[];
	viewportFitCover: boolean;
	error?: string;
}

/** Analytics and ad beacons the site can load (Cloudflare Insights, GA4, Meta Pixel). */
const ANALYTICS_HOSTS = [
	'cloudflareinsights.com',
	'googletagmanager.com',
	'google-analytics.com',
	'facebook.net',
	'facebook.com',
];

function isAnalyticsHost(url: string): boolean {
	try {
		const { hostname } = new URL(url);
		return ANALYTICS_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));
	} catch {
		return false;
	}
}

async function openContext(
	browser: Browser,
	profile: DeviceProfile,
	preset: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
	const { defaultBrowserType: _engine, ...descriptor } = devices[preset];
	const context = await browser.newContext({
		...descriptor,
		viewport: { width: profile.width, height: profile.height },
		locale: 'es-MX',
		timezoneId: 'America/Mazatlan',
		serviceWorkers: 'block',
	});
	// Read-only: nothing is written to the server and visits stay out of analytics.
	await context.route('**/*', (route) => {
		const request = route.request();
		const isRead = ['GET', 'HEAD', 'OPTIONS'].includes(request.method());
		return isRead && !isAnalyticsHost(request.url()) ? route.continue() : route.abort();
	});
	const page = await context.newPage();
	return { page, close: () => context.close() };
}

async function visit(page: Page, url: string): Promise<void> {
	let status = 0;
	const onResponse = (response: import('@playwright/test').Response) => {
		if (response.request().isNavigationRequest() && response.frame() === page.mainFrame())
			status = response.status();
	};
	page.on('response', onResponse);
	try {
		await navigateTo(page, url, 'audit', 'disable');
	} finally {
		page.off('response', onResponse);
	}
	if (status >= 400) throw new Error(`La dirección respondió ${status}.`);
}

interface PageState {
	label: string;
	isInvitationOpen: boolean;
}

/** Walks the states a visitor sees: the closed cover (if any) and the content. */
async function forEachState(
	page: Page,
	url: string,
	visitState: (state: PageState) => Promise<void>,
): Promise<void> {
	await visit(page, buildScreenshotUrl(url, 'closed'));
	const hasReveal =
		(await page
			.locator(
				'[data-screenshot="reveal-section"], ds-envelope-reveal, ds-editorial-cover, ds-veil-reveal',
			)
			.count()) > 0;
	if (!hasReveal) {
		await visit(page, buildScreenshotUrl(url));
		await visitState({ label: 'Página', isInvitationOpen: false });
		return;
	}
	await visitState({ label: 'Portada cerrada', isInvitationOpen: false });
	const opened = await ensureInvitationOpenForCapture(
		page,
		{
			url,
			mode: 'audit',
			animationHandling: 'disable',
			criticalSelectors: [],
			hideSelectors: [],
			waitSelectors: [],
		},
		{ hasReveal: true },
	);
	if (!opened) throw new Error('La invitación no terminó de abrirse.');
	await visitState({ label: 'Invitación abierta', isInvitationOpen: true });
}

function withState(label: string, warnings: DeviceWarning[]): DeviceWarning[] {
	return warnings.map((warning) => ({ ...warning, message: `${label}: ${warning.message}` }));
}

async function captureDevice(
	browser: Browser,
	profile: DeviceProfile,
	url: string,
	outputDir: string,
): Promise<DeviceResult> {
	const result: DeviceResult = { profile, shots: [], warnings: [], viewportFitCover: false };
	const { page, close } = await openContext(browser, profile, profile.preset);
	const prefix = `${profile.width}x${profile.height}-${profile.engine}`;
	const shoot = async (title: string, suffix: string, fullPage = false) => {
		const file = `${prefix}-${suffix}.png`;
		await page.screenshot({
			path: path.join(outputDir, file),
			fullPage,
			// Full pages stay at 1x so very long invitations fit in one image.
			scale: fullPage ? 'css' : 'device',
		});
		result.shots.push({ title, file });
	};
	try {
		await forEachState(page, url, async ({ label, isInvitationOpen }) => {
			await shoot(label, `${result.shots.length + 1}-pantalla`);
			result.warnings.push(...withState(label, await probeLayout(page)));
			if (label !== 'Portada cerrada') {
				result.viewportFitCover = await page.evaluate(() =>
					Boolean(
						document
							.querySelector('meta[name="viewport"]')
							?.getAttribute('content')
							?.includes('viewport-fit=cover'),
					),
				);
				// The reveal swaps layout; scroll again so late sections load before the long shot.
				await scrollForLazyLoad(page, { force: true });
				// Measured once, after late sections have revealed; the closed cover only hides
				// the page. Mouse screens have no finger-sized taps to check.
				result.warnings.push(...(await probeSizes(page, profile.width < 1024)));
				await shoot(
					isInvitationOpen ? 'Invitación completa' : 'Página completa',
					'completa',
					true,
				);
			}
		});
	} catch (error) {
		result.error = error instanceof Error ? error.message : String(error);
	} finally {
		await close();
	}
	return result;
}

/** Chromium pass with a forced safe area; WebKit on Windows cannot emulate it. */
async function probeNotch(
	browser: Browser,
	profile: DeviceProfile,
	url: string,
): Promise<DeviceWarning[]> {
	const { page, close } = await openContext(browser, profile, 'Pixel 7');
	try {
		const cdp = await page.context().newCDPSession(page);
		await cdp.send('Emulation.setSafeAreaInsetsOverride', {
			insets: { top: NOTCH.top, bottom: NOTCH.bottom, left: 0, right: 0 },
		});
		const warnings: DeviceWarning[] = [];
		await forEachState(page, url, async ({ label }) => {
			const probed = await probeLayout(page, NOTCH);
			warnings.push(
				...withState(
					label,
					probed.filter((warning) => warning.kind === 'notch'),
				),
			);
		});
		return warnings;
	} finally {
		await close();
	}
}

function escapeHtml(value: string): string {
	return value.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
}

type WarningGroup = 'layout' | 'notch' | 'size';

function groupOf(kind: DeviceWarningKind): WarningGroup {
	if (kind === 'notch') return 'notch';
	return SIZE_WARNING_KINDS.includes(kind) ? 'size' : 'layout';
}

function countGroup(warnings: DeviceWarning[], group: WarningGroup): number {
	return new Set(
		warnings.filter((warning) => groupOf(warning.kind) === group).map((w) => w.message),
	).size;
}

function renderSheet(url: string, results: DeviceResult[]): string {
	const cover = results.some((result) => result.viewportFitCover);
	const notchNote = cover
		? 'La página usa toda la pantalla (viewport-fit=cover): los avisos de muesca aplican al navegador normal.'
		: 'La página no usa viewport-fit=cover: el navegador normal deja libre la muesca en vertical. Los avisos de muesca son informativos (apps a pantalla completa).';
	const columns = results
		.map((result) => {
			const { profile } = result;
			const messages = (group: WarningGroup) => [
				...new Set(
					result.warnings
						.filter((warning) => groupOf(warning.kind) === group)
						.map((warning) => warning.message),
				),
			];
			const warnings = [
				...(result.error ? [`No se pudo capturar: ${result.error}`] : []),
				...messages('layout'),
			];
			const notch = messages('notch');
			const size = messages('size');
			return `<section style="width:${profile.width > 600 ? 480 : 300}px">
<h2>${profile.width}×${profile.height} · ${profile.engine === 'webkit' ? 'WebKit' : 'Chromium'}</h2>
<p>${escapeHtml(profile.name)}</p>
${
	warnings.length
		? `<ul>${warnings.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
		: '<p class="ok">Sin avisos de diseño</p>'
}
${
	notch.length
		? `<p class="notch">Muesca (Chromium forzado${cover ? '' : ', informativo'}):</p><ul class="notch">${notch.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
		: ''
}
${
	size.length
		? `<p class="size">Tamaño (letra menor a ${MIN_TEXT_PX}px; en pantallas táctiles, control menor a ${MIN_TARGET_PX}×${MIN_TARGET_PX}px):</p><ul class="size">${size.map((warning) => `<li>${escapeHtml(warning)}</li>`).join('')}</ul>`
		: ''
}
${result.shots.map((shot) => `<figure><figcaption>${escapeHtml(shot.title)}</figcaption><a href="${shot.file}"><img src="${shot.file}"></a></figure>`).join('')}
</section>`;
		})
		.join('');
	return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Revisión de dispositivos</title>
<style>body{margin:0;padding:24px;font:14px/1.4 system-ui,sans-serif;background:#eee;color:#111;width:max-content}
header{max-width:1100px}main{display:flex;gap:16px;align-items:flex-start}section{background:#fff;padding:12px;overflow-wrap:anywhere}
h2{font-size:16px;margin:0}ul{padding-left:18px;color:#8a2500}.notch{color:#555}.size{color:#6b5200}.ok{color:#146c2e}figure{margin:12px 0 0}img{width:100%;border:1px solid #bbb}</style>
<header><h1>Revisión de dispositivos</h1><p>${escapeHtml(url)}</p><p><strong>${FONT_NOTE}</strong></p><p>${notchNote} Muesca forzada: ${NOTCH.top}px arriba y ${NOTCH.bottom}px abajo, en Chromium.</p></header>
<main>${columns}</main></html>`;
}

async function main(): Promise<void> {
	const args = process.argv.slice(2).filter((arg) => arg !== '--');
	const input = args.find((arg) => !arg.startsWith('--'))?.trim();
	if (!input) {
		console.error('Usage: pnpm screenshot:device-check <url|/route> [--out=<dir>]');
		process.exit(1);
	}
	const url = resolveUrl(input);
	const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
	const outputDir = path.resolve(
		args.find((arg) => arg.startsWith('--out='))?.slice('--out='.length) ??
			path.join('screenshots', 'device-check', `${createPageSlug(url)}-${stamp}`),
	);
	await ensureDir(outputDir);

	const chromiumBrowser = await chromium.launch();
	let webkitBrowser: Browser | undefined;
	const results: DeviceResult[] = [];
	try {
		webkitBrowser = await webkit.launch();
		const browsers: Record<Engine, Browser> = {
			chromium: chromiumBrowser,
			webkit: webkitBrowser,
		};
		for (const profile of DEVICE_PROFILES) {
			console.log(`→ ${profile.width}x${profile.height} ${profile.engine}`);
			const result = await captureDevice(browsers[profile.engine], profile, url, outputDir);
			if (profile.phone && !result.error) {
				try {
					result.warnings.push(...(await probeNotch(browsers.chromium, profile, url)));
				} catch (error) {
					result.error = `Muesca: ${error instanceof Error ? error.message : String(error)}`;
				}
			}
			results.push(result);
		}

		const htmlPath = path.join(outputDir, 'hoja.html');
		await writeFile(htmlPath, renderSheet(redactScreenshotUrl(url), results), 'utf8');
		const sheet = await browsers.chromium.newPage();
		await sheet.goto(pathToFileURL(htmlPath).href, { waitUntil: 'load' });
		await sheet.screenshot({ path: path.join(outputDir, 'hoja.png'), fullPage: true });
	} finally {
		await Promise.all([chromiumBrowser.close(), webkitBrowser?.close()]);
	}

	for (const { profile, warnings, error } of results) {
		console.log(
			`${profile.width}x${profile.height}: ${error ? `ERROR ${error}` : `${countGroup(warnings, 'layout')} warnings, ${countGroup(warnings, 'notch')} notch notes, ${countGroup(warnings, 'size')} size notes`}`,
		);
	}
	console.log(`Sheet: ${path.relative(process.cwd(), path.join(outputDir, 'hoja.png'))}`);
	if (results.some((result) => result.error)) process.exitCode = 1;
}

main().catch((error: unknown) => {
	console.error(error);
	process.exit(1);
});

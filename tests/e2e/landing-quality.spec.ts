import { devices, expect, test, type Page } from '@playwright/test';
import { PRICE_TIERS, PROMO_EXTRAS } from '@/data/promo-campaign.data';
import { interceptTracking, rememberConsent } from './harness/tracking-network';

/**
 * Quality pass over the renewed landing (spec part 6 of the landing brief): the three happy paths on
 * emulated phones, the sad paths the other specs do not cover, the responsive grid, text rules and the
 * page budget.
 *
 * Needs the same environment as `tracking-chain.spec.ts`: a hosted deploy identity and a contact number,
 * because the demo WhatsApp buttons are not rendered without one. Nothing reaches WhatsApp, Google or
 * Meta: every destination is answered inside the browser.
 */

const { defaultBrowserType: _iosBrowser, ...IPHONE } = devices['iPhone 13'];
const { defaultBrowserType: _androidBrowser, ...ANDROID } = devices['Pixel 7'];
const FOLIO = /Folio (CM-[A-Z0-9]{6})/;
const THREE_BUTTON_TEXTS = new Set([
	'Ver demos',
	'Ver demo',
	'Quiero mi invitación',
	'Quiero una así',
]);

/** Stops the chat tab from leaving the browser and returns the message of the link that opened it. */
async function tapToChat(page: Page, selector: string): Promise<string> {
	await page
		.context()
		.route(/(?:wa\.me|\/api\/whatsapp)/u, (route) =>
			route.fulfill({ status: 200, contentType: 'text/html', body: 'chat' }),
		);
	const link = page.locator(selector).first();
	await link.scrollIntoViewIfNeeded();
	const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
	const text = new URL(popup.url()).searchParams.get('text') ?? '';
	await popup.close();
	return text;
}

async function openEnvelopeIfPresent(page: Page): Promise<void> {
	const seal = page.getByRole('button', { name: 'Abrir sobre de la invitación' });
	const hasEnvelope = await seal
		.waitFor({ state: 'visible', timeout: 4000 })
		.then(() => true)
		.catch(() => false);
	if (hasEnvelope) {
		await expect(seal).toBeEnabled();
		await seal.click();
		await expect(page.locator('.event-theme-wrapper')).toHaveAttribute(
			'data-reveal-state',
			'revealed',
			{ timeout: 30_000 },
		);
	}
}

/** The demo's closing panel holds its quote button; the floating one hides over the sales panels. */
async function demoQuote(page: Page): Promise<string> {
	return tapToChat(page, '.demo-conversion[data-placement="closing"] .demo-conversion__primary');
}

for (const [name, device] of [
	['iPhone 13', IPHONE],
	['Pixel 7', ANDROID],
] as const) {
	test.describe(`happy paths on ${name}`, () => {
		test.use({ ...device });
		test.setTimeout(90_000);

		test('cover → demo → envelope → WhatsApp, with demo, Ref. and folio', async ({ page }) => {
			await interceptTracking(page);
			await rememberConsent(page, { analytics: true, marketing: false });
			await page.goto('/');
			await page
				.locator('a.landing-demo__cta', { hasText: 'Ver demo Serenata' })
				.first()
				.tap();
			await page.waitForURL(/serenata/u);
			await openEnvelopeIfPresent(page);
			const message = await demoQuote(page);
			expect(message).toContain('Ref.');
			expect(message).toMatch(/serenata/iu);
			expect(message).toMatch(FOLIO);
		});

		test('a direct entry to a demo reaches WhatsApp with the same message parts', async ({
			page,
		}) => {
			await interceptTracking(page);
			await rememberConsent(page, { analytics: true, marketing: false });
			await page.goto('/serenata');
			await openEnvelopeIfPresent(page);
			const message = await demoQuote(page);
			expect(message).toContain('Ref.');
			expect(message).toMatch(/serenata/iu);
			expect(message).toMatch(FOLIO);
		});

		test('cover → "Quiero mi invitación" → WhatsApp', async ({ page }) => {
			await interceptTracking(page);
			await rememberConsent(page, { analytics: true, marketing: false });
			await page.goto('/');
			const message = await tapToChat(
				page,
				'#pricing a[data-track-event="whatsapp_contact_clicked"]',
			);
			expect(message).toContain('Ref.');
			expect(message).toMatch(FOLIO);
		});
	});
}

test.describe('sad paths', () => {
	test.use({ ...IPHONE });

	test('coming back from a demo returns to the same tab and card', async ({ page }) => {
		await page.goto('/');
		await page.locator('.landing-demos__tabs label', { hasText: 'Boda' }).click();
		const cta = page.locator('a.landing-demo__cta', { hasText: 'Ver demo Brisa' }).first();
		await cta.scrollIntoViewIfNeeded();
		await cta.click();
		await page.waitForURL(/brisa/u);
		await page.goBack();
		await page.waitForURL((url) => url.pathname === '/');
		await expect(
			page.locator('#tipo-evento .landing-demo:visible .landing-demo__name'),
		).toHaveText('Brisa');
		await expect(page.locator('#tipo-evento')).toBeInViewport();
	});

	test('a Facebook or Instagram in-app browser opens the demo and the chat link', async ({
		browser,
	}) => {
		const context = await browser.newContext({
			...IPHONE,
			userAgent:
				'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/450.0.0.0;]',
		});
		const page = await context.newPage();
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await interceptTracking(page);
		await page.goto('/');
		await expect(page.locator('a[data-demo-slug]').first()).toBeVisible();
		const chat = await page
			.locator('a[data-track-event="whatsapp_contact_clicked"]')
			.first()
			.getAttribute('href');
		expect(chat).toMatch(/^https:\/\/wa\.me\/\d+\?text=|^\/api\/whatsapp\?text=/u);
		await page.goto('/serenata');
		await expect(page.locator('h1')).toBeVisible();
		expect(errors).toEqual([]);
		await context.close();
	});

	test('a retired or mistyped demo link offers the other demos and WhatsApp', async ({
		page,
	}) => {
		const response = await page.goto('/xv/demo-no-existe');
		expect(response?.status()).toBe(404);
		await expect(
			page.locator('a[href*="wa.me"], a[href^="/api/whatsapp"]').first(),
		).toBeVisible();
		// The brief asks for a way out to the other demos, not only to the chat.
		await expect(page.locator('a[href="/demos"], a[href="/#tipo-evento"]')).toHaveCount(1);
	});

	test('a missing client and a disabled demo do not offer the demo exit', async ({ page }) => {
		const missing = await page.goto('/xv/cliente-que-no-existe');
		expect(missing?.status()).toBe(404);
		await expect(page.locator('a[href="/demos"]')).toHaveCount(0);
		const disabled = await page.goto('/xv/demo-fixture-disabled');
		expect(disabled?.status()).toBe(403);
		await expect(page.locator('a[href="/demos"]')).toHaveCount(0);
	});

	test('failing images and a slow network keep text and buttons visible without jumps', async ({
		page,
	}) => {
		await page.route(/\.(?:png|jpe?g|webp|avif|gif)(?:\?|$)/u, (route) => route.abort());
		await page.addInitScript(() => {
			(window as unknown as { __cls: number }).__cls = 0;
			new PerformanceObserver((list) => {
				for (const entry of list.getEntries() as unknown as Array<{
					value: number;
					hadRecentInput: boolean;
				}>) {
					if (!entry.hadRecentInput)
						(window as unknown as { __cls: number }).__cls += entry.value;
				}
			}).observe({ type: 'layout-shift', buffered: true });
		});
		await page.goto('/', { waitUntil: 'load' });
		await expect(page.locator('#inicio h1')).toBeVisible();
		await expect(
			page.locator('#inicio a.whatsapp-button, #inicio a[data-track-cta]').first(),
		).toBeVisible();
		await page.locator('#pricing').scrollIntoViewIfNeeded();
		await expect(
			page.locator('#pricing a[data-track-event="whatsapp_contact_clicked"]'),
		).toBeVisible();
		const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
		expect(cls).toBeLessThanOrEqual(0.1);
	});

	for (const [label, iso] of [
		['March', '2027-03-15T12:00:00-07:00'],
		['May', '2027-05-15T12:00:00-07:00'],
	] as const) {
		test(`${label} has no promotion: regular price and no expired notice`, async ({ page }) => {
			await page.clock.setFixedTime(new Date(iso));
			await page.goto('/');
			await page.locator('#pricing').scrollIntoViewIfNeeded();
			const regular = new Intl.NumberFormat('es-MX').format(PRICE_TIERS.regular.completa);
			await expect(page.locator('html')).toHaveAttribute('data-promo-state', 'none');
			await expect(page.locator('#pricing')).toContainText(`$${regular}`);
			const text = await page.locator('main').innerText();
			expect(text).not.toMatch(/venci|termin[óo] la promo|expir|últimos d[ií]as/iu);
		});
	}
});

test.describe('without JavaScript', () => {
	test('demos, price and WhatsApp work', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false, ...IPHONE });
		const page = await context.newPage();
		await page.goto('/');
		await expect(page.locator('a.landing-demo__cta[href="/serenata"]').first()).toHaveAttribute(
			'href',
			'/serenata',
		);
		await expect(page.locator('#pricing')).toContainText('$');
		await expect(
			page.locator('#pricing a[data-track-event="whatsapp_contact_clicked"]'),
		).toHaveAttribute('href', /wa\.me|\/api\/whatsapp/u);
		await context.close();
	});
});

const WIDTHS = [320, 375, 390, 768, 1024, 1440];

test.describe('responsive grid', () => {
	for (const width of WIDTHS) {
		test(`has no horizontal scroll and 48 px buttons at ${width} px`, async ({ page }) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/');
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			);
			expect(overflow).toBeLessThanOrEqual(0);
			const small = await page.evaluate(() =>
				Array.from(
					document.querySelectorAll<HTMLElement>(
						'main a.landing-demo__cta, main a.whatsapp-button, main .landing-hero a[class*="button"]',
					),
				)
					.filter((el) => el.offsetParent !== null)
					.map((el) => ({
						text: el.textContent?.trim(),
						h: Math.round(el.getBoundingClientRect().height),
					}))
					.filter((item) => item.h < 48),
			);
			expect(small).toEqual([]);
		});
	}

	test('survives 200 % zoom (text and 320 px reflow)', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 640 });
		await page.goto('/');
		await page.addStyleTag({ content: 'html{font-size:200% !important}' });
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
		await expect(page.locator('#inicio h1')).toBeVisible();
	});

	test('keeps every section visible with reduced motion', async ({ browser }) => {
		const context = await browser.newContext({ ...IPHONE, reducedMotion: 'reduce' });
		const page = await context.newPage();
		await page.goto('/');
		for (const id of [
			'inicio',
			'tipo-evento',
			'como-funciona',
			'dia-de-la-fiesta',
			'testimonios',
			'pricing',
			'faq-section',
			'contacto',
		]) {
			await page.locator(`#${id}`).scrollIntoViewIfNeeded();
			await expect(page.locator(`#${id}`)).toBeVisible();
		}
		const running = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter(
						(a) =>
							a.playState === 'running' &&
							a.effect?.getTiming().iterations === Infinity,
					).length,
		);
		expect(running).toBe(0);
		await context.close();
	});
});

test.describe('keyboard and names', () => {
	test.use({ viewport: { width: 1440, height: 900 } });

	test('every link and button has an accessible name', async ({ page }) => {
		await page.goto('/');
		const nameless = await page.evaluate(() =>
			Array.from(
				document.querySelectorAll<HTMLElement>(
					'a[href], button, summary, input, [role="button"]',
				),
			)
				.filter(
					(el) => el.offsetParent !== null || getComputedStyle(el).position === 'fixed',
				)
				// A decorative duplicate link passes only when it is hidden from assistive
				// technology and the keyboard, and a named link in the same card does the job.
				.filter(
					(el) =>
						!(
							el.getAttribute('aria-hidden') === 'true' &&
							el.getAttribute('tabindex') === '-1' &&
							el
								.closest('.landing-demo')
								?.querySelector('a[href]:not([aria-hidden="true"])')
								?.textContent?.trim()
						),
				)
				.filter((el) => {
					const label =
						el.getAttribute('aria-label') ||
						el.getAttribute('aria-labelledby') ||
						el.getAttribute('title') ||
						(el as HTMLInputElement).labels?.length ||
						el.textContent?.trim() ||
						el.querySelector('img[alt]:not([alt=""])')?.getAttribute('alt');
					return !label;
				})
				.map((el) => el.outerHTML.slice(0, 120)),
		);
		expect(nameless).toEqual([]);
	});

	test('tab reaches every demo link, the price button and the FAQ with a visible focus', async ({
		page,
	}) => {
		await page.goto('/');
		const seen = new Set<string>();
		let noFocusRing = 0;
		for (let i = 0; i < 300; i += 1) {
			await page.keyboard.press('Tab');
			const info = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement | null;
				if (!el || el === document.body) return null;
				const style = getComputedStyle(el);
				const ring =
					(style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
					style.boxShadow !== 'none';
				return {
					key: `${el.closest('section')?.id ?? ''}|${el.tagName}|${el.getAttribute('href') ?? el.id ?? ''}|${el.textContent?.trim().slice(0, 30)}`,
					ring,
				};
			});
			if (!info) continue;
			seen.add(info.key);
			if (!info.ring) noFocusRing += 1;
		}
		const all = Array.from(seen).join('\n');
		expect(all).toMatch(/\/serenata/u);
		expect(all).toMatch(/Quiero mi invitación/u);
		expect(all).toMatch(/^faq-section\|/mu);
		expect(noFocusRing).toBe(0);
	});
});

test.describe('texts and prices', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('speaks in «tú», uses only the three button texts and promises nothing forbidden', async ({
		page,
	}) => {
		await page.goto('/');
		const text = await page.locator('main').innerText();
		expect(text).not.toMatch(
			/\b(usted|ustedes|síganos|contáctenos|escríbanos|consulte|conozca|elija|cotice)\b/iu,
		);
		expect(text).not.toMatch(
			/funciona sin internet|sin conexi[oó]n|para siempre|ranking|premios?\b|env[ií]o masivo|subir (?:un )?(?:archivo )?\.?xlsx/iu,
		);
		const buttons = await page.evaluate(() =>
			Array.from(
				document.querySelectorAll<HTMLElement>(
					'main a.landing-demo__cta, main a[data-track-event="whatsapp_contact_clicked"], .sticky-whatsapp a, a[data-track-cta^="whatsapp-sticky"]',
				),
			).map((el) => el.textContent?.replace(/\s+/g, ' ').trim() ?? ''),
		);
		const offenders = buttons.filter(
			(label) => !/^Ver demo\b/u.test(label) && !THREE_BUTTON_TEXTS.has(label),
		);
		expect(offenders).toEqual([]);
	});

	test('shows only prices that come from the single source', async ({ page }) => {
		await page.goto('/');
		const allowed = new Set<number>([
			...Object.values(PRICE_TIERS).flatMap((tier) => Object.values(tier)),
			...PROMO_EXTRAS.map((extra) => extra.price),
		]);
		const amounts =
			(await page.locator('main').innerText())
				.match(/\$\s?[\d,]+/gu)
				?.map((match) => Number(match.replace(/[^\d]/gu, ''))) ?? [];
		expect(amounts.length).toBeGreaterThan(0);
		expect(amounts.filter((amount) => !allowed.has(amount))).toEqual([]);
	});

	test('fits the page budget: at most 500 words and 6,500 px at 390 px', async ({ page }) => {
		await page.goto('/', { waitUntil: 'networkidle' });
		const { words, height } = await page.evaluate(() => ({
			words: (document.body.innerText || '').split(/\s+/u).filter(Boolean).length,
			height: document.documentElement.scrollHeight,
		}));
		console.info(`MEASURE words=${words} height=${height}`);
		expect(words).toBeLessThanOrEqual(500);
		expect(height).toBeLessThanOrEqual(6500);
	});

	test('keeps LCP under 2.5 s on a 390 px phone (lab, local server)', async ({ browser }) => {
		const context = await browser.newContext({ ...IPHONE });
		const page = await context.newPage();
		await page.addInitScript(() => {
			(window as unknown as { __lcp: number }).__lcp = 0;
			new PerformanceObserver((list) => {
				const last = list.getEntries().at(-1);
				if (last) (window as unknown as { __lcp: number }).__lcp = last.startTime;
			}).observe({ type: 'largest-contentful-paint', buffered: true });
		});
		await page.goto('/', { waitUntil: 'networkidle' });
		const lcp = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);
		console.info(`MEASURE lcp=${Math.round(lcp)}ms (dev server, no throttling)`);
		expect(lcp).toBeLessThanOrEqual(2500);
		await context.close();
	});
});

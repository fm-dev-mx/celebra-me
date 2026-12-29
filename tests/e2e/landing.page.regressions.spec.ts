import { expect, test, type Page } from '@playwright/test';
import {
	buildCampaignCode,
	buildGeneralMessage,
	buildPackageMessage,
	formatDaysLeft,
	formatMxn,
	formatMxnAmount,
	getCatalogPackage,
	getExpressDelivery,
	getGeneralPromoCode,
	getPackagePrice,
	getPromoCode,
	getPromoStatus,
	getStartingPrice,
	getStartingRegularPrice,
	getValidityNote,
	PROMO_SCHEDULE,
	type PromoCampaign,
} from '../../src/data/promo-campaign.data';
import { footerData } from '../../src/data/footer.data';
import { landingData } from '../../src/data/landing-page.data';
import { CLIENT_TESTIMONIALS } from '../../src/data/testimonials.data';

const DAY_MS = 86_400_000;
const lastCampaign = PROMO_SCHEDULE.at(-1);
if (!lastCampaign) throw new Error('The promo calendar is empty');
/** Promo row under test: the last one, whose end raises the price and shows the countdown. */
const CAMPAIGN: PromoCampaign = lastCampaign;
const GENERAL_CODE = getGeneralPromoCode(CAMPAIGN) ?? '';
const campaignStart = Date.parse(CAMPAIGN.startsAt);
const campaignEnd = Date.parse(CAMPAIGN.endsAt);
/** A date inside the campaign, before the countdown window. */
const MID_CAMPAIGN = new Date(campaignStart + 14 * DAY_MS + DAY_MS / 2);
/** A date inside the countdown window. */
const COUNTDOWN_DAY = new Date(campaignEnd - 4.5 * DAY_MS);
/** A date after the campaign ended. */
const AFTER_CAMPAIGN = new Date(campaignEnd + DAY_MS);

// Prerendered CTAs point at the /api/whatsapp redirect, which reads the Worker secret at request time.
const WHATSAPP_HREF = /^(?:https:\/\/wa\.me\/\d+|\/api\/whatsapp)(?:\?|$)/u;
const decodeWhatsAppText = (href: string | null) =>
	new URL(href ?? '/api/whatsapp', 'https://www.celebra-me.com').searchParams.get('text') ?? '';

test.describe('Landing page regressions', () => {
	const expectedNavLabels = ['Demos', 'Cómo funciona', 'Precio', 'Preguntas'];
	const expectedNavHrefs = ['/#tipo-evento', '/#como-funciona', '/#pricing', '/#faq-section'];
	const loginHref = '/login?next=%2Fdashboard%2Finvitados';
	const loginLabel = 'Iniciar sesión';
	const sectionHeaderIsBelowStickyHeader = async (page: Page, headingSelector: string) => {
		const geometry = await page.locator(headingSelector).evaluate((heading) => {
			const header = document.querySelector('#home-header');
			const headingBox = heading.getBoundingClientRect();
			const headerBox = header?.getBoundingClientRect();

			return {
				headingTop: headingBox.top,
				headerBottom: headerBox?.bottom ?? 0,
			};
		});

		expect(geometry.headingTop).toBeGreaterThanOrEqual(geometry.headerBottom - 1);
	};

	const scrollLandingHeader = async (page: Page) => {
		await page.evaluate(() => window.scrollTo(0, 320));
		await expect
			.poll(async () =>
				page.locator('#home-header').evaluate((element) => {
					return element.classList.contains('header-base--scrolled');
				}),
			)
			.toBe(true);
	};

	test.beforeEach(async ({ page }) => {
		// The prerendered page ships the campaign of the build day and the browser switches it for
		// its own date; pin the clock inside the campaign under test so the suite never depends on
		// the date it runs.
		await page.clock.setFixedTime(MID_CAMPAIGN);
		page.on('pageerror', (error) => {
			throw new Error('Page JS error: ' + error.message);
		});
		page.on('requestfailed', (req) => {
			if (req.resourceType() === 'document') return;
			console.warn(
				'Request failed: ' + req.url() + ' (' + (req.failure()?.errorText ?? '') + ')',
			);
		});
	});

	test('shows only the logo and WhatsApp in the header on phones and tablets', async ({
		page,
	}) => {
		for (const viewport of [
			{ width: 390, height: 844 },
			{ width: 768, height: 1024 },
		]) {
			await page.setViewportSize(viewport);
			await page.goto('/', { waitUntil: 'load' });

			await expect(page.locator('.header-base__desktop-nav')).toBeHidden();
			await expect(page.locator('[data-nav-mobile-toggle]')).toHaveCount(0);
			const headerCta = page.locator('#home-header [data-track-cta="whatsapp-header"]');
			await expect(headerCta).toBeVisible();
			await expect(headerCta).toHaveAttribute('aria-label', 'Escríbenos por WhatsApp');
			await expect(headerCta).toHaveAttribute('href', WHATSAPP_HREF);
			await expect(headerCta).toHaveAttribute(
				'data-campaign-code',
				buildCampaignCode('HEADER', GENERAL_CODE),
			);
			const box = await headerCta.boundingBox();
			expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
		}
	});

	test('keeps the desktop navigation visible and readable on desktop', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await scrollLandingHeader(page);

		const links = page.locator('.home-header__nav a');
		await expect(page.locator('.header-base__desktop-nav')).toBeVisible();
		await expect(links).toHaveText(expectedNavLabels);
		expect(
			await links.evaluateAll((items) => items.map((a) => a.getAttribute('href'))),
		).toEqual(expectedNavHrefs);
		const headerCta = page.locator('#home-header [data-track-cta="whatsapp-header"]');
		await expect(headerCta).toBeVisible();
		await expect(headerCta).toHaveAttribute('data-track-event', 'whatsapp_contact_clicked');

		const linkStyles = await links.first().evaluate((element) => {
			const styles = window.getComputedStyle(element);
			return { color: styles.color, opacity: styles.opacity };
		});
		expect(linkStyles.opacity).toBe('1');
		expect(linkStyles.color).not.toBe('rgba(0, 0, 0, 0)');
	});

	test('opens and closes the native FAQ answers', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const items = page.locator('#faq-section .landing-faq__item');
		await expect(items).toHaveCount(landingData.faq.faqs.length);
		const first = items.first();
		const answer = first.locator('p');
		await first.scrollIntoViewIfNeeded();
		await expect(answer).toBeHidden();

		const closedBox = await first.boundingBox();
		await first.locator('summary').click();
		await expect(first).toHaveAttribute('open', '');
		await expect(answer).toBeVisible();
		const openBox = await first.boundingBox();
		await first.locator('summary').click();
		await expect(answer).toBeHidden();
		const closedAgainBox = await first.boundingBox();

		expect(openBox!.height).toBeGreaterThan(closedBox!.height);
		expect(Math.abs(openBox!.width - closedBox!.width)).toBeLessThan(1);
		expect(Math.abs(closedAgainBox!.height - closedBox!.height)).toBeLessThan(2);
	});

	test('states the promise, the price and the way to the demos above the fold', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		await expect(page.locator('#hero-title')).toContainText('Diseñada para tu evento');
		await expect(page.locator('.landing-hero__lead')).toHaveText(landingData.hero.subtitle);
		await expect(page.locator('.landing-hero__price')).toContainText(
			formatMxn(getStartingPrice(CAMPAIGN)),
		);
		await expect(page.locator('.landing-hero__payment')).toHaveText(
			'Sin anticipo: pagas al aprobarla terminada.',
		);
		const demosCta = page.locator('.landing-hero__actions a.landing-button');
		await expect(demosCta).toHaveText('Ver demos');
		await expect(demosCta).toHaveAttribute('href', '#tipo-evento');
		await expect(demosCta).toBeInViewport();
		await expect(page.locator('[data-track-cta="whatsapp-hero"]')).toBeVisible();
		await expect(page.locator('.landing-envelope__phone')).toHaveCount(3);
		// One demo per tab of the demos section, each phone opening its own demo.
		expect(
			await page
				.locator('.landing-envelope__phone')
				.evaluateAll((phones) => phones.map((phone) => phone.getAttribute('aria-label'))),
		).toEqual(['Ver demo Angelical', 'Ver demo Brisa', 'Ver demo Celestial']);
	});

	test('keeps the hero buttons in reach on narrow mobile', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.goto('/', { waitUntil: 'load' });

		for (const selector of [
			'.landing-hero__actions a.landing-button',
			'[data-track-cta="whatsapp-hero"]',
		]) {
			const box = await page.locator(selector).boundingBox();
			expect(box).not.toBeNull();
			expect(box!.y + box!.height).toBeLessThanOrEqual(780);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}
	});

	test('uses the promo reference and structured tracking on WhatsApp CTAs', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		await expect(heroCta).toHaveAttribute('data-track-event', 'whatsapp_contact_clicked');
		await expect(heroCta).toHaveAttribute('data-track-section', 'hero');
		await expect(heroCta).toHaveAttribute('data-promo-code', GENERAL_CODE);
		await expect(heroCta).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('HERO', GENERAL_CODE),
		);
		await expect(heroCta).toHaveAttribute(
			'data-track-value',
			String(getStartingPrice(CAMPAIGN)),
		);

		const heroHref = await heroCta.getAttribute('href');
		const heroMessage = decodeWhatsAppText(heroHref);
		expect(heroMessage).toBe(buildGeneralMessage(CAMPAIGN));
		expect(heroMessage).not.toContain('Cupón');
		expect(heroMessage).not.toMatch(/CM-\d+-/);

		// Outside production no rewriter runs: a click must leave the message untouched.
		const clickedHref = await heroCta.evaluate((anchor) => {
			anchor.addEventListener('click', (event) => event.preventDefault(), { once: true });
			anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
			return anchor.getAttribute('href');
		});
		expect(clickedHref).toBe(heroHref);
	});

	test('opens the demos on the event of the link and quotes the style with its reference', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/#boda', { waitUntil: 'load' });

		const demo = page.locator('#tipo-evento .landing-demo:visible');
		await expect(demo).toHaveCount(1);
		await expect(demo.locator('.landing-demo__name')).toHaveText('Brisa');
		await expect(demo.locator('.landing-demo__cta')).toHaveAttribute(
			'data-track-cta',
			'demo_open_demo-brisa',
		);
		const quote = demo.locator('[data-track-cta="whatsapp-vitrina"]');
		await expect(quote).toHaveText('Quiero una así');
		await expect(quote).toHaveAttribute('data-event-type', 'boda');
		await expect(quote).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('DEMO', GENERAL_CODE),
		);
		expect(decodeWhatsAppText(await quote.getAttribute('href'))).toContain(
			'Ref. BODA-BRISA-VITRINA',
		);

		// The next style of the same event is one tap away.
		await page.locator('label[for="ver-demo-boda-anil"]').click();
		await expect(demo.locator('.landing-demo__name')).toHaveText('Añil');
	});

	test('switches demos without JavaScript', async ({ browser }) => {
		const context = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 },
		});
		const page = await context.newPage();
		await page.goto('/', { waitUntil: 'domcontentloaded' });

		const visibleName = page.locator('#tipo-evento .landing-demo:visible .landing-demo__name');
		await expect(visibleName).toHaveCount(1);
		await page.locator('.landing-demos__tabs label', { hasText: 'Boda' }).click();
		await expect(visibleName).toHaveText('Brisa');
		await expect(
			page.locator('#tipo-evento .landing-demo:visible .landing-demo__cta'),
		).toHaveAttribute('href', /brisa/);

		await context.close();
	});

	test('answers the old event anchors inside the demos section', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		for (const anchor of [
			'xv',
			'boda',
			'bautizo',
			'primera-comunion',
			'cumpleanos',
			'graduacion',
		]) {
			await page.goto(`/#${anchor}`, { waitUntil: 'load' });
			await expect(page.locator(`#tipo-evento #${anchor}`)).toHaveCount(1);
		}
	});

	test('orders the eight sections from the cover to the closing', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const ids = [
			'inicio',
			'tipo-evento',
			'como-funciona',
			'dia-de-la-fiesta',
			'testimonios',
			'pricing',
			'faq-section',
			'contacto',
		];
		const order = await page.evaluate(
			(sectionIds) =>
				sectionIds.map(
					(id) =>
						document.getElementById(id)!.getBoundingClientRect().top + window.scrollY,
				),
			ids,
		);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		await expect(page.locator('#prueba-producto, .promo-band, .contact-form')).toHaveCount(0);
		// The party day links to its two pages; no section opens a form.
		await expect(page.locator('#dia-de-la-fiesta a[href="/album-qr"]')).toHaveCount(1);
		await expect(page.locator('#dia-de-la-fiesta a[href="/pase-qr"]')).toHaveCount(1);
		await expect(page.locator('main form')).toHaveCount(0);
	});

	test('sends the price button directly to WhatsApp with package context', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();

		const pkg = getCatalogPackage('completa');
		const card = page.locator('.landing-price__card');
		const cta = card.locator('[data-track-cta="pricing_completa"]');
		const code = getPromoCode(pkg.id, CAMPAIGN) ?? '';

		await expect(card).toHaveCount(1);
		await expect(card.locator('.landing-price__name')).toHaveText(pkg.name);
		await expect(card.locator('.landing-price__promo')).toContainText(
			getValidityNote(CAMPAIGN),
		);
		await expect(card.locator('[data-promo-amount="completa"]')).toHaveText(
			formatMxnAmount(getPackagePrice(pkg.id, CAMPAIGN)),
		);
		await expect(card.locator('.landing-price__regular s')).toContainText(
			formatMxnAmount(pkg.regularPrice),
		);
		await expect(cta).toHaveText('Quiero mi invitación');
		await expect(cta).toHaveAttribute('href', WHATSAPP_HREF);
		await expect(cta).toHaveAttribute('data-campaign-code', buildCampaignCode('PRICING', code));
		await expect(cta).toHaveAttribute('data-promo-code', code);
		await expect(cta).toHaveAttribute('data-package-name', pkg.name);
		await expect(cta).toHaveAttribute(
			'data-track-value',
			String(getPackagePrice(pkg.id, CAMPAIGN)),
		);
		expect(decodeWhatsAppText(await cta.getAttribute('href'))).toBe(
			buildPackageMessage(pkg.id, CAMPAIGN),
		);
		await expect(card).toContainText('Entrega en 2 a 3 días hábiles');
		await expect(page.locator('.landing-price__extras')).toContainText('Extras opcionales');
		await expect(page.locator('#pricing')).not.toContainText(/con marca|con publicidad/i);
	});

	test('adds the remaining-days countdown before the price goes up', async ({ page }) => {
		await page.clock.setFixedTime(COUNTDOWN_DAY);
		await page.goto('/', { waitUntil: 'load' });

		const { daysLeft, showCountdown } = getPromoStatus(COUNTDOWN_DAY);
		expect(showCountdown).toBe(true);
		await expect(page.locator('.landing-price__promo [data-promo-days-left]')).toHaveText(
			formatDaysLeft(daysLeft),
		);
	});

	test('keeps the countdown hidden when the next row is not more expensive', async ({ page }) => {
		const steady = PROMO_SCHEDULE.find((campaign) => {
			const status = getPromoStatus(new Date(Date.parse(campaign.endsAt) - DAY_MS / 2));
			return status.campaign === campaign && !status.showCountdown;
		});
		if (!steady) throw new Error('Expected a row whose next price does not go up');
		await page.clock.setFixedTime(new Date(Date.parse(steady.endsAt) - DAY_MS / 2));
		await page.goto('/', { waitUntil: 'load' });

		await expect(page.locator('.landing-price__promo')).toContainText(getValidityNote(steady));
		await expect(page.locator('.landing-price__promo [data-promo-days-left]')).toHaveText('');
	});

	test('switches prices, seal and WhatsApp quotes on each calendar date', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		const packageCta = page.locator('[data-track-cta="pricing_completa"]');

		for (const campaign of PROMO_SCHEDULE) {
			await page.clock.setFixedTime(new Date(Date.parse(campaign.startsAt) + DAY_MS / 2));
			await page.goto('/', { waitUntil: 'load' });

			await expect(page.locator('html')).toHaveAttribute('data-promo-state', 'active');
			if (campaign.theme) {
				await expect(page.locator('html')).toHaveAttribute(
					'data-promo-theme',
					campaign.theme,
				);
			} else {
				await expect(page.locator('html')).not.toHaveAttribute('data-promo-theme');
			}
			await expect(page.locator('[data-promo-amount="completa"]')).toHaveText(
				formatMxnAmount(getPackagePrice('completa', campaign)),
			);
			expect(decodeWhatsAppText(await heroCta.getAttribute('href'))).toBe(
				buildGeneralMessage(campaign),
			);
			expect(decodeWhatsAppText(await packageCta.getAttribute('href'))).toBe(
				buildPackageMessage('completa', campaign),
			);
			await expect(packageCta).toHaveAttribute(
				'data-promo-code',
				getPromoCode('completa', campaign) ?? '',
			);
			await expect(heroCta).toHaveAttribute(
				'data-campaign-code',
				buildCampaignCode('HERO', getGeneralPromoCode(campaign)),
			);
		}
	});

	test('hides the promo and shows the regular price once the campaign ends', async ({ page }) => {
		await page.clock.setFixedTime(AFTER_CAMPAIGN);
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();

		await expect(page.locator('html')).toHaveAttribute('data-promo-state', 'none');
		await expect(page.locator('html')).not.toHaveAttribute('data-promo-theme');
		await expect(page.locator('.landing-price__promo')).toBeHidden();
		await expect(page.locator('.landing-hero__pill')).toBeHidden();
		const regular = formatMxnAmount(getStartingRegularPrice());
		await expect(page.locator('.landing-price__amount[data-promo-fallback]')).toContainText(
			regular,
		);
		await expect(page.locator('.landing-price__amount[data-promo-only]')).toBeHidden();
		await expect(page.locator('.landing-hero__price')).toContainText(regular);

		const packageCta = page.locator('[data-track-cta="pricing_completa"]');
		expect(decodeWhatsAppText(await packageCta.getAttribute('href'))).toBe(
			buildPackageMessage('completa', null),
		);
		expect(buildPackageMessage('completa', null)).not.toMatch(/Ref\./);
		await expect(packageCta).not.toHaveAttribute('data-promo-code');
		await expect(packageCta).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('PRICING', null),
		);
		await expect(packageCta).toHaveAttribute(
			'data-track-value',
			String(getStartingRegularPrice()),
		);
	});

	test('keeps the price and its WhatsApp button working without JavaScript', async ({
		browser,
	}) => {
		const context = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 },
		});
		const page = await context.newPage();

		await page.goto('/', { waitUntil: 'domcontentloaded' });
		const card = page.locator('.landing-price__card');
		await card.scrollIntoViewIfNeeded();
		await expect(card).toBeVisible();
		await expect(card).toContainText(getCatalogPackage('completa').name);
		await expect(card.locator('[data-track-cta="pricing_completa"]')).toHaveAttribute(
			'href',
			WHATSAPP_HREF,
		);
		await card.locator('summary').click();
		await expect(card.locator('.landing-price__list')).toBeVisible();
		expect(await card.evaluate((element) => window.getComputedStyle(element).opacity)).toBe(
			'1',
		);

		await context.close();
	});

	test('keeps the cover and the price visible with reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		for (const selector of [
			'#hero-title',
			'.landing-hero__lead',
			'.landing-hero__actions',
			'.landing-price__card',
		]) {
			await expect
				.poll(async () =>
					page
						.locator(selector)
						.evaluate((element) => window.getComputedStyle(element).opacity),
				)
				.toBe('1');
		}
	});

	test('does not create horizontal overflow on narrow mobile', async ({ page }) => {
		for (const width of [320, 360, 375]) {
			await page.setViewportSize({ width, height: 740 });
			await page.goto('/', { waitUntil: 'load' });

			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			);
			expect(overflow).toBeLessThanOrEqual(1);
		}
	});

	test('keeps every word of the demo names whole under the thumbnails', async ({ page }) => {
		for (const path of ['/', '/demos']) {
			await page.goto(path);
			await page.evaluate(() => document.fonts.ready);
			for (const width of [
				320, 360, 375, 390, 430, 768, 860, 991, 992, 1024, 1199, 1200, 1440,
			]) {
				await page.setViewportSize({ width, height: 900 });
				for (const tab of await page.locator('.landing-demos__tabs label').all()) {
					await tab.click();
					const names = page.locator('.landing-demos__picks:visible label');
					await expect(names).not.toHaveCount(0);
					const broken = await names.evaluateAll((labels) =>
						labels.flatMap((label) => {
							const text = Array.from(label.childNodes).find(
								(node) =>
									node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim(),
							);
							return Array.from((text?.nodeValue ?? '').matchAll(/\S+/gu)).flatMap(
								(word) => {
									const range = document.createRange();
									range.setStart(text!, word.index);
									range.setEnd(text!, word.index + word[0].length);
									const lines = new Set(
										Array.from(range.getClientRects(), (rect) =>
											Math.round(rect.top),
										),
									);
									return lines.size === 1 ? [] : [word[0]];
								},
							);
						}),
					);
					expect(broken, `${path} at ${width} px`).toEqual([]);
				}
			}
		}
	});

	test('keeps the price card centred on a 375 px phone', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();

		// Measure against the root box so a classic desktop scrollbar does not skew the centering.
		const offset = await page.locator('.landing-price__card').evaluate((card) => {
			const root = document.documentElement.getBoundingClientRect();
			const box = card.getBoundingClientRect();
			return Math.abs(box.left - root.left - (root.right - box.right));
		});
		expect(offset).toBeLessThanOrEqual(2);
		const cta = page.locator('[data-track-cta="pricing_completa"]');
		const clipped = await cta.evaluate((element) => element.scrollWidth - element.clientWidth);
		expect(clipped).toBeLessThanOrEqual(1);
	});

	test('fits the page budget on a 390 px phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const { height, words } = await page.evaluate(() => ({
			height: document.documentElement.scrollHeight,
			words: (document.querySelector('main')?.innerText ?? '').split(/\s+/u).filter(Boolean)
				.length,
		}));
		expect(height).toBeLessThanOrEqual(6500);
		expect(words).toBeLessThanOrEqual(500);
	});

	test('loads the Playfair Display and Montserrat web fonts', async ({ page }) => {
		await page.goto('/', { waitUntil: 'load' });

		await expect
			.poll(() =>
				page.evaluate(async () => {
					await document.fonts.ready;
					return [...document.fonts]
						.filter((face) => face.status === 'loaded')
						.map((face) => face.family.replace(/["']/g, ''));
				}),
			)
			.toEqual(
				expect.arrayContaining([
					expect.stringMatching(/Playfair Display/),
					expect.stringMatching(/Montserrat/),
				]),
			);
	});

	test('publishes the legal pages without placeholders and with the service terms', async ({
		page,
	}) => {
		await page.goto('/privacidad', { waitUntil: 'load' });
		const privacy = await page.locator('.legal-page').innerText();
		expect(privacy).not.toContain('[');
		expect(privacy).toContain('Francisco Mendoza');
		expect(privacy).toContain('contacto@celebra-me.com');

		await page.goto('/terminos', { waitUntil: 'load' });
		const terms = page.locator('.legal-page');
		await expect(terms).toContainText('No solicitamos anticipo');
		await expect(terms).toContainText('Invitado de prueba');
		await expect(terms).toContainText('2 a 3 días hábiles');
		await expect(terms).toContainText(formatMxn(getExpressDelivery().price));
	});

	test('keeps the cookie banner compact on 375px phones with 44px touch targets', async ({
		page,
	}) => {
		await page.addInitScript(() => {
			window.localStorage.removeItem('cm_consent');
		});
		await page.setViewportSize({ width: 375, height: 667 });
		await page.goto('/', { waitUntil: 'load' });

		const bar = page.locator('#consent-banner-bar');
		await expect(bar).toBeVisible();
		await expect(bar).toContainText(
			'¿Unas cookies? Nos dicen qué diseños gustan y qué anuncios funcionan.',
		);

		// A floating card: 12px margins on each side, rounded, short, never wider than the screen.
		const mobileBarBox = await bar.boundingBox();
		expect(mobileBarBox).not.toBeNull();
		expect(mobileBarBox!.height).toBeLessThanOrEqual(120);
		expect(mobileBarBox!.x).toBeGreaterThanOrEqual(12 - 1);
		expect(mobileBarBox!.x + mobileBarBox!.width).toBeLessThanOrEqual(375 - 12 + 1);
		expect(667 - (mobileBarBox!.y + mobileBarBox!.height)).toBeGreaterThanOrEqual(12 - 1);
		await expect(bar).not.toHaveCSS('border-top-left-radius', '0px');
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
		).toBe(true);

		await expect(page.locator('#consent-reject')).toBeHidden();
		const [cfgBox, accBox] = await Promise.all([
			page.locator('#consent-open-preferences').boundingBox(),
			page.locator('#consent-accept').boundingBox(),
		]);
		for (const box of [cfgBox, accBox]) {
			expect(box).not.toBeNull();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}
		expect(Math.abs(cfgBox!.y - accBox!.y)).toBeLessThanOrEqual(2);
		expect(cfgBox!.x + cfgBox!.width).toBeLessThanOrEqual(accBox!.x);
		expect(accBox!.x + accBox!.width).toBeLessThanOrEqual(375);

		await expect(page.locator('#consent-accept')).not.toHaveCSS(
			'background-color',
			'rgba(0, 0, 0, 0)',
		);

		// The Astro dev toolbar can intercept clicks near the bottom edge in dev mode.
		const trigger = page.locator('#consent-open-preferences');
		await trigger.focus();
		await trigger.evaluate((button) => (button as HTMLElement).click());
		const modal = page.locator('#consent-preferences-modal');
		await expect(modal).toBeVisible();
		expect(await modal.evaluate((dialog) => (dialog as HTMLDialogElement).open)).toBe(true);

		// Optional cookies start off.
		await expect(page.locator('#consent-pref-analytics')).not.toBeChecked();
		await expect(page.locator('#consent-pref-marketing')).not.toBeChecked();

		const [toggleBox, rejectBox, saveBox] = await Promise.all([
			page.locator('#consent-preferences-modal .consent-toggle').first().boundingBox(),
			page.locator('#consent-reject').boundingBox(),
			page.locator('#consent-modal-save').boundingBox(),
		]);
		for (const box of [toggleBox, rejectBox, saveBox]) {
			expect(box).not.toBeNull();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}

		// Focus stays trapped: tabbing around never leaves the dialog, and the page behind is inert.
		for (let step = 0; step < 8; step += 1) {
			await page.keyboard.press('Tab');
			expect(
				await page.evaluate(
					() =>
						document
							.getElementById('consent-preferences-modal')
							?.contains(document.activeElement) ?? false,
				),
			).toBe(true);
		}

		// Escape closes it and focus returns to the control that opened it.
		await page.keyboard.press('Escape');
		await expect(modal).toBeHidden();
		await expect(trigger).toBeFocused();
		await expect(bar).toBeVisible();

		// Saving hides the card; focus must land on the page, not on <body>.
		await trigger.evaluate((button) => (button as HTMLElement).click());
		await page
			.locator('#consent-modal-save')
			.evaluate((button) => (button as HTMLElement).click());
		await expect(modal).toBeHidden();
		await expect(bar).toBeHidden();
		// The dialog's close event fires in a later task, so wait for the focus move.
		await expect(page.locator('main')).toBeFocused();
		await expect(page.locator('main')).toHaveCSS('outline-style', 'none');
		await page.evaluate(() => {
			window.localStorage.removeItem('cm_consent');
			document.getElementById('consent-banner-bar')!.style.display = 'block';
		});

		await page.setViewportSize({ width: 1280, height: 720 });
		const desktopBarBox = await bar.boundingBox();
		expect(desktopBarBox).not.toBeNull();
		expect(desktopBarBox!.height).toBeLessThanOrEqual(72);

		for (const selector of ['#consent-open-preferences', '#consent-accept']) {
			const box = await page.locator(selector).boundingBox();
			expect(box).not.toBeNull();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}
	});

	test('shows real social links, the login link and the copyright without repeating contact', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		const footer = page.locator('.footer-section');
		await footer.scrollIntoViewIfNeeded();

		const socialHrefs = await footer
			.locator('.social-link')
			.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
		expect(socialHrefs).toEqual(footerData.socialLinks?.links.map((link) => link.href));
		await expect(footer).toContainText('Síguenos');
		await expect(footer.locator(`a[href="${loginHref}"]`)).toHaveText(loginLabel);
		// The closing section carries WhatsApp and email; the footer does not repeat them.
		await expect(footer.locator('.footer-contact')).toHaveCount(0);
		await expect(page.locator('#contacto')).toContainText(footerData.contact!.email);
		await expect(footer.locator('.footer-bottom')).toBeVisible();
		await expect(footer.locator('.footer-link--cookie')).toHaveCSS('cursor', 'pointer');
	});

	test('labels every quote CTA by intent and tracks it', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });

		const ctas = page.locator('main [data-track-event="whatsapp_contact_clicked"]');
		const labels = await ctas.evaluateAll((links) =>
			links.map((link) => link.getAttribute('data-track-label')),
		);
		expect(labels.length).toBeGreaterThanOrEqual(5);
		expect(new Set(labels)).toEqual(new Set(['Quiero mi invitación', 'Quiero una así']));
		for (const section of ['hero', 'event-types', 'pricing', 'contact']) {
			expect(
				await page
					.locator(
						`main [data-track-event="whatsapp_contact_clicked"][data-track-section="${section}"]`,
					)
					.count(),
			).toBeGreaterThan(0);
		}
	});

	test('shows the sticky WhatsApp bar after the hero and hides it over the closing', async ({
		page,
	}) => {
		await page.addInitScript(() => {
			window.localStorage.setItem(
				'cm_consent',
				JSON.stringify({
					necessary: true,
					analytics: false,
					marketing: false,
					updatedAt: new Date().toISOString(),
				}),
			);
		});
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const bar = page.locator('[data-sticky-cta]');
		const cta = bar.locator('[data-track-cta="whatsapp-sticky"]');
		await expect(bar).not.toHaveClass(/sticky-cta--visible/);
		await expect(cta).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('STICKY', GENERAL_CODE),
		);

		await page.locator('#pricing').scrollIntoViewIfNeeded();
		await expect(bar).toHaveClass(/sticky-cta--visible/);
		await expect(cta).toContainText('Quiero mi invitación');
		const box = await cta.boundingBox();
		expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);

		await page.locator('#contacto').scrollIntoViewIfNeeded();
		await expect(bar).not.toHaveClass(/sticky-cta--visible/);
	});

	test('keeps the sticky bar clear of the cookie banner and off desktop', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });
		await expect(page.locator('#consent-banner-bar')).toBeVisible();

		const bar = page.locator('[data-sticky-cta]');
		await page.locator('#pricing').scrollIntoViewIfNeeded();
		await expect(bar).not.toHaveClass(/sticky-cta--visible/);

		// The Astro dev toolbar can overlap the banner buttons on narrow viewports in dev mode.
		await page
			.locator('#consent-open-preferences')
			.evaluate((button) => (button as HTMLElement).click());
		await page.locator('#consent-reject').click();
		await expect(page.locator('#consent-preferences-modal')).toBeHidden();
		await expect(page.locator('#consent-banner-bar')).toBeHidden();
		await expect(bar).toHaveClass(/sticky-cta--visible/);

		await page.setViewportSize({ width: 1280, height: 900 });
		await expect(bar).toBeHidden();
	});

	test('shows the three client testimonials unchanged with the privacy notice', async ({
		page,
	}) => {
		await page.goto('/', { waitUntil: 'load' });
		const section = page.locator('#testimonios');
		const cards = section.locator('.landing-quotes__card');
		const chosen = landingData.testimonials.testimonials;

		await expect(cards).toHaveCount(3);
		for (const [index, item] of chosen.entries()) {
			expect(Object.values(CLIENT_TESTIMONIALS)).toContain(item);
			await expect(cards.nth(index).locator('blockquote')).toHaveText(item.text);
			await expect(cards.nth(index).locator('.landing-quotes__who')).toContainText(item.role);
		}
		await expect(section.locator('.landing-quotes__notice')).toHaveText(
			'Testimonios reales de clientes. Omitimos sus nombres por privacidad.',
		);
	});

	test('keeps section headings below the sticky header after anchor navigation', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		for (const [anchor, heading] of [
			['tipo-evento', '#demos-title'],
			['como-funciona', '#steps-title'],
			['dia-de-la-fiesta', '#party-title'],
			['testimonios', '#quotes-title'],
			['pricing', '#pricing-title'],
			['faq-section', '#faq-title'],
			['contacto', '#closing-title'],
		] as const) {
			await page.goto(`/#${anchor}`, { waitUntil: 'load' });
			await sectionHeaderIsBelowStickyHeader(page, heading);
		}
	});
});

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
	PACKAGE_CATALOG,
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
	const expectedNavLabels = ['Demos', 'Planes', 'Nosotros'];
	const expectedMobileNavLabels = ['DEMOS', 'PLANES', 'NOSOTROS'];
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

	test('keeps the correct navigation at mobile and tablet breakpoints', async ({ page }) => {
		for (const viewport of [
			{ width: 390, height: 844 },
			{ width: 768, height: 1024 },
		]) {
			await page.setViewportSize(viewport);
			await page.goto('/', { waitUntil: 'load' });

			await expect(page.locator('[data-nav-mobile-toggle]')).toBeVisible();
			await expect(page.locator('.header-base__desktop-nav')).toBeHidden();
			await expect(
				page.locator('#prueba-producto .proof-rail-flow__item').first(),
			).toBeVisible();

			await page.locator('[data-nav-mobile-toggle]').click();
			await expect(page.locator('[data-nav-mobile-menu]')).toBeVisible();
			await expect(page.locator('.mobile-nav-links__link')).toHaveText(
				expectedMobileNavLabels,
				{
					useInnerText: true,
				},
			);
			await expect(page.locator('.mobile-nav-actions__login')).toHaveText(loginLabel);
			await expect(page.locator('.mobile-nav-actions__login')).toHaveAttribute(
				'href',
				loginHref,
			);
			const menuCta = page.locator('.mobile-nav-actions__cta');
			await expect(menuCta).toHaveText('Quiero mi invitación');
			await expect(menuCta).toHaveAttribute(
				'aria-label',
				'Quiero mi invitación por WhatsApp',
			);
			await expect(menuCta).toHaveAttribute('href', WHATSAPP_HREF);
			await expect(menuCta).toHaveAttribute(
				'data-campaign-code',
				buildCampaignCode('HEADER', GENERAL_CODE),
			);
			await expect(page.locator('#home-header')).toHaveClass(/header-base--menu-open/);
		}
	});

	test('keeps the desktop navigation visible and readable on desktop', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await page
			.locator('[data-nav-mobile-toggle]')
			.waitFor({ state: 'attached', timeout: 5000 });
		await scrollLandingHeader(page);

		await expect(page.locator('.header-base__desktop-nav')).toBeVisible();
		// Mobile toggle is always shown on the home page (design: animated
		// hamburger for all viewports). Assert it exists and is visible.
		await expect(page.locator('[data-nav-mobile-toggle]')).toBeVisible();
		await expect(page.locator('.home-nav__link')).toHaveText(expectedNavLabels);
		await expect(page.locator('.home-nav-actions__login')).toHaveText(loginLabel);
		await expect(page.locator('.home-nav-actions__login')).toHaveAttribute('href', loginHref);
		const headerCta = page.locator('.home-nav-actions__cta');
		await expect(headerCta).toHaveText('Quiero mi invitación');
		await expect(headerCta).toHaveAttribute('aria-label', 'Quiero mi invitación por WhatsApp');
		await expect(headerCta).toHaveAttribute('href', WHATSAPP_HREF);
		await expect(headerCta).toHaveAttribute('data-track-cta', 'whatsapp-header');
		await expect(headerCta).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('HEADER', GENERAL_CODE),
		);
		await expect(page.locator('.home-nav__link', { hasText: 'Nosotros' })).toHaveAttribute(
			'href',
			'/#nosotros',
		);

		const navLinkStyles = await page
			.locator('.home-nav__link')
			.first()
			.evaluate((element) => {
				const styles = window.getComputedStyle(element);
				return {
					color: styles.color,
					opacity: styles.opacity,
					borderBottomColor: styles.borderBottomColor,
				};
			});

		const ctaStyles = await page.locator('.home-nav-actions__cta').evaluate((element) => {
			const styles = window.getComputedStyle(element);
			return {
				color: styles.color,
				backgroundColor: styles.backgroundColor,
				opacity: styles.opacity,
			};
		});

		expect(navLinkStyles.opacity).toBe('1');
		expect(navLinkStyles.color).not.toBe('rgba(0, 0, 0, 0)');
		expect(navLinkStyles.borderBottomColor).not.toBe('rgba(0, 0, 0, 0)');
		expect(ctaStyles.opacity).toBe('1');
		expect(ctaStyles.color).not.toBe(ctaStyles.backgroundColor);
	});

	test('keeps the FAQ accordion stable while toggling', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const faqItem = page.locator('.faq-item').first();
		const faqButton = faqItem.locator('.faq-question-btn');
		const faqAnswer = faqItem.locator('.faq-answer-wrapper');

		await faqItem.scrollIntoViewIfNeeded();
		await expect(faqAnswer).toHaveAttribute('hidden', '');

		const closedBox = await faqItem.boundingBox();
		await faqButton.click();
		await expect(faqButton).toHaveAttribute('aria-expanded', 'true');
		await expect(faqAnswer).toHaveAttribute('aria-hidden', 'false');
		await expect(faqItem).toHaveClass(/is-open/);
		await expect(faqAnswer).toBeVisible();

		const openBox = await faqItem.boundingBox();
		await faqButton.click();
		await expect(faqButton).toHaveAttribute('aria-expanded', 'false');
		await expect(faqAnswer).toHaveAttribute('aria-hidden', 'true');
		await expect(faqItem).not.toHaveClass(/is-open/);
		await expect(faqAnswer).toHaveAttribute('hidden', '');
		await expect(faqAnswer).toBeHidden();

		const closedAgainBox = await faqItem.boundingBox();

		expect(closedBox).not.toBeNull();
		expect(openBox).not.toBeNull();
		expect(closedAgainBox).not.toBeNull();

		if (closedBox && openBox && closedAgainBox) {
			expect(openBox.height).toBeGreaterThan(closedBox.height);
			expect(Math.abs(openBox.width - closedBox.width)).toBeLessThan(1);
			expect(Math.abs(closedAgainBox.height - closedBox.height)).toBeLessThan(2);
		}
	});

	test('closes the mobile menu when resizing up to desktop', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const toggle = page.locator('[data-nav-mobile-toggle]');
		const menu = page.locator('[data-nav-mobile-menu]');
		const overlay = page.locator('[data-nav-mobile-overlay]');

		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(menu).toBeVisible();
		await expect(overlay).toBeVisible();

		await page.setViewportSize({ width: 1280, height: 900 });

		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(menu).toBeHidden();
		await expect(overlay).toBeHidden();
		await expect(page.locator('.header-base__desktop-nav')).toBeVisible();
	});

	test('states the operational product promise above the fold', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		await expect(page.locator('#hero-title')).toContainText('Diseñada para tu evento');
		await expect(page.locator('.hero-prime__eyebrow')).toHaveText(landingData.hero.eyebrow!);
		await expect(page.locator('.hero-prime__subtitle')).toContainText(
			landingData.hero.mobileSubtitle!,
		);
		await expect(page.locator('.hero-prime__price-line')).toContainText(
			`Desde ${formatMxn(getStartingPrice(CAMPAIGN))} MXN, pago único.`,
			{ useInnerText: true },
		);
		await expect(page.locator('.hero-prime__payment-note')).toHaveText(
			'Sin anticipo: pagas al verla terminada.',
		);
		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		await expect(heroCta).toBeVisible();
		// The phone fan opens the showroom below; the showroom tabs are the only event selector.
		await expect(page.locator('.hero-prime__chip')).toHaveCount(0);
		await expect(page.locator('.hero-prime__phone')).toHaveCount(3);
		await expect(page.locator('#tipo-evento .vitrina__events')).toBeVisible();
		await expect(
			page.locator('#tipo-evento .vitrina__poster[data-vitrina-for]:not([hidden])'),
		).toHaveCount(1);
	});

	test('keeps the hero CTA in reach on narrow mobile', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.goto('/', { waitUntil: 'load' });

		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		await expect(heroCta).toBeVisible();
		const ctaBox = await heroCta.boundingBox();

		expect(ctaBox).not.toBeNull();
		expect(ctaBox!.y).toBeLessThanOrEqual(740);
		expect(ctaBox!.y + ctaBox!.height).toBeLessThanOrEqual(780);
	});

	test('uses the promo reference and structured tracking on WhatsApp CTAs', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		await expect(heroCta).toHaveAttribute('data-track-event', 'whatsapp_contact_clicked');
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

	test('opens the showroom on the chosen event and quotes the style with its reference', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		await page.locator('.hero-prime__phone[href="#boda"]').click();
		await expect(page).toHaveURL(/#boda$/);
		await expect(page.locator('.vitrina__event[href="#boda"]')).toHaveAttribute(
			'aria-current',
			'true',
		);
		await expect(
			page.locator('.vitrina__poster[data-vitrina-for="demo-brisa"]'),
		).not.toHaveAttribute('hidden');

		await expect(page.locator('.vitrina__open:visible')).toHaveAttribute(
			'data-track-cta',
			'demo_open_demo-brisa',
		);
		const quote = page.locator('#tipo-evento [data-track-cta="event_showroom_whatsapp"]');
		await expect(quote).toHaveCount(1);
		await expect(quote).toHaveAttribute('data-event-type', 'boda');
		// The sticky bar starts on another event and must follow the chosen one.
		const sticky = page.locator('[data-sticky-cta] [data-track-cta="whatsapp-sticky"]');
		await expect(sticky).toHaveAttribute('data-event-type', 'boda');
		expect(decodeWhatsAppText(await sticky.getAttribute('href'))).toMatch(
			/Ref\. BODA-[A-Z]+-BARRA$/,
		);
		await expect(quote).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('DEMO', GENERAL_CODE),
		);
		expect(decodeWhatsAppText(await quote.getAttribute('href'))).toContain(
			'Ref. BODA-BRISA-VITRINA',
		);

		// Once the visitor picks an event, the header quote names that style.
		const headerCta = page.locator('#home-header a.whatsapp-button').first();
		expect(decodeWhatsAppText(await headerCta.getAttribute('href'))).toContain(
			'Ref. BODA-BRISA-HEADER',
		);
	});

	test('shows the real demo inside the device frame', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/#boda', { waitUntil: 'load' });
		await page.locator('.vitrina__device').scrollIntoViewIfNeeded();

		const live = page.locator('[data-vitrina-live]');
		await expect(live).toHaveAttribute('src', '/brisa');
		await expect(page.locator('.vitrina__screen')).toHaveAttribute('data-live', 'ready');
		await expect(live).toHaveAttribute('title', 'Invitación demo Brisa en vivo');

		const frame = live.contentFrame();
		await expect(frame.locator('body')).toContainText('Ximena');
		// The landing asks for cookies once; the framed demo stays clean.
		await expect(frame.locator('#consent-banner-bar')).toBeHidden();
	});

	test('answers old showroom links with the landing anchor', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/#cumpleanos', { waitUntil: 'load' });

		await expect(page.locator('.vitrina__event[href="#cumpleanos"]')).toHaveAttribute(
			'aria-current',
			'true',
		);
		await page.locator('[data-vitrina-device="pc"]').click();
		await expect(page.locator('[data-vitrina]')).toHaveAttribute('data-device', 'pc');
	});

	test('shows event categories before product proof', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });

		// Single evaluate reads both positions atomically so a layout shift
		// between the two lookups can't make the comparison racy.
		const { proofTop, eventSelectorTop } = await page.evaluate(() => ({
			proofTop:
				document.getElementById('prueba-producto')!.getBoundingClientRect().top +
				window.scrollY,
			eventSelectorTop:
				document.getElementById('tipo-evento')!.getBoundingClientRect().top +
				window.scrollY,
		}));

		expect(eventSelectorTop).toBeLessThan(proofTop);
		await expect(page.locator('#product-proof-title')).toContainText(
			'La invitación también organiza tu evento',
		);
		await expect(page.locator('.proof-rail-flow__item')).toHaveCount(4);
		await expect(page.locator('.proof-rail-flow__item').first()).toContainText(
			'Lista desde Excel',
		);
		await expect(page.locator('#prueba-producto')).toContainText('Quién ya vio tu invitación');
		await expect(page.locator('#prueba-producto')).toHaveAttribute(
			'data-track-section',
			'product-proof',
		);
		await expect(page.locator('#tipo-evento')).toHaveAttribute(
			'data-track-section',
			'event-types',
		);
		// The sticky bar is the quote button over the middle of the page.
		await expect(
			page.locator('#prueba-producto [data-track-event="whatsapp_contact_clicked"]'),
		).toHaveCount(0);
	});

	test('orders sections from product proof to the decision', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		const order = await page.evaluate(() =>
			[
				'inicio',
				'tipo-evento',
				'envelope-title',
				'chat-scene-title',
				'prueba-producto',
				'testimonios',
				'pricing',
				'como-funciona',
				'faq-section',
				'contacto',
			].map(
				(id) => document.getElementById(id)!.getBoundingClientRect().top + window.scrollY,
			),
		);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		await expect(page.locator('#servicios, .photo-interlude')).toHaveCount(0);
		await expect(page.locator('#experiencia-invitados')).toHaveCount(0);
		// Middle sections leave the quote to the sticky bar; the contact section keeps its own.
		for (const [id, count] of [
			['prueba-producto', 0],
			['como-funciona', 0],
			['contacto', 1],
		] as const) {
			await expect(
				page.locator(`#${id} [data-track-event="whatsapp_contact_clicked"]`),
			).toHaveCount(count);
		}
		// The envelope scene points at what sets the invitation apart, one note per stage.
		await expect(page.locator('.envelope-notes__item')).toHaveCount(4);
	});

	test('sends pricing CTAs directly to WhatsApp with package context', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();

		await expect(page.locator('.pricing-note')).toContainText(getValidityNote(CAMPAIGN));

		for (const [index, pkg] of PACKAGE_CATALOG.entries()) {
			const card = page.locator('.pricing-card').nth(index);
			const cta = card.locator('[data-track-cta^="pricing_"]');
			const code = getPromoCode(pkg.id, CAMPAIGN) ?? '';

			await expect(card.locator('.tier-name')).toHaveText(pkg.name);
			await expect(card.locator('.tier-price[data-promo-only] .amount')).toHaveText(
				formatMxnAmount(getPackagePrice(pkg.id, CAMPAIGN)),
			);
			await expect(card.locator('.regular-price s')).toContainText(
				formatMxnAmount(pkg.regularPrice),
			);
			await expect(cta).toHaveAttribute('data-track-event', 'whatsapp_contact_clicked');
			await expect(cta).toHaveAttribute('href', WHATSAPP_HREF);
			await expect(cta).toHaveAttribute(
				'data-campaign-code',
				buildCampaignCode('PRICING', code),
			);
			await expect(cta).toHaveAttribute('data-promo-code', code);
			await expect(cta).toHaveAttribute('data-package-name', pkg.name);
			await expect(cta).toHaveAttribute(
				'data-track-value',
				String(getPackagePrice(pkg.id, CAMPAIGN)),
			);
			expect(decodeWhatsAppText(await cta.getAttribute('href'))).toBe(
				buildPackageMessage(pkg.id, CAMPAIGN),
			);
		}

		await expect(page.locator('.pricing-card')).toHaveCount(1);
		await expect(page.locator('.pricing-card.is-primary .tier-name')).toHaveText(
			getCatalogPackage('completa').name,
		);
		await expect(page.locator('.pricing-extras')).toContainText(
			'A tu nombre, sin firma de Celebra-me',
		);
		await expect(page.locator('#pricing')).not.toContainText(/con marca|con publicidad/i);
	});

	test('adds the remaining-days countdown before the price goes up', async ({ page }) => {
		await page.clock.setFixedTime(COUNTDOWN_DAY);
		await page.goto('/', { waitUntil: 'load' });

		const { daysLeft, showCountdown } = getPromoStatus(COUNTDOWN_DAY);
		expect(showCountdown).toBe(true);
		await expect(page.locator('.pricing-note [data-promo-days-left]')).toHaveText(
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

		await expect(page.locator('.pricing-note')).toContainText(getValidityNote(steady));
		await expect(page.locator('.pricing-note [data-promo-days-left]')).toHaveText('');
	});

	test('switches prices and WhatsApp quotes on each calendar date', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		const heroCta = page.locator(
			'.hero-prime__actions [data-track-event="whatsapp_contact_clicked"]',
		);
		const packageCta = page.locator('[data-track-cta="pricing_completa"]');

		for (const campaign of PROMO_SCHEDULE) {
			await page.clock.setFixedTime(new Date(Date.parse(campaign.startsAt) + DAY_MS / 2));
			await page.goto('/', { waitUntil: 'load' });

			await expect(page.locator('html')).toHaveAttribute('data-promo-state', 'active');
			await expect(
				page.locator('.pricing-card').first().locator('.tier-promo-label'),
			).toHaveText(campaign.label);
			await expect(
				page
					.locator('.pricing-card')
					.first()
					.locator('.tier-price[data-promo-only] .amount'),
			).toHaveText(formatMxnAmount(getPackagePrice('completa', campaign)));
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

	test('draws the row theme and quotes from the promo band on each calendar date', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		const band = page.locator('.promo-band');
		const bandCta = band.locator('[data-track-event="whatsapp_contact_clicked"]');
		const ornaments = page.locator('.promo-ornament');

		for (const campaign of PROMO_SCHEDULE) {
			await page.clock.setFixedTime(new Date(Date.parse(campaign.startsAt) + DAY_MS / 2));
			await page.goto('/', { waitUntil: 'load' });

			if (!campaign.theme) {
				await expect(page.locator('html')).not.toHaveAttribute('data-promo-theme');
				await expect(band).toBeHidden();
				await expect(ornaments.first()).toBeHidden();
				continue;
			}
			await expect(page.locator('html')).toHaveAttribute('data-promo-theme', campaign.theme);
			await expect(band).toBeVisible();
			await expect(ornaments).toHaveCount(2);
			await expect(ornaments.first()).toBeVisible();
			await expect(band.locator('.promo-band__title')).toHaveText(campaign.label);
			await expect(band.locator('.promo-band__tagline')).toHaveText(campaign.tagline);
			await expect(band.locator('.promo-band__validity')).toContainText(
				getValidityNote(campaign),
			);
			await expect(bandCta).toHaveAttribute('data-track-section', 'promo-band');
			await expect(bandCta).toHaveAttribute(
				'data-campaign-code',
				buildCampaignCode('PROMO', getGeneralPromoCode(campaign)),
			);
			await expect(bandCta).toHaveAttribute(
				'data-promo-code',
				getGeneralPromoCode(campaign) ?? '',
			);
			await expect(bandCta).toHaveAttribute(
				'data-track-value',
				String(getStartingPrice(campaign)),
			);
			expect(decodeWhatsAppText(await bandCta.getAttribute('href'))).toBe(
				buildGeneralMessage(campaign),
			);
			const ctaBox = await bandCta.boundingBox();
			expect(ctaBox?.height ?? 0).toBeGreaterThanOrEqual(44);
		}
	});

	test('hides the promo and shows regular prices once the campaign ends', async ({ page }) => {
		await page.clock.setFixedTime(AFTER_CAMPAIGN);
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();

		await expect(page.locator('html')).toHaveAttribute('data-promo-state', 'none');
		await expect(page.locator('.pricing-note')).toBeHidden();
		await expect(page.locator('html')).not.toHaveAttribute('data-promo-theme');
		await expect(page.locator('.promo-band')).toBeHidden();
		await expect(page.locator('.promo-ornament').first()).toBeHidden();
		await expect(page.locator('.hero-promo-pill')).toBeHidden();
		const firstCard = page.locator('.pricing-card').first();
		await expect(firstCard.locator('.tier-promo-label')).toBeHidden();
		await expect(firstCard.locator('.regular-price')).toBeHidden();
		await expect(firstCard.locator('.tier-price[data-promo-fallback] .amount')).toHaveText(
			formatMxnAmount(getStartingRegularPrice()),
		);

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

	test('keeps pricing visible without JavaScript', async ({ browser }) => {
		const context = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 },
		});
		const page = await context.newPage();

		await page.goto('/', { waitUntil: 'domcontentloaded' });
		await page.locator('#pricing').scrollIntoViewIfNeeded();
		await expect(page.locator('.pricing-card').first()).toBeVisible({ timeout: 5000 });
		await expect(page.locator('.pricing-card')).toHaveCount(1);
		await expect(page.locator('.pricing-card').first()).toBeVisible();
		for (const [index, pkg] of PACKAGE_CATALOG.entries()) {
			await expect(page.locator('.pricing-card').nth(index)).toContainText(pkg.name);
		}
		await expect(page.locator('.pricing-note')).toBeVisible();
		await expect
			.poll(async () =>
				page
					.locator('.pricing-card')
					.first()
					.evaluate((element) => {
						return window.getComputedStyle(element).opacity;
					}),
			)
			.toBe('1');

		await context.close();
	});

	test('keeps pricing visible with reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		await page.locator('#pricing').scrollIntoViewIfNeeded();
		await expect(page.locator('.pricing-card').first()).toBeVisible({ timeout: 5000 });
		await expect(page.locator('.pricing-card')).toHaveCount(1);
		await expect(page.locator('.pricing-card').first()).toBeVisible();
		await expect
			.poll(async () =>
				page
					.locator('.pricing-card')
					.first()
					.evaluate((element) => {
						return window.getComputedStyle(element).opacity;
					}),
			)
			.toBe('1');
	});

	test('keeps hero content visible with reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		for (const selector of ['#hero-title', '.hero-prime__subtitle', '.hero-prime__actions']) {
			await expect
				.poll(async () =>
					page
						.locator(selector)
						.evaluate((element) => window.getComputedStyle(element).opacity),
				)
				.toBe('1');
		}
		await page.locator('#tipo-evento').scrollIntoViewIfNeeded();
		await page.locator('.vitrina__event[href="#cumpleanos"]').click();
		await expect(page.locator('.vitrina__event[href="#cumpleanos"]')).toHaveAttribute(
			'aria-current',
			'true',
		);
	});

	test('does not create horizontal overflow on narrow mobile', async ({ page }) => {
		await page.setViewportSize({ width: 360, height: 740 });
		await page.goto('/', { waitUntil: 'load' });

		const overflow = await page.evaluate(() => {
			return document.documentElement.scrollWidth - window.innerWidth;
		});

		expect(overflow).toBeLessThanOrEqual(1);
	});

	test('fits a 375 px viewport with the hero CTA and pricing cards in bounds', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto('/', { waitUntil: 'load' });

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(1);

		const heroCta = page.locator('[data-track-cta="whatsapp-hero"]');
		const heroBox = await heroCta.boundingBox();
		expect(heroBox).not.toBeNull();
		expect(heroBox!.x).toBeGreaterThanOrEqual(0);
		expect(heroBox!.x + heroBox!.width).toBeLessThanOrEqual(375);
		const clippedText = await heroCta.evaluate((cta) => cta.scrollWidth - cta.clientWidth);
		expect(clippedText).toBeLessThanOrEqual(1);

		await page.locator('#pricing').scrollIntoViewIfNeeded();
		// Measure against the root box so a classic desktop scrollbar does not skew the centering.
		const offsets = await page.locator('.pricing-card').evaluateAll((cards) => {
			const root = document.documentElement.getBoundingClientRect();
			return cards.map((card) => {
				const box = card.getBoundingClientRect();
				return Math.abs(box.left - root.left - (root.right - box.right));
			});
		});
		expect(offsets).toHaveLength(PACKAGE_CATALOG.length);
		for (const offset of offsets) expect(offset).toBeLessThanOrEqual(2);
	});

	test('keeps the testimonials rotator height stable across quotes', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto('/', { waitUntil: 'load' });
		await page.locator('#testimonios').scrollIntoViewIfNeeded();

		const heights = await page.locator('.testimonials__rotator').evaluate((rotator) => {
			const cards = [...rotator.querySelectorAll('.testimonials__card')];
			return cards.map((card) => {
				cards.forEach((other) =>
					other.classList.toggle('testimonials__card--active', other === card),
				);
				return Math.round(rotator.getBoundingClientRect().height);
			});
		});
		expect(heights.length).toBeGreaterThan(1);
		expect(new Set(heights).size).toBe(1);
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
		await expect(terms).toContainText('3 a 5 días hábiles');
		await expect(terms).toContainText(formatMxn(getExpressDelivery().price));
	});

	test('shows real social links and a full-width copyright row without repeating contact', async ({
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
		// On the landing the contact section carries WhatsApp, email and city; the footer does not repeat them.
		await expect(footer.locator('.footer-contact')).toHaveCount(0);
		await expect(page.locator('#contacto')).toContainText(footerData.contact!.email);

		const rowWidths = await footer.evaluate((element) => {
			const containers = element.querySelectorAll('.container');
			const bottom = element.querySelector('.footer-bottom');
			return {
				container: containers[0]?.getBoundingClientRect().width ?? 0,
				bottom: bottom?.getBoundingClientRect().width ?? 0,
			};
		});
		// The copyright row spans the same width as the link columns above it.
		expect(rowWidths.bottom).toBeGreaterThan(rowWidths.container * 0.9);
		await expect(footer.locator('.footer-link--cookie')).toHaveCSS('cursor', 'pointer');
	});

	test('labels every quote CTA by intent and tracks it', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 900 });
		await page.goto('/', { waitUntil: 'load' });

		const labels = await page
			.locator(
				'main [data-track-event="whatsapp_contact_clicked"]:not([data-track-cta="whatsapp-sticky"]):not([data-track-cta="footer_whatsapp"])',
			)
			.evaluateAll((links) => links.map((link) => link.getAttribute('data-track-label')));
		expect(labels.length).toBeGreaterThanOrEqual(5);
		expect(new Set(labels)).toEqual(
			new Set([
				'Quiero mi invitación',
				'Quiero una así',
				...PACKAGE_CATALOG.map((pkg) => `Quiero la ${pkg.name}`),
			]),
		);

		const heroCta = page.locator('#inicio [data-track-event="whatsapp_contact_clicked"]');
		await expect(heroCta).toHaveAttribute('data-track-cta', 'whatsapp-hero');
		await expect(heroCta).toHaveAttribute('data-track-section', 'hero');
		await expect(heroCta).toHaveAttribute(
			'data-campaign-code',
			buildCampaignCode('HERO', GENERAL_CODE),
		);
		await expect(heroCta).toHaveAttribute('data-promo-code', GENERAL_CODE);
		await expect(heroCta).toContainText('Quiero mi invitación');
	});

	test('shows the sticky WhatsApp bar after the hero and hides it over the contact form', async ({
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
		await expect(cta).toContainText('Quiero una así');
		expect(decodeWhatsAppText(await cta.getAttribute('href'))).toMatch(
			/Ref\. XV-[A-Z]+-BARRA$/,
		);

		await page.locator('#contacto .contact-whatsapp-card').scrollIntoViewIfNeeded();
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
		await page.locator('#consent-reject').evaluate((button) => (button as HTMLElement).click());
		await expect(page.locator('#consent-banner-bar')).toBeHidden();
		await expect(bar).toHaveClass(/sticky-cta--visible/);

		await page.setViewportSize({ width: 1280, height: 900 });
		await expect(bar).toBeHidden();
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

		const [cfgBox, rejBox, accBox] = await Promise.all([
			page.locator('#consent-open-preferences').boundingBox(),
			page.locator('#consent-reject').boundingBox(),
			page.locator('#consent-accept').boundingBox(),
		]);
		for (const box of [cfgBox, rejBox, accBox]) {
			expect(box).not.toBeNull();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}
		expect(Math.abs(cfgBox!.y - rejBox!.y)).toBeLessThanOrEqual(2);
		expect(Math.abs(rejBox!.y - accBox!.y)).toBeLessThanOrEqual(2);
		expect(cfgBox!.x + cfgBox!.width).toBeLessThanOrEqual(rejBox!.x);
		expect(rejBox!.x + rejBox!.width).toBeLessThanOrEqual(accBox!.x);
		expect(accBox!.x + accBox!.width).toBeLessThanOrEqual(375);

		// Aceptar is filled and Rechazar outlined, with the same size and type.
		expect(Math.abs(rejBox!.height - accBox!.height)).toBeLessThanOrEqual(1);
		const [rejStyle, accStyle] = await Promise.all(
			['#consent-reject', '#consent-accept'].map((selector) =>
				page.locator(selector).evaluate((button) => {
					const style = getComputedStyle(button);
					return {
						background: style.backgroundColor,
						type: [style.borderTopWidth, style.fontWeight, style.fontSize],
					};
				}),
			),
		);
		expect(rejStyle.type).toEqual(accStyle.type);
		expect(rejStyle.background).toBe('rgba(0, 0, 0, 0)');
		expect(accStyle.background).not.toBe('rgba(0, 0, 0, 0)');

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

		const [toggleBox, cancelBox, saveBox] = await Promise.all([
			page.locator('#consent-preferences-modal .consent-toggle').first().boundingBox(),
			page.locator('#consent-modal-cancel').boundingBox(),
			page.locator('#consent-modal-save').boundingBox(),
		]);
		for (const box of [toggleBox, cancelBox, saveBox]) {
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

		for (const selector of [
			'#consent-open-preferences',
			'#consent-reject',
			'#consent-accept',
		]) {
			const box = await page.locator(selector).boundingBox();
			expect(box).not.toBeNull();
			expect(box!.width).toBeGreaterThanOrEqual(44);
			expect(box!.height).toBeGreaterThanOrEqual(44);
		}
	});

	test('shows anonymous client testimonials with the privacy notice', async ({ page }) => {
		await page.goto('/', { waitUntil: 'load' });
		const section = page.locator('#testimonios');

		await expect(section.locator('.testimonials__card')).toHaveCount(
			CLIENT_TESTIMONIALS.length,
		);
		await expect(section.locator('.testimonials__card').first()).toContainText(
			CLIENT_TESTIMONIALS[0].text,
		);
		await expect(section.locator('.testimonials__footer').first()).toContainText(
			CLIENT_TESTIMONIALS[0].role,
		);
		await expect(section.locator('.testimonials__notice')).toHaveText(
			'Testimonios reales de clientes. Omitimos sus nombres por privacidad.',
		);
	});

	test('keeps section headings below the sticky header after anchor navigation', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/', { waitUntil: 'load' });

		await page.locator('[data-nav-mobile-toggle]').click();
		await page.locator('.mobile-nav-links__link', { hasText: 'PLANES' }).click();
		await sectionHeaderIsBelowStickyHeader(page, '.pricing-title');

		await page.goto('/#faq-section', { waitUntil: 'load' });
		await sectionHeaderIsBelowStickyHeader(page, '.faq-title');

		await page.goto('/#testimonios', { waitUntil: 'load' });
		await sectionHeaderIsBelowStickyHeader(page, '#testimonios h2');

		await page.goto('/#contacto', { waitUntil: 'load' });
		await sectionHeaderIsBelowStickyHeader(page, '.contact-title');

		await page.goto('/#nosotros', { waitUntil: 'load' });
		await sectionHeaderIsBelowStickyHeader(page, '#nosotros .contact-about__title');
	});
});

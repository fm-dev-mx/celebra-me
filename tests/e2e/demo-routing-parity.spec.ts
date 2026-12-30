import { expect, test, type Page } from '@playwright/test';
import { DEMO_INVITATIONS } from '@/invitations/demos';

test.describe('Demo Routing Parity', () => {
	for (const width of [390, 1440]) {
		test(`Brisa keeps six gallery photos and two independent venue cards @ ${width}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
			const response = await page.goto('/brisa?skipEnvelope=true');
			expect(response?.status()).toBe(200);
			await expect(page.locator('.gallery-grid [data-gallery-item]')).toHaveCount(6);
			await expect(page.locator('.demo-conversion')).toHaveCount(2);
			await expect(page.locator('.event-location__card')).toHaveCount(2);
			const mapLinks = await page
				.locator('.event-location__nav-button--directions')
				.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
			expect(mapLinks).toHaveLength(2);
			expect(new Set(mapLinks).size).toBe(2);
			const photos = await page
				.locator('.gallery-grid [data-gallery-item]')
				.evaluateAll((items) => items.map((item) => item.getAttribute('data-gallery-src')));
			expect(new Set(photos).size).toBe(6);
			const sections = await page
				.locator('.invitation-section-wrapper[data-section-kind]')
				.evaluateAll((items) =>
					items.map((item) => item.getAttribute('data-section-kind')),
				);
			expect(sections.slice(0, 5)).toEqual([
				'quote',
				'countdown',
				'interlude',
				'family',
				'interlude',
			]);
			await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/brisa$/);
		});
	}
	for (const viewport of [
		{ width: 375, height: 812 },
		{ width: 1024, height: 768 },
	]) {
		test(`quotes after the gallery and at the close, and moves to the next demo @ ${viewport.width}`, async ({
			page,
		}) => {
			await page.addInitScript(() => {
				// Keep the cookie banner closed: it would cover the panels.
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
			await page.setViewportSize(viewport);
			await page.goto('/celestial?skipEnvelope=true');
			const text = async (link: ReturnType<typeof page.locator>) =>
				new URL((await link.getAttribute('href')) ?? '').searchParams.get('text');
			const gallery = page.locator('.demo-conversion[data-placement="gallery"]');
			await gallery.scrollIntoViewIfNeeded();
			const quote = gallery.locator('.demo-conversion__primary');
			await expect(quote).toBeVisible();
			await expect(quote).toHaveAttribute('data-track-cta', 'demo_quote_gallery');
			expect(await text(quote)).toMatch(/Ref\. XV-CELESTIAL-GALERIA$/);

			const closing = page.locator('.demo-conversion[data-placement="closing"]');
			await closing.scrollIntoViewIfNeeded();
			expect(await text(closing.locator('.demo-conversion__primary'))).toMatch(
				/Ref\. XV-CELESTIAL-CIERRE$/,
			);
			await expect(closing.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute(
				'href',
				'/#xv',
			);
			const next = closing.locator('.demo-conversion__next');
			await expect(next).toContainText('Rosa encantada');
			await next.click();
			await expect(page).toHaveURL(/\/rose$/);
		});
	}
	test('lets a visitor try another opening of the demo and quotes it', async ({ page }) => {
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
		await page.goto('/serenata');
		const button = page.locator('.demo-entry-gate');
		const panel = page.getByRole('dialog', { name: 'Elija cómo se abre su invitación' });
		await expect(button).toHaveText('Ver otra entrada');
		expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);

		await button.click();
		await expect(panel).toBeVisible();
		// The first opening it shows is not the one on the page.
		const choice = panel.locator('[data-demo-entry-option]:visible');
		await expect(choice).toHaveCount(1);
		// Every opening of the demo is named in the menu, not only the one on screen.
		await expect(panel.locator('[data-showcase-to]:visible')).toHaveText([
			'Carta',
			'Estuche',
			'Revista',
		]);
		await expect(choice).toHaveAttribute('href', /entrada=estuche/);
		// The opening already on the page says so when the visitor reaches it.
		await panel.getByRole('button', { name: 'la que está viendo' }).click();
		await expect(choice).toHaveText('Seguir con esta entrada');
		await expect(panel.locator('.demo-entry-choice__description:visible')).toContainText(
			'Así abre ahora',
		);
		await panel.getByRole('button', { name: 'Portada de revista' }).click();
		await expect(choice).toHaveAttribute('href', /entrada=revista/);
		await page.keyboard.press('Escape');
		await expect(panel).toBeHidden();
		await expect(button).toBeFocused();

		await button.click();
		await expect(choice).toHaveAttribute('href', /entrada=estuche/);
		await choice.click();
		await expect(page).toHaveURL(/\/serenata\?entrada=estuche$/);
		await expect(page.locator('.envelope-wrapper')).toHaveAttribute(
			'data-variant',
			'jewel-case',
		);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/serenata$/);
		const quote = page.locator(
			'.demo-conversion[data-placement="closing"] .demo-conversion__primary',
		);
		const message = new URL((await quote.getAttribute('href')) ?? '').searchParams.get('text');
		expect(message).toContain('Estuche de joyas');
	});
	test('keeps the magazine ribbon within reach after its nudge', async ({ page }) => {
		await page.goto('/serenata?entrada=revista');
		const ribbon = page.locator('[data-editorial-open]');
		const magazine = page.locator('.editorial-cover-wrapper');
		await expect(magazine).toHaveClass(/is-idle-cue/);
		await expect(magazine).not.toHaveClass(/is-idle-cue/);
		expect((await ribbon.boundingBox())?.height).toBeGreaterThan(80);
	});

	test('keeps the original opening for an unknown value', async ({ page }) => {
		await page.goto('/serenata?entrada=xyz');
		await expect(page.locator('.envelope-wrapper')).toHaveAttribute(
			'data-variant',
			'filmed-letter',
		);
		await expect(page.locator('[data-demo-entry-tried]')).toHaveCount(0);
	});
	test('never offers nor applies another opening on a client invitation', async ({ page }) => {
		const read = async (query: string) => {
			const response = await page.goto(`/xv/renata${query}`);
			expect(response?.status()).toBe(200);
			await expect(page.locator('[data-demo-entry-open], #demo-entry-panel')).toHaveCount(0);
			await expect(page.locator('[data-demo-entry]')).toHaveCount(0);
			return page.locator('.envelope-wrapper').getAttribute('data-variant');
		};
		expect(await read('?entrada=estuche')).toBe(await read(''));
	});
	test('resolves Brisa and permanently redirects its retired URL with query parameters', async ({
		request,
	}) => {
		const legacy = await request.get(
			'/boda/demo-boda-jewelry-box-wedding?skipEnvelope=true&utm_source=shared',
			{ maxRedirects: 0 },
		);
		expect(legacy.status()).toBe(301);
		expect(legacy.headers().location).toBe('/brisa?skipEnvelope=true&utm_source=shared');
		const current = await request.get('/brisa?skipEnvelope=true');
		expect(current.status()).toBe(200);
		const html = await current.text();
		expect(html).toContain('event--demo-brisa');
		expect(html).toContain('canonical');
		expect(html).not.toContain('href="/boda/demo-boda-jewelry-box-wedding');
	});
	for (const demo of DEMO_INVITATIONS) {
		test(`moves the long ${demo.slug} URL to /${demo.routeSlug} with its query`, async ({
			request,
		}) => {
			const long = await request.get(
				`/${demo.eventType}/${demo.slug}?ref=wa&skipEnvelope=true`,
				{
					maxRedirects: 0,
				},
			);
			expect(long.status()).toBe(301);
			expect(long.headers().location).toBe(`/${demo.routeSlug}?ref=wa&skipEnvelope=true`);
			const short = await request.get(`/${demo.routeSlug}?ref=wa&skipEnvelope=true`, {
				maxRedirects: 0,
			});
			expect(short.status()).toBe(200);
		});
	}
	test('keeps an unknown invitation unavailable publicly', async ({ request }) => {
		const response = await request.get('/cumple/e2e-nonexistent-invitation');
		expect(response.status()).toBe(404);
		expect(response.headers()['cache-control']).toBe('no-store, private');
	});
	test('uses correctness-first caching for public content and private caching for invalid routes', async ({
		request,
	}) => {
		const publicResponse = await request.get('/xv/demo-xv-enchanted-rose?skipEnvelope=true');
		expect(publicResponse?.headers()['cache-control']).toBe(
			'public, max-age=0, s-maxage=0, must-revalidate',
		);

		const invalidResponse = await request.get('/not-an-event/demo-xv-enchanted-rose');
		expect(invalidResponse?.status()).toBe(404);
		expect(invalidResponse?.headers()['cache-control']).toBe('no-store, private');
	});

	test('renders a public demo event correctly without an inviteId', async ({ page }) => {
		// A demo event provides high-fidelity showcase without requiring personalization
		const response = await page.goto('/xv/demo-xv-enchanted-rose?skipEnvelope=true', {
			waitUntil: 'domcontentloaded',
		});
		expect(response?.ok()).toBeTruthy();

		// Reveal interaction belongs to envelope-reveal-interaction.spec.ts.
		await expect(page.locator('.event-theme-wrapper')).toHaveAttribute(
			'data-reveal-state',
			'revealed',
		);

		// Core sections should mount correctly
		await expect(page.locator('#inicio')).toBeVisible();
		await expect(page.locator('#family-section')).toBeVisible();

		// The RSVP component should mount (even if in a limited demo mode or hybrid access mode)
		const rsvpSection = page.locator('#rsvp');
		await expect(rsvpSection).toBeVisible();
	});

	test('degrades gracefully without redirecting when demo route is accessed with invalid inviteId', async ({
		page,
	}) => {
		// The route personalization layer must catch errors but NOT block demo routes
		const response = await page.goto('/xv/demo-xv-enchanted-rose?invite=invalid-demo-id', {
			waitUntil: 'domcontentloaded',
		});
		expect(response?.ok()).toBeTruthy();

		// Validate that the URL remains intact and standard fallback rendering occurs
		const url = page.url();
		expect(url).toContain('invite=invalid-demo-id');
		await expect(page.locator('.event-theme-wrapper')).toBeVisible();
	});

	test.describe('Retired showroom pages', () => {
		for (const [path, hash] of [
			['/demos/bautizo', '#bautizo'],
			['/demos/bautismo', '#bautizo'],
			['/demos/primera-comunion', '#primera-comunion'],
			['/demos/cumpleanos', '#cumpleanos'],
		]) {
			test(`${path} moves permanently to the landing showroom`, async ({ request }) => {
				const response = await request.get(path, { maxRedirects: 0 });
				expect(response.status()).toBe(301);
				expect(response.headers().location).toBe(`/${hash}`);
			});
		}
	});

	test.describe('Demos page and event pages', () => {
		test.beforeEach(async ({ page }) => {
			await page.addInitScript(() => {
				// Keep the cookie banner closed: it would cover the page.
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
			await page.setViewportSize({ width: 375, height: 812 });
		});

		test('/demos starts its only h1 below the fixed header @ 375', async ({ page }) => {
			await page.goto('/demos');
			const title = page.locator('h1');
			await expect(title).toHaveCount(1);
			await expect(title).toHaveText('¿Qué vas a celebrar?');
			const top = await title.evaluate((h1) => h1.getBoundingClientRect().top);
			const header = await page
				.locator('header')
				.first()
				.evaluate((element) => element.getBoundingClientRect().bottom);
			expect(top).toBeGreaterThanOrEqual(Math.max(70, header));
		});

		for (const { id, label, title, demos, quotes, extra } of [
			{
				id: 'xv',
				label: 'XV años',
				title: 'Invitación digital de XV años',
				demos: [
					'Estilo Serenata',
					'Estilo Celestial',
					'Estilo Western',
					'Estilo Rosa encantada',
					'Estilo Joyero',
				],
				quotes: 3,
				extra: ['how-it-works', 'party-day'],
			},
			{
				id: 'boda',
				label: 'boda',
				title: 'Invitaciones digitales para boda',
				demos: ['Brisa', 'Añil'],
				quotes: 1,
				extra: [],
			},
		]) {
			const path = `/demos/${id}`;
			const refOf = (href: string | null) =>
				/Ref\. (\S+)$/u.exec(new URL(href ?? '').searchParams.get('text') ?? '')?.[1];

			test(`${path} sells its event with every demo and its own Ref`, async ({ page }) => {
				const response = await page.goto(path);
				expect(response?.status()).toBe(200);
				await expect(page.locator('h1')).toHaveText([title]);
				await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
					'href',
					new RegExp(`${path}/?$`),
				);
				await expect(page.locator('#demos h3')).toHaveText(demos);
				await expect(page.locator('#testimonios blockquote')).toHaveCount(quotes);
				await expect(page.locator('#faq-section summary')).toHaveCount(3);

				const refs = await page
					.locator('.landing-sections-wrapper a[href*="wa.me"]')
					.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
				const prefix = id.toUpperCase();
				const found = refs.map(refOf);
				expect(found[0]).toBe(`${prefix}-PAGINA`);
				expect(found.at(-1)).toBe(`${prefix}-PAGINA`);
				const demoRefs = found.slice(1, 1 + demos.length);
				expect(new Set(demoRefs).size).toBe(demos.length);
				for (const ref of demoRefs)
					expect(ref).toMatch(new RegExp(`^${prefix}-[A-Z]+-PAGINA$`));

				// The figures of the page never mix with those of the landing.
				const sections = await page
					.locator('section[data-track-section]')
					.evaluateAll((all) => all.map((one) => one.getAttribute('data-track-section')));
				expect(sections).toEqual(
					['hero', 'demos', ...extra, 'testimonials', 'pricing', 'faq', 'contact'].map(
						(name) => `${id}-${name}`,
					),
				);
				await expect(page.locator('[data-track-package-view]')).toHaveAttribute(
					'data-source-area',
					`${id}-pricing`,
				);
				// The landing already publishes the questions schema.
				expect(await page.content()).not.toContain('FAQPage');

				const overflow = await page.evaluate(
					() =>
						document.documentElement.scrollWidth - document.documentElement.clientWidth,
				);
				expect(overflow).toBeLessThanOrEqual(0);
			});

			test(`the landing tab links to ${path}`, async ({ page }) => {
				await page.goto(`/#${id}`);
				const link = page.getByRole('link', { name: `Ver todo para ${label}` });
				await expect(link).toBeVisible();
				await expect(link).toHaveAttribute('href', path);
			});
		}

		test('/demos/boda brings the demos title below the header', async ({ page }) => {
			await page.goto('/demos/boda');
			await page.getByRole('link', { name: 'Ver demos', exact: true }).click();
			// The scroll is smooth: measure once it has moved and come to rest.
			let last = 0;
			await expect
				.poll(async () => {
					const before = last;
					last = await page.evaluate(() => window.scrollY);
					return last > 0 && last === before;
				})
				.toBe(true);
			const { title, header } = await page.evaluate(() => ({
				title: document.querySelector('#demos-title')!.getBoundingClientRect().top,
				header: document.querySelector('header')!.getBoundingClientRect().bottom,
			}));
			expect(title).toBeGreaterThanOrEqual(header);
			expect(title).toBeLessThan(header + 120);
		});

		test('the event pages work without JavaScript', async ({ browser, baseURL }) => {
			const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
			const page = await context.newPage();
			await page.goto('/demos/xv');
			await expect(page.getByLabel('Escribe el nombre de la quinceañera')).toBeHidden();
			await expect(page.locator('#inicio a.whatsapp-button')).toBeVisible();
			const quotes = page.locator('#demos a.whatsapp-button');
			await expect(quotes).toHaveCount(5);
			for (const quote of await quotes.all()) await expect(quote).toBeVisible();
			for (const cover of await page.locator('[data-style-screen]').all())
				expect((await cover.boundingBox())?.height ?? 0).toBeGreaterThan(300);
			await page.goto('/demos/boda');
			await expect(page.locator('#demos .event-demo__cta')).toHaveCount(2);
			await expect(page.locator('#demos .event-demo__cta').last()).toBeVisible();
			const question = page.locator('#faq-section details').first();
			await question.locator('summary').click();
			await expect(question).toHaveAttribute('open', '');
			await context.close();
		});
	});

	test.describe('Name screens of the XV page', () => {
		const PHONE = '5216680000000';

		/** Opens the page with the chat tab replaced by a list of the addresses it would open. */
		async function openPage(page: Page, consent = false) {
			await page.addInitScript((accepted) => {
				window.localStorage.setItem(
					'cm_consent',
					JSON.stringify({
						necessary: true,
						analytics: accepted,
						marketing: false,
						updatedAt: new Date().toISOString(),
					}),
				);
				const chats: string[] = [];
				Object.assign(window, { chats });
				window.open = (url) => {
					chats.push(String(url));
					return null;
				};
			}, consent);
			await page.route('**/api/whatsapp?as=json', (route) =>
				route.fulfill({ json: { phone: PHONE } }),
			);
			await page.goto('/demos/xv');
		}
		const lastChat = (page: Page) =>
			page.evaluate(() => {
				const url = new URL((window as unknown as { chats: string[] }).chats.at(-1) ?? '');
				return { host: url.host, text: url.searchParams.get('text') ?? '' };
			});
		const field = (page: Page) => page.getByLabel('Escribe el nombre de la quinceañera');
		const envelope = (page: Page) => page.locator('[data-envelope]');

		for (const width of [375, 1440]) {
			test(`a typed name reaches the letter, every style and only the chat @ ${width}`, async ({
				page,
			}) => {
				const name = 'María Fernanda';
				const leaks: string[] = [];
				page.on('request', (request) => {
					const sent = `${request.url()} ${request.postData() ?? ''}`;
					if (
						/fernanda/iu.test(
							decodeURIComponent(sent.replace(/%(?![\da-f]{2})/giu, '')),
						)
					)
						leaks.push(request.url());
				});
				await page.setViewportSize({ width, height: 850 });
				await openPage(page, true);

				await field(page).fill(name);
				await field(page).press('Enter');
				await expect(envelope(page)).toHaveAttribute('data-state', 'open', {
					timeout: 15_000,
				});
				const written = page.locator('[data-letter-name]');
				await expect(written).toHaveText(name);
				const fits = await written.evaluate((element) => {
					const range = document.createRange();
					range.selectNodeContents(element);
					const text = range.getBoundingClientRect();
					const sheet = element.parentElement!.getBoundingClientRect();
					return text.left >= sheet.left && text.right <= sheet.right;
				});
				expect(fits).toBe(true);

				await page.locator('#inicio a.whatsapp-button').click();
				const cover = await lastChat(page);
				expect(cover.host).toBe('wa.me');
				expect(cover.text).toMatch(/ a nombre de María Fernanda\. Ref\. XV-PAGINA/u);

				await page.getByRole('link', { name: 'Verlo en cinco estilos' }).click();
				const styles = page.locator('[data-style]');
				await expect(
					page.getByLabel('Nombre de la quinceañera', { exact: true }),
				).toHaveValue(name);
				for (const [index, demo] of [
					'Serenata',
					'Celestial',
					'Western',
					'Rosa encantada',
					'Joyero',
				].entries()) {
					await page.getByRole('button', { name: demo, exact: true }).click();
					await expect(styles.nth(index)).toHaveClass(/is-current/u);
					await expect(
						page.getByRole('link', { name: `Ver la demo ${demo}` }),
					).toHaveAttribute('href', /^\/[a-z-]+/u);
				}
				await expect(page.locator('[data-style].is-leaving')).toHaveCount(0);
				await styles.nth(4).locator('a.whatsapp-button').click();
				const style = await lastChat(page);
				expect(style.text).toContain('Joyero');
				expect(style.text).toMatch(/ a nombre de María Fernanda\. Ref\. XV-[A-Z]+-PAGINA/u);

				// The buttons of the sections below carry it too.
				for (const section of ['#pricing', '#contacto']) {
					await page.locator(`${section} a.whatsapp-button`).first().click();
					expect((await lastChat(page)).text).toContain(' a nombre de María Fernanda');
				}

				expect(leaks).toEqual([]);
				expect(page.url()).not.toMatch(/fernanda/iu);
				const links = await page
					.locator('a[href]')
					.evaluateAll((all) => all.map((link) => link.getAttribute('href')).join(' '));
				expect(decodeURIComponent(links)).not.toMatch(/fernanda/iu);
				const overflow = await page.evaluate(
					() =>
						document.documentElement.scrollWidth - document.documentElement.clientWidth,
				);
				expect(overflow).toBeLessThanOrEqual(0);

				// With the film on, "Otro nombre" still leaves the visitor typing in the field.
				await page.getByRole('button', { name: 'Otro nombre' }).press('Enter');
				await expect(field(page)).toBeFocused();
				await page.keyboard.type('Zoe');
				await expect(field(page)).toHaveValue('Zoe');
			});
		}

		test('a name typed without opening the envelope goes on to the styles and the chat', async ({
			page,
		}) => {
			await openPage(page);
			await field(page).pressSequentially('Ana Sofía');
			await page.getByRole('link', { name: 'Ver los cinco estilos' }).click();
			await expect(envelope(page)).toHaveAttribute('data-state', 'closed');
			await expect(page.locator('[data-style-written]')).toHaveText(
				Array(5).fill('Ana Sofía'),
			);
			await expect(page.getByLabel('Nombre de la quinceañera', { exact: true })).toHaveValue(
				'Ana Sofía',
			);
			await expect
				.poll(async () => {
					await page.locator('#contacto a.whatsapp-button').click();
					return (await lastChat(page)).text;
				})
				.toContain(' a nombre de Ana Sofía');
			await page.reload();
			await expect(field(page)).toHaveValue('Ana Sofía');
		});

		test('the name is still there after visiting a demo', async ({ page }) => {
			await openPage(page);
			await field(page).fill('Regina');
			await field(page).press('Enter');
			await page.goto('/demos/boda');
			await page.goBack();
			await expect(field(page)).toHaveValue('Regina');
			await expect(page.locator('[data-style-written]').first()).toHaveText('Regina');
			await expect
				.poll(async () => {
					await page.locator('#contacto a.whatsapp-button').click();
					return (await lastChat(page)).text;
				})
				.toContain(' a nombre de Regina');
		});

		for (const width of [320, 390, 1440]) {
			test(`the longest name fits on every cover @ ${width}`, async ({ page }) => {
				await page.emulateMedia({ reducedMotion: 'reduce' });
				await page.setViewportSize({ width, height: 844 });
				await openPage(page);
				await page
					.getByLabel('Nombre de la quinceañera', { exact: true })
					.fill('María Guadalupe Isabella');
				for (let index = 0; index < 5; index += 1) {
					await page.locator('[data-style-pick]').nth(index).click();
					const fits = await page.locator('[data-style].is-current').evaluate((style) => {
						const range = document.createRange();
						range.selectNodeContents(style.querySelector('[data-style-written]')!);
						const text = range.getBoundingClientRect();
						const screen = style
							.querySelector('[data-style-screen]')!
							.getBoundingClientRect();
						return (
							range.getClientRects().length === 1 &&
							text.left >= screen.left &&
							text.right <= screen.right
						);
					});
					expect(fits).toBe(true);
				}
			});
		}

		for (const height of [664, 780]) {
			for (const notice of [true, false]) {
				test(`both buttons of every style are in reach, notice ${notice ? 'open' : 'answered'} @ 390x${height}`, async ({
					page,
				}) => {
					await page.setViewportSize({ width: 390, height });
					await page.emulateMedia({ reducedMotion: 'reduce' });
					if (notice) await page.goto('/demos/xv');
					else await openPage(page);
					const bar = page.locator('#consent-banner-bar');
					await (notice ? expect(bar).toBeVisible() : expect(bar).toBeHidden());
					await field(page).fill('María Guadalupe Isabella');

					const picks = page.locator('[data-style-pick]');
					await expect(picks).toHaveCount(5);
					for (let index = 0; index < 5; index += 1) {
						// A click of Playwright may scroll; the page is put back before looking.
						await picks.nth(index).click();
						const current = page.locator('[data-style].is-current');
						await expect(picks.nth(index)).toHaveAttribute('aria-pressed', 'true');
						await page.evaluate(() =>
							document
								.querySelector('#demos')!
								.scrollIntoView({ behavior: 'instant' }),
						);
						const free = await current
							.locator('.event-style__actions a')
							.evaluateAll((links) =>
								links.map((link) => {
									const { left, top, width, height } =
										link.getBoundingClientRect();
									return [0.05, 0.5, 0.95].every((share) =>
										link.contains(
											document.elementFromPoint(
												left + width / 2,
												top + height * share,
											),
										),
									);
								}),
							);
						expect(free).toEqual([true, true]);
						// The faces are in the upper half of every cover, and the field covers its foot.
						const name = (await current.locator('[data-style-written]').boundingBox())!;
						const cover = (await current.locator('[data-style-screen]').boundingBox())!;
						const label = (await page.locator('.event-styles__field').boundingBox())!;
						expect(name.y).toBeGreaterThan(cover.y + cover.height / 2);
						expect(name.y + name.height).toBeLessThanOrEqual(label.y);
					}
				});
			}
		}

		test('the arrows beside the phone go around the five styles', async ({ page }) => {
			await openPage(page);
			const current = page.locator('[data-style].is-current');
			await page.getByRole('button', { name: 'Estilo anterior' }).click();
			await expect(current).toHaveAttribute('data-style-name', 'Joyero');
			await page.getByRole('button', { name: 'Estilo siguiente' }).click();
			await expect(current).toHaveAttribute('data-style-name', 'Serenata');
		});

		test('the sticky bar waits until the styles are behind', async ({ page }) => {
			await page.setViewportSize({ width: 390, height: 844 });
			await openPage(page);
			const bar = page.locator('[data-sticky-cta]');
			await page.evaluate(() =>
				document.querySelector('#demos')!.scrollIntoView({ behavior: 'instant' }),
			);
			await expect(bar).not.toHaveClass(/sticky-cta--visible/u);
			await page.evaluate(() =>
				document.querySelector('#pricing')!.scrollIntoView({ behavior: 'instant' }),
			);
			await expect(bar).toHaveClass(/sticky-cta--visible/u);
			await expect(bar.locator('a')).toHaveAttribute('href', /XV-PAGINA$/u);
		});

		test('the five thumbnails fit on a 320 px phone', async ({ page }) => {
			await page.setViewportSize({ width: 320, height: 640 });
			await openPage(page);
			const edges = await page.locator('[data-style-pick]').evaluateAll((picks) =>
				picks.map((pick) => {
					const { left, right, width } = pick.getBoundingClientRect();
					return { inside: left >= 0 && right <= window.innerWidth, width };
				}),
			);
			expect(edges).toHaveLength(5);
			for (const { inside, width } of edges) {
				expect(inside).toBe(true);
				expect(width).toBeGreaterThanOrEqual(44);
			}
		});

		test('without motion the previous style never takes the focus', async ({ page }) => {
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await openPage(page);
			await page.getByRole('button', { name: 'Celestial', exact: true }).click();
			await expect(page.locator('[data-style].is-current')).toHaveAttribute(
				'data-style-name',
				'Celestial',
			);
			await expect(page.locator('[data-style]').first()).toBeHidden();
		});

		test('an empty field shows the sample, and markup stays text', async ({ page }) => {
			await page.emulateMedia({ reducedMotion: 'reduce' });
			const films: string[] = [];
			page.on('request', (request) => {
				if (/\.(?:webm|mp4)$/u.test(request.url())) films.push(request.url());
			});
			await openPage(page);

			await field(page).focus();
			await page.keyboard.press('Tab');
			await page.keyboard.press('Enter');
			await expect(envelope(page)).toHaveAttribute('data-state', 'open');
			await expect(page.locator('[data-letter]')).toBeFocused();
			await expect(page.locator('[data-letter-name]')).toHaveText('Sofía');
			// The same sample on every cover.
			await expect(page.locator('[data-style-written]')).toHaveText(Array(5).fill('Sofía'));
			// Without a name the plain link opens, untouched.
			await expect(page.locator('#inicio a.whatsapp-button')).toHaveAttribute(
				'href',
				/XV-PAGINA$/u,
			);

			await page.getByRole('button', { name: 'Otro nombre' }).click();
			await expect(field(page)).toBeFocused();
			await field(page).fill('<b>Ana</b>');
			await field(page).press('Enter');
			await expect(page.locator('[data-letter-name]')).toHaveText('<b>Ana</b>');
			await expect(page.locator('[data-letter-name] b')).toHaveCount(0);
			expect(films).toEqual([]);
		});

		test('arrow keys and the name of the second screen drive the styles', async ({ page }) => {
			await openPage(page);
			await page.locator('#demos').scrollIntoViewIfNeeded();
			await page.evaluate(() =>
				document.querySelector('#demos')!.scrollIntoView({ behavior: 'instant' }),
			);
			const current = page.locator('[data-style].is-current');
			await page.keyboard.press('ArrowRight');
			await expect(current).toHaveAttribute('data-style-name', 'Celestial');
			await expect(page.locator('[data-style-status]')).toHaveText('Estilo Celestial');
			await page.keyboard.press('ArrowLeft');
			await page.keyboard.press('ArrowLeft');
			await expect(current).toHaveAttribute('data-style-name', 'Joyero');

			const name = page.getByLabel('Nombre de la quinceañera', { exact: true });
			await name.fill('Regina');
			await name.press('ArrowLeft');
			await expect(current).toHaveAttribute('data-style-name', 'Joyero');
			await name.press('Enter');
			await current.locator('a.whatsapp-button').click();
			expect((await lastChat(page)).text).toContain(' a nombre de Regina. Ref. ');
			await expect(page.locator('[data-letter-name]')).toHaveText('Regina');
		});
	});

	test.describe('Showroom – event type without demos', () => {
		test('baby shower lands on the landing event selector', async ({ page }) => {
			await page.goto('/demos/baby-shower', { waitUntil: 'domcontentloaded' });
			expect(new URL(page.url()).pathname).toBe('/');
			expect(new URL(page.url()).hash).toBe('#tipo-evento');
		});
	});
});

// Expected opening sequence per demo. The communion demo keeps the pass right after the quote; the
// redesigned baptism demo opens with the verse interlude and keeps its pass beside the reply.
const OPENING_SEQUENCE: Record<string, string[]> = {
	'/bautizo/demo-bautizo-angelic-presence': ['quote', 'interlude', 'countdown'],
	'/primera-comunion/demo-primera-comunion-angelic-presence': [
		'quote',
		'personalized-access',
		'interlude',
	],
};

for (const [route, expected] of Object.entries(OPENING_SEQUENCE)) {
	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 1440, height: 900 },
	]) {
		test(`opening sequence follows the demo layout: ${route} @ ${viewport.width}`, async ({
			page,
		}) => {
			await page.setViewportSize(viewport);
			const response = await page.goto(`${route}?skipEnvelope=true&animations=off`);
			expect(response?.status()).toBe(200);
			const sections = page.locator(
				'.event-theme-wrapper .invitation-section-wrapper[data-section-kind]',
			);
			for (const [index, kind] of expected.entries()) {
				await expect(sections.nth(index)).toHaveAttribute('data-section-kind', kind);
			}
		});
	}
}

import { test, expect } from '@playwright/test';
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
		await expect(panel.locator('[aria-current="true"]')).toContainText('Sobre con foto');
		await page.keyboard.press('Escape');
		await expect(panel).toBeHidden();
		await expect(button).toBeFocused();

		await button.click();
		await panel.getByRole('link', { name: 'Estuche de joyas' }).click();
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
	test('keeps the original opening for an unknown value', async ({ page }) => {
		await page.goto('/serenata?entrada=xyz');
		await expect(page.locator('.envelope-wrapper')).toHaveAttribute(
			'data-variant',
			'night-envelope',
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

		for (const { id, label, demos, quotes } of [
			{
				id: 'xv',
				label: 'XV años',
				demos: ['Serenata', 'Celestial', 'Joyero', 'Western', 'Rosa encantada'],
				quotes: 3,
			},
			{ id: 'boda', label: 'boda', demos: ['Brisa', 'Añil'], quotes: 1 },
		]) {
			const path = `/demos/${id}`;
			const refOf = (href: string | null) =>
				/Ref\. (\S+)$/u.exec(new URL(href ?? '').searchParams.get('text') ?? '')?.[1];

			test(`${path} sells its event with every demo and its own Ref`, async ({ page }) => {
				const response = await page.goto(path);
				expect(response?.status()).toBe(200);
				await expect(page.locator('h1')).toHaveText([
					`Invitaciones digitales para ${label}`,
				]);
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
					['hero', 'demos', 'testimonials', 'pricing', 'faq', 'contact'].map(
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

			test(`${path} brings the demos title below the header`, async ({ page }) => {
				await page.goto(path);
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

			test(`the landing tab links to ${path}`, async ({ page }) => {
				await page.goto(`/#${id}`);
				const link = page.getByRole('link', { name: `Ver todo para ${label}` });
				await expect(link).toBeVisible();
				await expect(link).toHaveAttribute('href', path);
			});
		}

		test('the event pages work without JavaScript', async ({ browser, baseURL }) => {
			const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
			const page = await context.newPage();
			await page.goto('/demos/xv');
			await expect(page.locator('#demos .event-demo__cta')).toHaveCount(5);
			await expect(page.locator('#demos .event-demo__cta').last()).toBeVisible();
			const question = page.locator('#faq-section details').first();
			await question.locator('summary').click();
			await expect(question).toHaveAttribute('open', '');
			await context.close();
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

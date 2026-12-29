import sharp from 'sharp';
import { test, expect } from '@playwright/test';
import { auditCriticalLayout } from './harness/critical-layout-audit';
import {
	prepareCompletePage,
	captureCompletePage,
	assertCompletePageImage,
	assertNoOperationalTooling,
	initializeVisualCapture,
	waitForVisualHydration,
} from './harness/complete-page-capture';
import { waitForSettledAnimations } from './harness/settled-animations';

test('visual capture initializes audit mode before application scripts', async ({ page }) => {
	await initializeVisualCapture(page);
	await page.goto('data:text/html,<html><body>capture fixture</body></html>');
	expect(
		await page.evaluate(() => ({
			mode: Reflect.get(window, '__celebraScreenshotMode'),
		})),
	).toEqual({ mode: 'audit' });
});

test('complete-page capture waits for deferred island hydration', async ({ page }) => {
	await page.setContent(
		'<astro-island ssr style="display:block"><section data-section-id="rsvp"><button style="opacity:0">Confirmar</button></section></astro-island>',
	);
	await page.evaluate(() => {
		setTimeout(() => {
			const button = document.querySelector('button');
			if (button) button.style.opacity = '1';
			document.querySelector('astro-island')?.removeAttribute('ssr');
		}, 350);
	});
	await prepareCompletePage(page);
	await expect(page.locator('button')).toHaveCSS('opacity', '1');
});

test('complete-page preparation pins accepted gallery framing and settles gift frames', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const image =
		'data:image/svg+xml,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="390" height="300"><rect width="390" height="300" fill="red"/></svg>',
		);
	await page.setContent(
		'<style>body{margin:0}.gallery-grid{display:flex;overflow-x:auto;width:390px;scroll-snap-type:x mandatory}' +
			'img{flex:none;scroll-snap-align:start}.gift-card{height:900px;border:1px solid red;transition:border-color 30s}</style>' +
			'<section data-section-id="gallery"><div class="gallery-grid">' +
			Array.from({ length: 3 }, () => `<img width="390" height="300" src="${image}">`).join(
				'',
			) +
			'</div></section><section data-section-id="gifts"><div class="gift-card">Regalos</div></section>',
	);
	await page.evaluate(() => {
		const card = document.querySelector<HTMLElement>('.gift-card')!;
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) {
				card.style.borderColor = 'rgb(0, 128, 0)';
				observer.disconnect();
			}
		});
		observer.observe(card);
	});
	await prepareCompletePage(page, { galleryScrollLeft: 146 });
	expect(await page.locator('.gallery-grid').evaluate((rail) => rail.scrollLeft)).toBe(146);
	await page.screenshot({ fullPage: true, animations: 'disabled' });
	expect(await page.locator('.gallery-grid').evaluate((rail) => rail.scrollLeft)).toBe(146);
	await expect(page.locator('.gift-card')).toHaveCSS('border-top-color', 'rgb(0, 128, 0)');
	expect(await page.evaluate(() => scrollY)).toBe(0);
});

for (const variant of ['editorial-press-pass', 'formal-register']) {
	test('RSVP capture remains stable after hydration: ' + variant, async ({ page }) => {
		await initializeVisualCapture(page);
		await page.setViewportSize({ width: 390, height: 844 });
		const images: Buffer[] = [];
		for (const delay of [0, 700]) {
			await page.goto(
				'/test/variant?section=rsvp&variant=' + variant + '&preset=jewelry-box',
			);
			await prepareCompletePage(page);
			// The second capture is late on purpose: late hydration must not change it.
			await page.waitForTimeout(delay);
			images.push(await page.locator('#rsvp').screenshot({ animations: 'disabled' }));
		}
		expect(images[1].equals(images[0])).toBe(true);
	});
}

for (const slug of ['romina-rios-chaparro', 'valentina-hernandez']) {
	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 414, height: 896 },
		{ width: 1440, height: 900 },
	]) {
		test(slug + ' readable cover at ' + viewport.width, async ({ page }) => {
			await page.setViewportSize(viewport);
			const response = await page.goto(
				'/xv/' + slug + '?skipEnvelope=true&screenshot=true&animations=off',
			);
			expect(response?.status()).toBe(200);
			await expect(page.locator('.invitation-hero__title')).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await waitForSettledAnimations(page);
			expect(await page.locator('body').evaluate(auditCriticalLayout)).toEqual([]);
			const play = page.locator('.music-player__button--play');
			if (await play.count()) {
				const box = await play.boundingBox();
				expect(box?.width).toBeGreaterThanOrEqual(44);
				expect(box?.height).toBeGreaterThanOrEqual(44);
			}
		});
	}
}

// Premiere-floral standard hero with a portrait: the mobile composition guarded on a retired
// invitation. The synthetic harness reproduces the same preset, variant and portrait.
for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 414, height: 896 },
]) {
	test(
		'premiere-floral standard hero keeps mobile text spacing and contrast at ' + viewport.width,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			const response = await page.goto(
				'/test/variant?section=hero&variant=standard&preset=premiere-floral',
			);
			expect(response?.ok()).toBe(true);
			await expect(page.locator('.invitation-hero__title')).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await waitForVisualHydration(page);
			expect(await page.locator('body').evaluate(auditCriticalLayout)).toEqual([]);
			const textSpacing = await page.locator('.invitation-hero__title').evaluate((title) => {
				const style = getComputedStyle(title);
				const context = document.createElement('canvas').getContext('2d')!;
				context.font = [
					style.fontStyle,
					style.fontWeight,
					style.fontSize,
					style.fontFamily,
				].join(' ');
				const metrics = context.measureText((title.textContent ?? '').toUpperCase());
				return {
					lineHeight: parseFloat(style.lineHeight),
					inkHeight: metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent,
				};
			});
			expect(textSpacing.lineHeight).toBeGreaterThan(textSpacing.inkHeight);
			const ratios = await page
				.locator('.invitation-hero__details p')
				.evaluateAll((elements) => {
					const luminance = (color: string): number => {
						const channels = color
							.match(/[\d.]+/g)!
							.slice(0, 3)
							.map(Number)
							.map((value) => {
								const c = value / 255;
								return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
							});
						return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
					};
					return elements.map((element) => {
						const foreground = luminance(getComputedStyle(element).color);
						const background = luminance(
							getComputedStyle(element.parentElement!).backgroundColor,
						);
						return (
							(Math.max(foreground, background) + 0.05) /
							(Math.min(foreground, background) + 0.05)
						);
					});
				});
			expect(ratios.length).toBeGreaterThan(0);
			for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(4.5);
		},
	);
}

test('complete-page capture reaches the footer in a body scroll container', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.setContent(
		'<style>html,body{margin:0;height:100%;overflow:hidden}body{overflow-y:auto}section{height:1800px;background:#123}footer{height:120px;background:#c23}</style><section data-section-id="hero">Inicio</section><footer>Fin</footer><footer hidden>No disponible</footer>',
	);
	const truncated = await page.screenshot();
	await prepareCompletePage(page);
	await expect(assertCompletePageImage(page, truncated)).rejects.toThrow('Truncated');
	const image = await captureCompletePage(page);
	const metadata = await sharp(image).metadata();
	const footerPixel = await sharp(image)
		.extract({ left: 195, top: metadata.height! - 20, width: 1, height: 1 })
		.removeAlpha()
		.raw()
		.toBuffer();
	expect([...footerPixel]).toEqual([204, 34, 51]);
});

test('geometry detects clipped text and title/details overlap across stacking levels', async ({
	page,
}) => {
	await page.setContent(
		'<section class="invitation-hero" style="position:relative;width:160px;overflow:hidden"><div class="invitation-hero__title-wrapper"><h1 class="invitation-hero__title" style="white-space:nowrap">María José Hernández Almaguer</h1></div><div class="invitation-hero__details" style="position:absolute;top:20px;z-index:10">Fecha y lugar</div></section>',
	);
	const issues = await page.locator('body').evaluate(auditCriticalLayout);
	expect(issues).toContain('Critical name exceeds its content area');
	expect(issues).toContain('Critical name clipped by ancestor');
	expect(issues).toContain('Title/details overlap');
});

test('operational tooling fails capture validation without hiding product controls', async ({
	page,
}) => {
	await page.setContent(
		'<astro-dev-toolbar style="display:block;width:100px;height:30px">Tools</astro-dev-toolbar><button class="music-player__button--play">Música</button><footer>Fin</footer>',
	);
	await expect(assertNoOperationalTooling(page)).rejects.toThrow('Visible operational tooling');
	await prepareCompletePage(page);
	await expect(page.locator('.music-player__button--play')).toBeVisible();
	await assertNoOperationalTooling(page);
});

for (const variant of ['split-cover', 'editorial-cover', 'standard']) {
	for (const viewport of [
		{ width: 390, height: 844 },
		{ width: 414, height: 896 },
		{ width: 1440, height: 900 },
	]) {
		test('long accented name: ' + variant + ' at ' + viewport.width, async ({ page }) => {
			await page.setViewportSize(viewport);
			await page.emulateMedia({ reducedMotion: 'reduce' });
			await page.goto(
				'/test/variant?section=hero&variant=' +
					variant +
					'&preset=premiere-floral&longContent=1',
			);
			await page.evaluate(() => document.fonts.ready);
			await waitForVisualHydration(page);
			await expect(page.locator('.invitation-hero__title')).toBeVisible();
			await expect(page.locator('.invitation-hero__title')).toContainText(/maría/i);
			await expect(page.locator('.invitation-hero__title')).toHaveCSS(
				'box-sizing',
				'border-box',
			);
			expect(await page.locator('body').evaluate(auditCriticalLayout)).toEqual([]);
		});
	}
}

test('complete-page capture settles a growing footer before measuring the image', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.setContent(
		'<style>body{margin:0}section{height:1800px}footer{height:120px;background:#c23}</style><section data-section-id="hero">Inicio</section><footer>Fin</footer>',
	);
	await prepareCompletePage(page);
	await page.locator('footer').evaluate((footer) =>
		footer.animate([{ height: '120px' }, { height: '240px' }], {
			duration: 30000,
			fill: 'forwards',
		}),
	);
	const image = await captureCompletePage(page);
	expect((await sharp(image).metadata()).height).toBe(2040);
	const footerPixel = await sharp(image)
		.extract({ left: 195, top: 2020, width: 1, height: 1 })
		.removeAlpha()
		.raw()
		.toBuffer();
	expect([...footerPixel]).toEqual([204, 34, 51]);
});

test('complete-page capture rejects a document that keeps growing during capture', async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.setContent('<style>body{margin:0}footer{height:1800px}</style><footer>Fin</footer>');
	const screenshot = page.screenshot.bind(page);
	page.screenshot = async (options) => {
		const image = await screenshot(options);
		await page.locator('footer').evaluate((footer) => {
			footer.style.height = footer.getBoundingClientRect().height + 100 + 'px';
		});
		return image;
	};
	await expect(captureCompletePage(page)).rejects.toThrow('Page capture did not stabilize');
});

for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 414, height: 896 },
	{ width: 1440, height: 900 },
]) {
	test(
		'complete-page capture reveals every image in a gallery taller than the viewport at ' +
			viewport.width,
		async ({ page }) => {
			await page.setViewportSize(viewport);
			const src =
				'data:image/svg+xml,' +
				encodeURIComponent(
					`<svg xmlns="http://www.w3.org/2000/svg" width="${viewport.width}" height="300"><rect width="${viewport.width}" height="300" fill="#cc2233"/></svg>`,
				);
			await page.setContent(
				'<style>body{margin:0}img{display:block;opacity:0}</style><section data-section-id="gallery">' +
					Array.from(
						{ length: 8 },
						() =>
							`<img width="${viewport.width}" height="300" loading="lazy" decoding="async" src="` +
							src +
							'">',
					).join('') +
					'</section><footer>Fin</footer>',
			);
			await page.evaluate(() => {
				const observer = new IntersectionObserver(
					(entries) => {
						for (const entry of entries)
							if (entry.isIntersecting) {
								(entry.target as HTMLElement).style.opacity = '1';
								observer.unobserve(entry.target);
							}
					},
					{ threshold: 0.1 },
				);
				document.querySelectorAll('img').forEach((image) => observer.observe(image));
			});
			await prepareCompletePage(page);
			const image = await captureCompletePage(page);
			for (let index = 0; index < 8; index++) {
				const pixel = await sharp(image)
					.extract({
						left: Math.floor(viewport.width / 2),
						top: index * 300 + 150,
						width: 1,
						height: 1,
					})
					.removeAlpha()
					.raw()
					.toBuffer();
				expect([...pixel], 'Gallery image ' + index + ' must be painted').toEqual([
					204, 34, 51,
				]);
			}
		},
	);
}

for (const route of ['/brisa', '/jardin-de-luz']) {
	for (const width of [375, 1280]) {
		for (const reducedMotion of ['no-preference', 'reduce'] as const) {
			test(`demo footer keeps keyboard focus in view: ${route}, ${width}, ${reducedMotion}`, async ({
				page,
			}) => {
				await page.setViewportSize({ width, height: 800 });
				await page.emulateMedia({ reducedMotion });
				await page.goto(`${route}?skipEnvelope=true`);
				await expect(page.locator('[data-reveal-state]')).toHaveAttribute(
					'data-reveal-state',
					'revealed',
				);
				const footer = page.locator('.invitation-footer');
				await expect(footer).toHaveAttribute('data-footer-reveal', 'held');
				const confirm = footer.locator('[data-footer-reply-confirm]');
				await expect(footer.locator('[data-footer-reply]')).not.toHaveAttribute(
					'hidden',
					'',
				);
				await expect(page.locator('html')).toHaveCSS(
					'scroll-behavior',
					reducedMotion === 'reduce' ? 'auto' : 'smooth',
				);
				// Start at the preceding real control, then enter the held footer with Tab.
				await confirm.evaluate((element) => {
					const controls = [
						...document.querySelectorAll<HTMLElement>(
							'a[href], button, input, select, textarea',
						),
					];
					const previous = controls
						.slice(0, controls.indexOf(element as HTMLElement))
						.reverse()
						.find(
							(control) =>
								control.tabIndex >= 0 &&
								!control.matches(':disabled') &&
								control.getClientRects().length > 0 &&
								getComputedStyle(control).visibility !== 'hidden',
						);
					if (!previous) throw new Error('No preceding keyboard control');
					previous.focus();
				});
				await page.keyboard.press('Tab');
				await expect(confirm).toBeFocused();
				await expect(footer).toHaveAttribute('data-footer-reveal', 'open');
				// Wait past the existing glide: it must not later move focus off screen.
				await page.waitForTimeout(1100);
				await expect(confirm).toBeInViewport({ ratio: 1 });
				if (reducedMotion === 'reduce') {
					await expect(page.locator('.footer-pull')).toHaveCount(0);
					await expect(footer.locator(':scope > [data-footer-reply]')).toHaveCSS(
						'animation-name',
						'none',
					);
				}
			});
		}
	}
}

for (const check of [
	{
		name: 'demo brisa standard countdown',
		url: '/brisa?skipEnvelope=true&screenshot=true&animations=off',
		checkNumericClippingAt390: true,
	},
	{
		name: 'jewelry-box standard countdown preset',
		url: '/test/variant?section=countdown&variant=standard&preset=jewelry-box',
		checkNumericClippingAt390: false,
	},
] as const) {
	for (const width of [360, 375, 390, 1280] as const) {
		test(`${check.name} keeps seconds unclipped and segments separated at ${width}px`, async ({
			page,
		}) => {
			await initializeVisualCapture(page);
			await page.setViewportSize({ width, height: 844 });
			await page.goto(check.url, { waitUntil: 'load' });
			await page.evaluate(() => document.fonts.ready);

			const timer = page.locator('.countdown__timer').first();
			await expect(timer).toBeVisible();
			await expect(timer).not.toHaveAttribute('hidden', '');

			const geometry = await timer.evaluate((timerElement) => {
				const rangeRect = (element: Element | null) => {
					if (!element) return null;
					const textNode = element.firstChild;
					if (!textNode) return element.getBoundingClientRect();
					const range = document.createRange();
					range.selectNodeContents(textNode);
					return range.getBoundingClientRect();
				};

				const segments = [
					...timerElement.querySelectorAll<HTMLElement>('.countdown__segment'),
				].map((segment) => {
					const segmentRect = segment.getBoundingClientRect();
					const value = segment.querySelector<HTMLElement>('.countdown__value');
					const valueWrapper = segment.querySelector<HTMLElement>(
						'.countdown__value-wrapper',
					);
					const label = segment.querySelector<HTMLElement>('.countdown__label');
					const valueTextRect = rangeRect(value);
					const valueWrapperRect = valueWrapper?.getBoundingClientRect() ?? null;
					const labelTextRect = rangeRect(label);

					return {
						unit: segment.getAttribute('data-unit') ?? '',
						top: segmentRect.top,
						left: segmentRect.left,
						right: segmentRect.right,
						valueClipped:
							Boolean(valueTextRect && valueWrapperRect) &&
							(valueTextRect!.left < valueWrapperRect!.left - 1 ||
								valueTextRect!.right > valueWrapperRect!.right + 1),
						labelOverflowSegment:
							Boolean(labelTextRect) &&
							(labelTextRect!.left < segmentRect.left - 0.5 ||
								labelTextRect!.right > segmentRect.right + 0.5),
						labelOverflowViewport:
							Boolean(labelTextRect) &&
							(labelTextRect!.left < -0.5 ||
								labelTextRect!.right > window.innerWidth + 0.5),
					};
				});

				const rowGaps: Array<{ pair: string; gap: number }> = [];
				for (let i = 0; i < segments.length; i += 1) {
					for (let j = i + 1; j < segments.length; j += 1) {
						const a = segments[i];
						const b = segments[j];
						if (Math.abs(a.top - b.top) < 12) {
							const gap = b.left >= a.left ? b.left - a.right : a.left - b.right;
							rowGaps.push({
								pair: `${a.unit}-${b.unit}`,
								gap: Math.round(gap * 10) / 10,
							});
						}
					}
				}

				return {
					documentOverflow: document.documentElement.scrollWidth > window.innerWidth,
					segments,
					rowGaps,
				};
			});

			expect(geometry.documentOverflow).toBe(false);
			expect(geometry.segments.length).toBeGreaterThanOrEqual(4);
			for (const gap of geometry.rowGaps) {
				expect(gap.gap, `${gap.pair} horizontal gap at ${width}px`).toBeGreaterThanOrEqual(
					4,
				);
			}
			for (const segment of geometry.segments) {
				expect(
					segment.labelOverflowSegment,
					`${segment.unit} label must fit inside segment at ${width}px`,
				).toBe(false);
				expect(
					segment.labelOverflowViewport,
					`${segment.unit} label must stay inside viewport at ${width}px`,
				).toBe(false);
				if (width !== 390 || check.checkNumericClippingAt390) {
					expect(
						segment.valueClipped,
						`${segment.unit} numerals must not clip at ${width}px`,
					).toBe(false);
				}
			}
		});
	}
}

// Scrolling down and back up brings the fixed header in. An enlarged photograph must open above it, so
// a real pointer reaches the close button wherever the gallery section sits in the page's stacking.
for (const viewport of [
	{ width: 390, height: 844 },
	{ width: 768, height: 1024 },
	{ width: 844, height: 390 },
	{ width: 1440, height: 900 },
]) {
	test(`enlarged photograph keeps its close button above the header at ${viewport.width}x${viewport.height}`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/xv/demo-xv-celestial-blue?skipEnvelope=true');
		await waitForVisualHydration(page);
		const trigger = page.locator('.gallery-section [data-gallery-item]').first();
		await trigger.evaluate((element) =>
			element.scrollIntoView({ block: 'center', behavior: 'instant' }),
		);
		await page.mouse.wheel(0, 300);
		for (let step = 0; step < 8; step += 1) {
			await page.mouse.wheel(0, -38);
			await page.waitForTimeout(50);
		}
		await trigger.focus();
		await page.keyboard.press('Enter');

		const lightbox = page.locator('[data-gallery-lightbox]');
		const close = lightbox.locator('[data-gallery-close]');
		await expect(lightbox).toBeVisible();
		await expect(close).toBeFocused();
		// Playwright refuses the click while another element receives the pointer at that spot.
		await close.click({ timeout: 5000 });
		await expect(lightbox).toBeHidden();
		await expect(trigger).toBeFocused();
	});
}

// The Celestial invitation keeps a 12 px floor for everything the guest reads, the messages that only
// appear while the reply is being corrected included.
for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 844, height: 390 },
	{ width: 1440, height: 900 },
]) {
	test(`celestial text stays at 12 px or more at ${viewport.width}x${viewport.height}`, async ({
		page,
	}) => {
		const textUnderFloor = () =>
			page.evaluate(() => {
				const small = new Set<string>();
				const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
				while (walker.nextNode()) {
					const text = walker.currentNode.textContent?.trim() ?? '';
					const element = walker.currentNode.parentElement;
					if (!element || !/[\p{L}\p{N}]/u.test(text) || !element.checkVisibility()) {
						continue;
					}
					const size = Number.parseFloat(getComputedStyle(element).fontSize);
					if (size > 0 && size < 12) small.add(`${size}px ${element.className}: ${text}`);
				}
				return [...small];
			});

		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/xv/demo-xv-celestial-blue?skipEnvelope=true');
		await waitForVisualHydration(page);
		expect(await textUnderFloor()).toEqual([]);

		const reply = page.locator('.rsvp');
		await reply.scrollIntoViewIfNeeded();
		const guestCount = reply.locator('#guestCount');
		await expect(async () => {
			await reply.getByText('Sí, asistiré').first().click();
			await expect(guestCount).toBeVisible({ timeout: 1000 });
		}).toPass();
		await guestCount.fill('99');
		await guestCount.blur();
		await expect(reply.locator('.rsvp__field-error')).toBeVisible();
		expect(await textUnderFloor()).toEqual([]);
	});
}

// The Celestial program draws a sun, a star or a moon beside each moment: the words keep the left
// side, no body touches them, and the moon that leaves by the right edge adds no sideways scroll.
for (const viewport of [
	{ width: 360, height: 800 },
	{ width: 768, height: 1024 },
	{ width: 844, height: 390 },
	{ width: 1440, height: 900 },
]) {
	test(`celestial program keeps its words clear of the sky bodies at ${viewport.width}x${viewport.height}`, async ({
		page,
	}) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto('/xv/demo-xv-celestial-blue?skipEnvelope=true');
		await waitForVisualHydration(page);
		const program = page.locator('#itinerary');
		await program.scrollIntoViewIfNeeded();
		await expect(program.locator('.itinerary__program-row')).toHaveCount(5);

		const layout = await program.evaluate((section) => {
			const box = (element: Element) => {
				const range = document.createRange();
				range.selectNodeContents(element);
				return range.getBoundingClientRect();
			};
			const bodies = [...section.querySelectorAll('.itinerary__program-row-num')].map(
				(element) => element.getBoundingClientRect(),
			);
			const words = [
				...section.querySelectorAll(
					'.itinerary__program-row-time, .itinerary__program-row-title, .itinerary__program-row-desc',
				),
			];
			return {
				bodyWidths: bodies.map((body) => body.width),
				covered: words
					.filter((word) => {
						const text = box(word);
						return bodies.some(
							(body) =>
								text.left < body.right &&
								body.left < text.right &&
								text.top < body.bottom &&
								body.top < text.bottom,
						);
					})
					.map((word) => word.textContent?.trim()),
				sidewaysScroll:
					document.documentElement.scrollWidth > document.documentElement.clientWidth,
			};
		});

		for (const width of layout.bodyWidths) expect(width).toBeGreaterThan(40);
		expect(layout.covered).toEqual([]);
		expect(layout.sidewaysScroll).toBe(false);
	});
}

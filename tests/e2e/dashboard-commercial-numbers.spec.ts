import { expect, test } from '@playwright/test';
import { CANONICAL_ADMIN_ACCESS_TOKEN } from '../../scripts/playwright/canonical-host-fixture';

/** Figures of `scripts/playwright/canonical-funnel-fixture.ts`, worked out by hand. */
const TILES: Array<[label: string, value: string, notes: string[]]> = [
	['Ingresos', '$4,400.00', ['Cobrado hasta hoy: $2,900.00', '4 semanas anteriores: $1,000.00']],
	[
		'Gasto en anuncios',
		'$1,200.00',
		['12 de 28 días con gasto', '4 semanas anteriores: $420.00 (7 de 28 días)'],
	],
	// The four weeks before have spend but were stored without conversations.
	[
		'Conversaciones por anuncios',
		'55',
		['$21.82 cada una (gasto de 12 de 28 días)', '4 semanas anteriores: Sin dato'],
	],
	[
		'Leads calificados',
		'2',
		['Perdidos: 2 (Precio 1, Dejó de contestar 1)', '4 semanas anteriores: 0'],
	],
	[
		'Pedidos',
		'4',
		['De Meta: 2, a $600.00 cada uno (gasto de 12 de 28 días)', '4 semanas anteriores: 1'],
	],
];

const ATTENTION: Array<[title: string, href: string]> = [
	['1 pedido sin origen', '/dashboard/ventas?cliente=funnel-order-3&editar=funnel-order-3'],
	['1 envío a Meta sin confirmar', '/dashboard/commercial?vista=tecnico'],
];

test.beforeEach(async ({ context, baseURL }) => {
	test.skip(
		process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
		'Requires isolated synthetic authentication; never uses a real account.',
	);
	await context.addCookies([
		{ name: 'sb-access-token', value: CANONICAL_ADMIN_ACCESS_TOKEN, url: baseURL! },
		{ name: 'sb-idle-seen', value: String(Math.floor(Date.now() / 1000)), url: baseURL! },
	]);
});

for (const viewport of [
	{ name: '375 px', width: 375, height: 812 },
	{ name: 'desktop', width: 1280, height: 900 },
]) {
	test(`«Números» shows what is pending and its figures at ${viewport.name}`, async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto('/dashboard/commercial?vista=numeros');

		const pending = page
			.getByRole('region', { name: 'Requiere atención hoy' })
			.getByRole('listitem');
		await expect(pending).toHaveCount(ATTENTION.length);
		for (const [index, [title, href]] of ATTENTION.entries()) {
			await expect(pending.nth(index)).toContainText(title);
			await expect(pending.nth(index).getByRole('link')).toHaveAttribute('href', href);
		}

		const summary = page.getByRole('region', { name: '¿Cómo voy?' });
		await expect(summary.getByRole('article')).toHaveCount(TILES.length);
		for (const [label, value, notes] of TILES) {
			const tile = summary
				.getByRole('article')
				.filter({ has: page.getByRole('heading', { name: label, exact: true }) });
			await expect(tile.locator('strong'), label).toHaveText(value);
			for (const note of notes) await expect(tile, label).toContainText(note);
		}

		const campaigns = page.getByRole('region', { name: '¿Qué anuncio funciona?' });
		await expect(campaigns.getByRole('row').nth(1)).toContainText('XV de prueba');
		await expect(campaigns.getByRole('row').nth(1)).toContainText('$21.82');

		const weeks = page.getByRole('region', { name: 'Semana por semana' }).last();
		const rows = weeks.locator('tbody tr');
		await expect(rows).toHaveCount(8);
		const cells = (week: number) => rows.nth(week).locator('td').allInnerTexts();
		const flat = async (week: number) =>
			(await cells(week)).map((text) => text.replace(/\s+/g, ' ').trim());
		expect(await flat(0)).toEqual(['$3,400.00', '3', '1', '35', '$20.00', '$700.00']);
		expect((await flat(1)).slice(3)).toEqual([
			'20 5 de 7 días',
			'$25.00 5 de 7 días',
			'$500.00 5 de 7 días',
		]);
		// A week with nothing stored from Meta is unknown; its orders are a real zero.
		expect(await flat(2)).toEqual(['$0.00', '0', '0', 'Sin dato', 'Sin dato', 'Sin dato']);

		// Only the weekly table scrolls, inside its own region. The page clips what overflows, so
		// the blocks are measured instead of the document.
		for (const box of [weeks, campaigns, summary.getByRole('article').nth(1)]) {
			const { x, width } = (await box.boundingBox())!;
			expect(x + width).toBeLessThanOrEqual(viewport.width);
		}
		await testInfo.attach('commercial-numbers', {
			body: await page.screenshot({ fullPage: true }),
			contentType: 'image/png',
		});
	});
}

test('each view has its own address and works from the keyboard', async ({ page }) => {
	await page.goto('/dashboard/commercial');
	const views = page.getByRole('navigation', { name: 'Vistas de Números' });
	await expect(views.getByRole('link', { name: 'Números' })).toHaveAttribute(
		'aria-current',
		'page',
	);
	await expect(views.getByRole('link', { name: 'Ventas' })).toHaveCount(0);
	// «Técnico» is reached from the delivery notice, not from a tab.
	await expect(views.getByRole('link', { name: 'Técnico' })).toHaveCount(0);
	for (const [name, id] of [
		['Demos', 'demos'],
		['Números', 'numeros'],
	]) {
		await views.getByRole('link', { name }).focus();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(new RegExp(`\\?vista=${id}$`));
		await expect(views.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
	}
});

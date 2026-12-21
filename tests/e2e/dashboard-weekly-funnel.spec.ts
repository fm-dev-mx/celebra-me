import { expect, test } from '@playwright/test';
import { CANONICAL_ADMIN_ACCESS_TOKEN } from '../../scripts/playwright/canonical-host-fixture';

/** Figures of `scripts/playwright/canonical-funnel-fixture.ts`, worked out by hand. */
const CARDS: Array<[label: string, value: string, helper: string]> = [
	[
		'Gasto en anuncios',
		'$1,200.00',
		'12 de 28 días. En las 4 semanas anteriores: $420.00 (7 de 28 días).',
	],
	// The four weeks before have spend but were stored without conversations.
	['Conversaciones por anuncios', '55', '4 semanas anteriores: Sin dato.'],
	[
		'Costo por conversación',
		'$21.82',
		'$1,200.00 entre 55 conversaciones, con gasto de 12 de 28 días',
	],
	['Leads calificados', '2', '4 semanas anteriores: 0.'],
	['Pedidos confirmados', '4', 'De Meta: 2.'],
	[
		'Costo por pedido de Meta',
		'$600.00',
		'$1,200.00 entre 2 pedidos de Meta, con gasto de 12 de 28 días',
	],
	['Ingresos', '$4,400.00', 'Precio acordado de 4 pedidos'],
	['Cobrado', '$2,900.00', '4 semanas anteriores: $1,000.00'],
	['Perdidos', '2', 'Precio 1, Dejó de contestar 1'],
	['Sesiones en el sitio', '3', '4 semanas anteriores: 0.'],
	['Sesiones que vieron una demo', '1 (33 %)', ''],
	['Sesiones que tocaron WhatsApp', '1 (33 %)', ''],
	['Pedidos con origen desconocido', '1 de 4', ''],
	['Leads sin etapa tras 7 días', '1 de 4', ''],
];

for (const viewport of [
	{ name: '375 px', width: 375, height: 812 },
	{ name: 'desktop', width: 1280, height: 900 },
]) {
	test(`the weekly funnel opens Resumen with its figures at ${viewport.name}`, async ({
		page,
		context,
		baseURL,
	}, testInfo) => {
		test.skip(
			process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
			'Requires isolated synthetic authentication; never uses a real account.',
		);
		await context.addCookies([
			{ name: 'sb-access-token', value: CANONICAL_ADMIN_ACCESS_TOKEN, url: baseURL! },
			{
				name: 'sb-idle-seen',
				value: String(Math.floor(Date.now() / 1000)),
				url: baseURL!,
			},
		]);
		await page.setViewportSize({ width: viewport.width, height: viewport.height });
		await page.goto('/dashboard/commercial');
		const panel = page.locator('#tab-resumen');
		await expect(async () => {
			await page.locator('#commercial-tab-resumen').click();
			await expect(panel).toBeVisible({ timeout: 1000 });
		}).toPass();

		const funnel = panel.locator(':scope > :first-child');
		await expect(
			funnel.getByRole('heading', { name: 'Embudo de las últimas 4 semanas' }),
		).toBeVisible();
		for (const [label, value, helper] of CARDS) {
			const card = funnel
				.getByRole('article')
				.filter({ has: page.getByText(label, { exact: true }) });
			await expect(card.locator('strong'), label).toHaveText(value);
			await expect(card, label).toContainText(helper);
		}

		const rows = funnel.locator('tbody tr');
		await expect(rows).toHaveCount(8);
		const cells = (week: number) => rows.nth(week).locator('td').allTextContents();
		expect(await cells(0)).toEqual([
			'$700.00',
			'35',
			'$20.00',
			'1',
			'3',
			'1',
			'$700.00',
			'$3,400.00',
			'$1,900.00',
			'1 (Precio 1)',
			'2',
			'1 (50 %)',
			'1 (50 %)',
		]);
		expect((await cells(1)).slice(0, 3)).toEqual([
			'$500.00 (5 de 7 días)',
			'20 (5 de 7 días)',
			'$25.00 (5 de 7 días)',
		]);
		// A week with nothing stored from Meta is unknown; its orders are a real zero.
		expect((await cells(2)).slice(0, 7)).toEqual([
			'Sin dato',
			'Sin dato',
			'Sin dato',
			'0',
			'0',
			'0',
			'Sin dato',
		]);

		// Only the table scrolls, inside its own region. The page clips what overflows, so the
		// block and its cards are measured instead of the document.
		for (const box of [funnel, funnel.getByRole('article').nth(1)]) {
			const { x, width } = (await box.boundingBox())!;
			expect(x + width).toBeLessThanOrEqual(viewport.width);
		}
		await testInfo.attach('weekly-funnel', {
			body: await funnel.screenshot(),
			contentType: 'image/png',
		});
	});
}

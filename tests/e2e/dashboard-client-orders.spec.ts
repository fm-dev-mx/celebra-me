import { expect, test, type Page, type Route } from '@playwright/test';
import { CANONICAL_ADMIN_ACCESS_TOKEN } from '../../scripts/playwright/canonical-host-fixture';
import { DESK_NOW, REFERRAL_CODE, SalesDesk, type DeskAnswer } from '../helpers/sales-desk';

const PAGE = '/dashboard/ventas';
const PHONE = { width: 375, height: 760 };
const DESKTOP = { width: 1280, height: 900 };

interface Connection {
	/** The next save reaches the server, but its answer never comes back. */
	loseNextAnswer: boolean;
	signedOut: boolean;
}

async function mockDesk(page: Page): Promise<{ desk: SalesDesk; connection: Connection }> {
	const desk = new SalesDesk();
	const connection: Connection = { loseNextAnswer: false, signedOut: false };
	const send = (route: Route, answer: DeskAnswer) =>
		'data' in answer
			? route.fulfill({ json: { success: true, data: answer.data } })
			: route.fulfill({
					status: answer.error.status,
					json: { success: false, error: answer.error },
				});
	await page.route('**/api/dashboard/commercial/**', async (route) => {
		const request = route.request();
		if (connection.signedOut)
			return send(route, { error: { status: 401, code: 'unauthorized', message: '' } });
		if (request.method() === 'GET') return send(route, desk.get(request.url()));
		const method = request.method() === 'PATCH' ? 'patch' : 'post';
		const answer = desk[method](request.url(), request.postDataJSON());
		if (!connection.loseNextAnswer) return send(route, answer);
		connection.loseNextAnswer = false;
		return route.abort('connectionreset');
	});
	return { desk, connection };
}

async function openPage(page: Page, query = ''): Promise<void> {
	await page.clock.setFixedTime(DESK_NOW);
	await page.goto(PAGE + query);
	await expect(page.locator('.clients[data-ready="true"]')).toBeVisible();
}

const orderPanel = (page: Page) => page.getByRole('region', { name: 'Nuevo pedido', exact: true });
const clientPanel = (page: Page) => page.getByRole('region', { name: 'Cliente', exact: true });
/** The whole choice is the target: the circle of a radio button is smaller than a finger. */
const choose = (page: Page, name: string) =>
	page.locator('.clients__choice', { hasText: new RegExp(`^\\s*${name}`) }).click();

/** Fits the screen, every target can be tapped and every text reads well (WCAG AA). */
async function expectUsable(page: Page): Promise<void> {
	const problems = await page.evaluate(() => {
		const canvas = document.createElement('canvas').getContext('2d', {
			willReadFrequently: true,
		})!;
		const over = (color: string, base: number[]) => {
			canvas.fillStyle = `rgb(${base.join(' ')})`;
			canvas.fillRect(0, 0, 1, 1);
			canvas.fillStyle = color;
			canvas.fillRect(0, 0, 1, 1);
			return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
		};
		const backgroundOf = (element: Element | null): number[] =>
			element
				? over(
						getComputedStyle(element).backgroundColor,
						backgroundOf(element.parentElement),
					)
				: [255, 255, 255];
		const luminance = (color: number[]) => {
			const [r, g, b] = color.map((channel) => {
				const value = channel / 255;
				return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
			});
			return 0.2126 * r + 0.7152 * g + 0.0722 * b;
		};
		const isShown = (element: Element) =>
			element.checkVisibility() && !element.closest('.sr-only, :disabled');
		const all = [...document.querySelectorAll('.clients *')].filter(isShown);
		const targets = '.clients__choice, summary, button, a, select, input:not([type="radio"])';
		const small = all
			.filter((element) => element.matches(targets))
			.filter((element) => !element.matches('[type="checkbox"]'))
			.filter((element) => Math.round(element.getBoundingClientRect().height) < 44)
			.map((element) => `small: ${element.textContent || element.id}`);
		const faint = all
			.filter((element) =>
				[...element.childNodes].some(
					(node) => node.nodeType === 3 && node.nodeValue?.trim(),
				),
			)
			.flatMap((element) => {
				const base = backgroundOf(element);
				const text = luminance(over(getComputedStyle(element).color, base));
				const ground = luminance(base);
				const ratio = (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
				return ratio < 4.5 ? [`contrast ${ratio.toFixed(2)}: ${element.textContent}`] : [];
			});
		const isWide = document.documentElement.scrollWidth > innerWidth;
		return [...small, ...faint, ...(isWide ? ['wider than the screen'] : [])];
	});
	expect(problems).toEqual([]);
}

const expectFocusRing = async (page: Page) =>
	expect(
		await page.evaluate(() => {
			const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(
				document.activeElement!,
			);
			return (outlineStyle !== 'none' && outlineWidth !== '0px') || boxShadow !== 'none';
		}),
	).toBe(true);

test.describe('orders and payments of a client', () => {
	test.beforeEach(async ({ context, baseURL }) => {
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
	});

	test('takes a prospect to paid without a deposit, on a phone', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE);
		const { desk } = await mockDesk(page);
		const shot = (name: string) =>
			page.screenshot({ path: testInfo.outputPath(`${name}-phone.png`), fullPage: true });
		await openPage(page);
		await page.getByRole('link', { name: 'Registrar pedido de Gabriela Luna' }).click();

		const form = orderPanel(page);
		await expect(form.getByRole('heading', { name: 'Nuevo pedido' })).toBeFocused();
		await expect(form.getByLabel('Folio o teléfono')).toHaveValue('CM-AB12CD');
		await expect(form.getByLabel('Nombre del cliente')).toHaveValue('Gabriela Luna');
		await expect(form.getByText(/^Precio vigente:/)).toBeVisible();
		await expect(form.locator('input:checked')).toHaveCount(0);
		await expectUsable(page);
		await shot('order');

		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await expect(form.getByText('Indique si ya pagó.')).toBeVisible();
		await form.getByText('Más opciones').click();
		await expect(form.getByLabel('Origen')).toHaveValue('meta_whatsapp');
		await expectUsable(page);
		await shot('order-options');

		await form.getByLabel('Precio', { exact: true }).fill('1,600');
		await choose(page, 'Aún no');
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await expect(form.getByText('Ninguno. Queda debiendo $1,600.')).toBeVisible();
		expect(desk.sales).toHaveLength(0);
		await expectUsable(page);
		await shot('order-summary');
		await form.getByRole('button', { name: 'Guardar pedido' }).click();

		const client = clientPanel(page);
		await expect(client.getByText('Pedido CMO-20261221-0002 registrado.')).toBeVisible();
		await expect(client.getByRole('heading', { name: 'Gabriela Luna' })).toBeFocused();
		await client.getByRole('link', { name: 'Registrar pago' }).click();
		const amount = client.getByLabel('Monto del pago');
		await expect(amount).toHaveValue('1600');
		await amount.fill('2000');
		await client.getByRole('button', { name: 'Guardar pago' }).click();
		await expect(client.getByText(/rebasa lo que falta por cobrar: \$1,600/)).toBeVisible();
		await expect(amount).toBeFocused();
		await expectUsable(page);
		await shot('payment');
		await amount.fill('1600');
		await client.getByRole('button', { name: 'Guardar pago' }).click();

		await expect(client.getByText(/^Pago de \$1,600 registrado/)).toBeVisible();
		await expect(client.getByRole('link', { name: 'Registrar pago' })).toHaveCount(0);
		await expect(page).not.toHaveURL(/pago=/);
		expect(desk.payments).toHaveLength(1);
		expect(desk.sales).toMatchObject([
			{ leadCode: 'CM-AB12CD', chargedAmount: 1600, amountPaid: 0 },
		]);
		await expectUsable(page);
		await shot('paid');

		await page.getByRole('button', { name: 'Volver a la lista' }).click();
		await expect(page.getByRole('list', { name: 'Clientes' })).toBeVisible();
	});

	test('records an early payment with the keyboard, through a network cut', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize(DESKTOP);
		const { desk, connection } = await mockDesk(page);
		await openPage(page);
		const start = page.getByRole('link', { name: 'Nuevo pedido', exact: true });
		await start.focus();
		await page.keyboard.press('Enter');
		const form = orderPanel(page);
		await expect(form.getByRole('heading', { name: 'Nuevo pedido' })).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(form.getByLabel('Folio o teléfono')).toBeFocused();
		await expectFocusRing(page);
		await page.keyboard.type('55 1234 5678');
		await expect(form.getByText(/es un cliente nuevo/)).toBeVisible();
		await page.keyboard.press('Tab');
		await page.keyboard.type('Laura Ramírez');
		await form.getByLabel('Precio', { exact: true }).fill('1600');
		await form.getByRole('radio', { name: 'Aún no' }).focus();
		await page.keyboard.press('ArrowRight');
		await page.keyboard.press('ArrowRight');
		await expect(form.getByRole('radio', { name: 'Una parte' })).toBeChecked();
		await expectFocusRing(page);
		await page.keyboard.press('Tab');
		await page.keyboard.type('600');
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('order-desktop.png'), fullPage: true });
		await page.keyboard.press('Enter');
		await expect(form.getByText('Se registran $600. Faltan $1,000.')).toBeVisible();

		connection.loseNextAnswer = true;
		await form.getByRole('button', { name: 'Guardar pedido' }).dblclick();
		await expect(form.getByText(/no se duplicará/)).toBeVisible();
		await expectUsable(page);
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(
			clientPanel(page).getByText('Pedido CMO-20261221-0002 registrado.'),
		).toBeVisible();
		await expect(
			clientPanel(page).getByText('Dio anticipo, debe $1,000').first(),
		).toBeVisible();
		expect(new Set(desk.sales.map((sale) => sale.idempotencyKey)).size).toBe(1);
		expect(desk.rows.orders).toHaveLength(2);
		await page.screenshot({ path: testInfo.outputPath('saved-desktop.png'), fullPage: true });
	});

	test('keeps what was typed when the session ends, without the payment', async ({ page }) => {
		const { connection } = await mockDesk(page);
		await openPage(page, '?pedido=nuevo');
		const form = orderPanel(page);
		await form.getByLabel('Folio o teléfono').fill('55 1234 5678');
		await expect(form.getByText(/es un cliente nuevo/)).toBeVisible();
		await form.getByLabel('Nombre del cliente').fill('Laura Ramírez');
		await choose(page, 'Una parte');
		await form.getByLabel('¿Cuánto pagó?').fill('333');
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		connection.signedOut = true;
		// The synthetic cookie is still good for the server, which would send the visit back.
		await page.route('**/login?**', (route) =>
			route.fulfill({ contentType: 'text/html', body: '<h1>Entrar</h1>' }),
		);
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
		expect(new URL(page.url()).searchParams.get('next')).toBe(`${PAGE}?pedido=nuevo`);
		const kept = await page.evaluate(() => JSON.stringify(sessionStorage));
		expect(kept).toContain('Laura Ramírez');
		expect(kept).not.toMatch(/333|partial|amountPaid/);

		connection.signedOut = false;
		await openPage(page, '?pedido=nuevo');
		await expect(form.getByText(/Aquí está lo que dejó sin guardar/)).toBeVisible();
		await expect(form.getByLabel('Nombre del cliente')).toHaveValue('Laura Ramírez');
		await expect(form.locator('input:checked')).toHaveCount(0);
		await form.getByRole('button', { name: 'Cancelar' }).click();
		await expect(page).toHaveURL(new RegExp(`${PAGE}$`));
		expect(await page.evaluate(() => sessionStorage.getItem('celebra:order-draft'))).toBeNull();
	});

	test('asks whose order it is when phone and email are of two people', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize(PHONE);
		const { desk } = await mockDesk(page);
		await openPage(page, '?pedido=nuevo');
		const form = orderPanel(page);
		await form.getByLabel('Folio o teléfono').fill('55 1234 5678');
		await form.getByLabel('Nombre del cliente').fill('Beto');
		await form.getByText('Más opciones').click();
		await form.getByLabel('Correo (opcional)').fill('mariana@example.com');
		await choose(page, 'Aún no');
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		desk.refuseNext = {
			status: 409,
			code: 'customer_conflict',
			message: 'Son de personas distintas.',
			details: {
				customers: [
					{ id: 'mariana', name: 'Mariana Torres', matchedBy: 'email' },
					{ id: 'beto', name: 'Beto Ruiz', matchedBy: 'phone' },
				],
			},
		};
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(form.getByText('Este teléfono es de Beto Ruiz.')).toBeVisible();
		await expect(form.getByText('Este correo es de Mariana Torres.')).toBeVisible();
		await expect(form.getByLabel('Folio o teléfono')).toBeFocused();
		await expectUsable(page);
		await page.screenshot({
			path: testInfo.outputPath('conflict-phone.png'),
			fullPage: true,
		});
		await choose(page, 'Mariana Torres');
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(clientPanel(page).getByText(/registrado\.$/)).toBeVisible();
		expect(desk.sales[1].customerId).toBe('mariana');
	});

	test('registers a recommended client', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE);
		const { desk } = await mockDesk(page);
		await openPage(page, '?pedido=nuevo');
		const form = orderPanel(page);
		await form.getByLabel('Folio o teléfono').fill('55 1234 5678');
		await form.getByLabel('Nombre del cliente').fill('Laura Ramírez');
		await form.getByLabel('Precio', { exact: true }).fill('1000');
		await choose(page, 'Aún no');
		await form.getByText('Más opciones').click();
		const code = form.getByLabel(/^Código de recomendación/);
		await code.fill('NADIE');
		await expectUsable(page);
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(form.getByText(/Ningún cliente tiene ese código/)).toBeVisible();
		await expect(code).toBeFocused();
		await expectUsable(page);
		await page.screenshot({
			path: testInfo.outputPath('referral-phone.png'),
			fullPage: true,
		});
		await code.fill(REFERRAL_CODE);
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(clientPanel(page).getByText(/registrado\.$/)).toBeVisible();
		expect(desk.sales.at(-1)).toMatchObject({ referralCode: REFERRAL_CODE });
		await expect(clientPanel(page).getByText('$900.00').first()).toBeVisible();
	});

	test('shows who recommended a client who came from a link', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE);
		const { desk } = await mockDesk(page);
		desk.referral = { name: 'Mariana Torres', code: REFERRAL_CODE };
		await openPage(page, '?cliente=gaby&pedido=nuevo');
		const form = orderPanel(page);
		const code = form.getByLabel(/^Código de recomendación/);
		await expect(code).toBeVisible();
		await expect(code).toHaveValue(REFERRAL_CODE);
		await expect(form.getByText(/^Recomendó: Mariana Torres/)).toBeVisible();
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('link-phone.png'), fullPage: true });
		await code.fill('BETO24');
		await expect(form.getByRole('button', { name: 'Usar MARIANA24' })).toBeVisible();
		await expectUsable(page);
		await page.screenshot({
			path: testInfo.outputPath('link-other-code-phone.png'),
			fullPage: true,
		});
		await form.getByLabel('Precio', { exact: true }).fill('1000');
		await choose(page, 'Aún no');
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(clientPanel(page).getByText(/registrado\.$/)).toBeVisible();
		expect(desk.sales.at(-1)).toMatchObject({ referralCode: 'BETO24' });
	});

	test('registers a past sale with its own date', async ({ page }, testInfo) => {
		await page.setViewportSize(DESKTOP);
		const { desk } = await mockDesk(page);
		await openPage(page, '?pedido=nuevo');
		const form = orderPanel(page);
		await form.getByLabel('Folio o teléfono').fill('55 1234 5678');
		await form.getByLabel('Nombre del cliente').fill('Laura Ramírez');
		await form.getByLabel('Precio', { exact: true }).fill('800');
		await choose(page, 'Sí, todo');
		await form.getByText('Más opciones').click();
		await choose(page, 'Es una venta pasada');
		await form.getByLabel(/^Fecha de la venta/).fill('2026-08-15');
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('past-desktop.png'), fullPage: true });
		await form.getByRole('button', { name: 'Revisar pedido' }).click();
		await form.getByRole('button', { name: 'Guardar pedido' }).click();
		await expect(clientPanel(page).getByText(/registrado\.$/)).toBeVisible();
		expect(desk.sales).toMatchObject([
			{ isRetroactive: true, soldAt: '2026-08-15', amountPaid: 800 },
		]);
	});

	test('cancels an order with its refund', async ({ page }, testInfo) => {
		await page.setViewportSize(PHONE);
		const { desk } = await mockDesk(page);
		const shot = (name: string) =>
			page.screenshot({ path: testInfo.outputPath(`${name}-phone.png`), fullPage: true });
		await openPage(page, '?cliente=mariana');
		const client = clientPanel(page);
		await client.getByText('Más acciones').focus();
		await page.keyboard.press('Enter');
		await expectUsable(page);
		await shot('actions');
		const cancel = client.getByRole('link', { name: 'Cancelar pedido' });
		await cancel.focus();
		await expectFocusRing(page);
		await page.keyboard.press('Enter');
		await client.getByLabel('Motivo').fill('Ya no hará fiesta');
		await client.getByRole('button', { name: 'Revisar cancelación' }).click();
		const refund = client.getByLabel('¿Cuánto se le devuelve?');
		await expect(refund).toBeFocused();
		await expectFocusRing(page);
		await expectUsable(page);
		await shot('cancel');
		await refund.fill('200');
		await page.keyboard.press('Enter');
		const question = client.getByText(/^¿Cancelar el pedido/);
		await expect(question).toContainText('Mariana Torres');
		await expect(question).toContainText('$1,600');
		await expect(question).toContainText('se le devuelven $200');
		expect(desk.changes).toHaveLength(0);
		await expectUsable(page);
		await shot('cancel-question');

		await client.getByRole('button', { name: 'Sí, cancelar el pedido' }).dblclick();
		await expect(client.getByText(/cancelado\. Se devolvieron \$200\./)).toBeVisible();
		await expect(client.getByRole('link', { name: 'Registrar pago' })).toHaveCount(0);
		expect(desk.changes).toMatchObject([{ action: 'cancel', refundedAmount: 200 }]);
		await expectUsable(page);
		await shot('cancelled');
	});

	test('marks a prospect as lost, with the reason', async ({ page }) => {
		const { desk } = await mockDesk(page);
		await openPage(page, '?cliente=gaby');
		const client = clientPanel(page);
		await client.getByRole('button', { name: 'No compró' }).click();
		await client.getByLabel('Motivo').selectOption({ index: 1 });
		await expectUsable(page);
		await client.getByRole('button', { name: /^(Guardar|Confirmar)/ }).click();
		await expect.poll(() => desk.rows.leads[0].stage).toBe('lost');
		expect(desk.rows.leads[0].lostReason).toBeTruthy();
	});

	for (const kind of ['editar', 'precio', 'cancelar'])
		test(`does not overwrite another tab, nor lose the way after signing in: ${kind}`, async ({
			page,
		}, testInfo) => {
			await page.setViewportSize(DESKTOP);
			const { desk, connection } = await mockDesk(page);
			const client = clientPanel(page);
			const save = async () => {
				if (kind === 'editar') {
					await client.getByLabel('Nombre del cliente').fill('Mariana T.');
					await client.getByRole('button', { name: 'Guardar cambios' }).click();
					return;
				}
				await client.getByLabel('Motivo').fill('Lo pidió el cliente');
				if (kind === 'precio') {
					await client.getByLabel('Precio correcto').fill('1000');
					await client.getByRole('button', { name: 'Corregir precio' }).click();
					return;
				}
				await client.getByLabel('¿Cuánto se le devuelve?').fill('0');
				await client.getByRole('button', { name: 'Revisar cancelación' }).click();
				await client.getByRole('button', { name: 'Sí, cancelar el pedido' }).click();
			};
			await openPage(page, `?cliente=mariana&${kind}=order-1`);
			await expect(client.getByRole('form')).toBeVisible();
			await expectUsable(page);
			await page.screenshot({
				path: testInfo.outputPath(`${kind}-desktop.png`),
				fullPage: true,
			});
			desk.touch('order-1', { totalAmount: 1500 });
			await save();
			await expect(client.getByText(/cambió en otra pestaña/)).toBeVisible();
			await expect(client.getByText('$1,500.00').first()).toBeVisible();
			expect(desk.rows.orders[0]).toMatchObject({
				status: 'deposit_paid',
				totalAmount: 1500,
			});
			await expectUsable(page);

			await openPage(page, `?cliente=mariana&${kind}=order-1`);
			await expect(client.getByRole('form')).toBeVisible();
			connection.signedOut = true;
			await page.route('**/login?**', (route) =>
				route.fulfill({ contentType: 'text/html', body: '<h1>Entrar</h1>' }),
			);
			await save();
			await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
			expect(new URL(page.url()).searchParams.get('next')).toBe(
				`${PAGE}?cliente=mariana&${kind}=order-1`,
			);
			expect(desk.changes).toHaveLength(1);
		});

	test('reaches every tool from «Ventas» without old views', async ({ page }, testInfo) => {
		const { desk } = await mockDesk(page);
		desk.reminders = [
			{
				id: 'gaby',
				leadCode: 'CM-AB12CD',
				name: 'Gabriela Luna',
				customerId: null,
				lastActivityAt: DESK_NOW.toISOString(),
				canRemind: true,
			},
		];
		await page.setViewportSize(DESKTOP);
		await openPage(page);
		const nav = page.getByRole('navigation');
		await expect(
			nav.getByRole('link', { name: 'Ventas', exact: true }).first(),
		).toHaveAttribute('href', PAGE);
		await expect(
			nav.getByRole('link', { name: 'Números', exact: true }).first(),
		).toHaveAttribute('href', '/dashboard/commercial');
		const tools = page.getByRole('region', { name: 'Herramientas' });
		for (const title of await tools.locator('summary').allTextContents())
			await tools.locator('summary', { hasText: title }).click();
		await expect(tools.getByRole('button', { name: 'Enviar recordatorio' })).toBeVisible();
		await expect(tools.getByRole('list', { name: 'Próximos eventos' })).toBeVisible();
		await expect(tools.getByText('Vistas anteriores')).toHaveCount(0);
		for (const [name, size] of [
			['phone', PHONE],
			['desktop', DESKTOP],
		] as const) {
			await page.setViewportSize(size);
			await expectUsable(page);
			// The empty panel stays above the tools however far the page is scrolled.
			await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
			if (name === 'desktop')
				expect(
					await page.evaluate(() => {
						const boxOf = (selector: string) =>
							document.querySelector(selector)!.getBoundingClientRect();
						return boxOf('.clients__detail').bottom <= boxOf('.clients__tools').top;
					}),
				).toBe(true);
			await page.screenshot({
				path: testInfo.outputPath(`tools-${name}.png`),
				fullPage: true,
			});
		}
	});
});

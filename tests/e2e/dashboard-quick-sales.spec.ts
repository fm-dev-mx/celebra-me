import { expect, test, type BrowserContext, type Page, type Route } from '@playwright/test';
import {
	CANONICAL_ADMIN_ACCESS_TOKEN,
	CANONICAL_HOST_ACCESS_TOKEN,
} from '../../scripts/playwright/canonical-host-fixture';
import { priceQuickSale } from '../../src/lib/commercial/quick-sale/sale-sources';
import {
	buildSalesSummary,
	type QuickSaleRecord,
} from '../../src/lib/commercial/quick-sale/sales-summary';

/** Inside `ano-nuevo-2027`, so the proposed price does not depend on when the test runs. */
const NOW = '2026-12-21T19:00:00.000Z';

type Body = Record<string, unknown>;
interface Write {
	method: string;
	path: string;
	body: Body;
}

interface SalesBackend {
	sales: QuickSaleRecord[];
	writes: Write[];
	/** Fails the next create once: a dropped connection or a server answer. */
	failNextCreate:
		'abort' | { status: number; message: string; code?: string; details?: Body } | null;
	/** What the next sale or retry does to the client's card. */
	leadCard: Body;
}

const LEAD = {
	leadCode: 'CM-AB12CD',
	name: 'Gabriela Luna',
	origin: 'Llegó por meta / XV diciembre',
	saleSource: 'meta_whatsapp',
	createdAt: '2026-12-18T18:00:00.000Z',
};

const INVITATION = {
	id: 'invitation-quick-sale-fixture',
	title: 'XV Sofía Ramírez',
	slug: 'sofia-ramirez',
	eventType: 'xv',
	clientName: 'Laura Ramírez',
	clientEmail: null,
	clientWhatsapp: '+526681234567',
	order: null,
};

function sale(overrides: Partial<QuickSaleRecord> = {}): QuickSaleRecord {
	return {
		id: 'order-seeded',
		orderNumber: 'CMQ-0100',
		status: 'paid',
		customerName: 'Mariana Torres',
		eventType: 'boda',
		packageId: 'esencial',
		packageName: 'Esencial',
		totalAmount: 1899,
		discountAmount: 0,
		amountPaid: 1899,
		refundedAmount: 0,
		saleSource: 'meta_whatsapp',
		isPastSale: false,
		isTestQa: false,
		soldAt: '2026-11-02T18:00:00.000Z',
		confirmedAt: null,
		createdAt: '2026-11-02T18:00:00.000Z',
		cancelledAt: null,
		cancelReason: null,
		invitationId: null,
		invitationTitle: null,
		...overrides,
	};
}

function createdSale(backend: SalesBackend, body: Body): QuickSaleRecord {
	const packageId = String(body.packageId);
	const price = priceQuickSale(packageId, Number(body.chargedAmount));
	const amountPaid = Number(body.amountPaid);
	return sale({
		id: `order-${backend.sales.length + 1}`,
		orderNumber: `CMQ-${String(backend.sales.length + 1).padStart(4, '0')}`,
		status: amountPaid > 0 && amountPaid >= price.chargedAmount ? 'paid' : 'confirmed',
		customerName: String(body.customerName),
		eventType: String(body.eventType),
		packageId,
		packageName: packageId,
		totalAmount: price.chargedAmount,
		discountAmount: price.discountAmount,
		amountPaid,
		saleSource: body.saleSource as QuickSaleRecord['saleSource'],
		isPastSale: Boolean(body.isRetroactive),
		soldAt: `${String(body.soldAt)}T18:00:00.000Z`,
		invitationId: (body.invitationId as string | undefined) ?? null,
		invitationTitle: body.invitationId ? INVITATION.title : null,
	});
}

function applyAction(target: QuickSaleRecord, body: Body): void {
	if (body.action === 'payment') {
		target.amountPaid += Number(body.amount);
		if (target.amountPaid >= target.totalAmount) target.status = 'paid';
	} else if (body.action === 'cancel') {
		target.status = 'cancelled';
		target.refundedAmount = Number(body.refundedAmount);
		target.cancelReason = String(body.reason);
	} else if (body.action === 'mark-test') {
		target.isTestQa = true;
		target.cancelReason = String(body.reason);
	}
}

async function fulfillCreate(route: Route, backend: SalesBackend, body: Body): Promise<void> {
	const failure = backend.failNextCreate;
	backend.failNextCreate = null;
	if (failure === 'abort') return route.abort('internetdisconnected');
	if (failure)
		return route.fulfill({
			status: failure.status,
			json: {
				success: false,
				error: {
					code: failure.code ?? 'conflict',
					message: failure.message,
					details: failure.details,
				},
			},
		});
	const created = createdSale(backend, body);
	backend.sales.unshift(created);
	return route.fulfill({
		status: 201,
		json: {
			success: true,
			data: {
				orderId: created.id,
				orderNumber: created.orderNumber,
				leadCard: body.leadCode ? backend.leadCard : { status: 'no_lead' },
			},
		},
	});
}

function readSales(backend: SalesBackend, params: URLSearchParams): object {
	const view = params.get('view');
	if (view === 'invitations') return { success: true, data: [INVITATION] };
	if (view !== 'lead')
		return {
			success: true,
			data: { sales: backend.sales, summary: buildSalesSummary(backend.sales) },
		};
	if (params.get('folio') === LEAD.leadCode) return { success: true, data: LEAD };
	return {
		success: false,
		error: {
			code: 'lead_code_rejected',
			message: `No existe el folio ${params.get('folio')}. Revíselo o deje el campo vacío.`,
		},
	};
}

async function mockSalesApi(page: Page, seeded: QuickSaleRecord[] = []): Promise<SalesBackend> {
	const backend: SalesBackend = {
		sales: [...seeded],
		writes: [],
		failNextCreate: null,
		leadCard: { status: 'moved', stage: 'order_confirmed' },
	};
	await page.route('**/api/dashboard/commercial/quick-sales**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const method = request.method();
		if (method === 'GET') {
			const json = readSales(backend, url.searchParams);
			return route.fulfill({ status: 'error' in json ? 404 : 200, json });
		}
		const body = (request.postDataJSON() ?? {}) as Body;
		backend.writes.push({ method, path: url.pathname, body });
		const orderId = url.pathname.split('/quick-sales/')[1];
		if (!orderId) return fulfillCreate(route, backend, body);
		const target = backend.sales.find((item) => item.id === orderId);
		if (!target) return route.fulfill({ status: 404, json: { success: false } });
		if (method === 'PATCH') Object.assign(target, body);
		else applyAction(target, body);
		const leadCard = body.action === 'sync-lead' ? backend.leadCard : undefined;
		return route.fulfill({ json: { success: true, data: { orderId, leadCard } } });
	});
	return backend;
}

async function signIn(context: BrowserContext, baseURL: string, token: string): Promise<void> {
	await context.addCookies([
		{ name: 'sb-access-token', value: token, url: baseURL },
		{ name: 'sb-idle-seen', value: String(Math.floor(Date.now() / 1000)), url: baseURL },
	]);
}

async function openSales(page: Page, query = ''): Promise<void> {
	await page.clock.setFixedTime(NOW);
	await page.goto(`/dashboard/ventas${query}`);
	await expect(page.locator('.quick-sales[data-ready="true"]')).toBeVisible();
}

function saleForm(page: Page) {
	return page.getByRole('form', { name: 'Registrar venta' });
}

function saleItem(page: Page, orderNumber: string) {
	return page
		.getByRole('list', { name: 'Ventas recientes' })
		.getByRole('listitem')
		.filter({ hasText: orderNumber });
}

function creates(backend: SalesBackend): Body[] {
	return backend.writes.filter((write) => write.path.endsWith('/quick-sales')).map((w) => w.body);
}

async function fillCustomer(page: Page, name: string, source = 'meta_whatsapp'): Promise<void> {
	const form = saleForm(page);
	await form.getByLabel('Nombre del cliente').fill(name);
	await form.getByLabel(/^Origen/).selectOption(source);
}

async function submitSale(page: Page): Promise<void> {
	await saleForm(page).getByRole('button', { name: 'Registrar venta' }).click();
}

test.describe('dashboard quick sales', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test.beforeEach(async ({ context, baseURL }) => {
		test.skip(
			process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
			'Requires isolated synthetic authentication; never uses a real account.',
		);
		await signIn(context, baseURL!, CANONICAL_ADMIN_ACCESS_TOKEN);
	});

	test('records a sale without an invitation at the current price, paid in full', async ({
		page,
	}, testInfo) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		await expect(page.getByText('Aún no hay ventas para resumir.')).toBeVisible();
		await page.screenshot({
			path: testInfo.outputPath('quick-sale-empty.png'),
			fullPage: true,
		});

		await expect(saleForm(page).getByLabel('Invitación (opcional)')).toHaveValue('');
		await fillCustomer(page, 'Ana López');
		await submitSale(page);

		await expect(
			page.getByRole('status').filter({ hasText: 'Venta CMQ-0001 registrada.' }),
		).toBeVisible();
		expect(creates(backend)).toEqual([
			expect.objectContaining({
				customerName: 'Ana López',
				packageId: 'completa',
				chargedAmount: 999,
				amountPaid: 999,
				saleSource: 'meta_whatsapp',
				isRetroactive: false,
			}),
		]);
		expect(creates(backend)[0]).not.toHaveProperty('invitationId');
		const item = saleItem(page, 'CMQ-0001');
		await expect(item).toContainText('Pagada');
		await expect(item).toContainText('sin invitación');
		await expect(page.getByRole('region', { name: 'Resumen de ventas' })).toContainText('$999');
		// The form starts over, ready for the next sale.
		await expect(saleForm(page).getByLabel('Nombre del cliente')).toHaveValue('');
		await page.screenshot({
			path: testInfo.outputPath('quick-sale-recorded.png'),
			fullPage: true,
		});
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
			true,
		);
	});

	test('records a deposit and then the rest of the payment', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Brenda Ruiz', 'referral');
		await form.getByRole('combobox', { name: 'Pago', exact: true }).selectOption('partial');
		await form.getByLabel('Monto pagado').fill('500');
		await submitSale(page);

		const item = saleItem(page, 'CMQ-0001');
		await expect(item).toContainText('Pago parcial');
		await expect(item).toContainText('pagado $500');
		expect(creates(backend)[0]).toMatchObject({ chargedAmount: 999, amountPaid: 500 });

		await item.getByRole('button', { name: 'Registrar pago' }).click();
		const panel = page.getByRole('form', { name: 'Pago de CMQ-0001' });
		await panel.getByLabel('Monto del pago').fill('2000');
		await panel.getByRole('button', { name: 'Registrar pago' }).click();
		await expect(panel.getByRole('alert')).toContainText(
			'El pago rebasa lo que falta por cobrar.',
		);
		await panel.getByLabel('Monto del pago').fill('499');
		await panel.getByRole('button', { name: 'Registrar pago' }).click();

		await expect(
			page.getByRole('status').filter({ hasText: 'registrado en CMQ-0001' }),
		).toBeVisible();
		await expect(item).toContainText('Pagada');
		expect(backend.writes.at(-1)?.body).toMatchObject({ action: 'payment', amount: 499 });
	});

	test('records a discount below the catalog price', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Carla Méndez');
		await form.getByLabel('Paquete').selectOption('completa');
		await expect(form.getByLabel('Precio cobrado')).toHaveValue('999');
		await form.getByLabel('Precio cobrado').fill('1.899');
		await expect(form.getByText('Descuento de $400 sobre $2,299')).toBeVisible();
		await submitSale(page);

		await expect(saleItem(page, 'CMQ-0001')).toContainText('(descuento $400)');
		expect(creates(backend)[0]).toMatchObject({ packageId: 'completa', chargedAmount: 1899 });
		await expect(page.getByRole('region', { name: 'Resumen de ventas' })).toContainText('$400');
	});

	test('proposes the price of the day the client wrote', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Lucía Ortega');
		await form.getByLabel('Paquete').selectOption('completa');
		await expect(form.getByRole('button', { name: 'Precio vigente $999' })).toHaveAttribute(
			'aria-pressed',
			'true',
		);
		await form.getByRole('button', { name: 'Precio regular $2,299' }).click();
		await expect(form.getByLabel('Precio cobrado')).toHaveValue('2299');
		await form.getByLabel('Día en que escribió el cliente').fill('2026-12-15');
		await expect(form.getByRole('button', { name: 'Precio de ese día $899' })).toBeVisible();
		await expect(form.getByLabel('Precio cobrado')).toHaveValue('899');
		await expect(form.getByText('Descuento de $1,400 sobre $2,299')).toBeVisible();
		await submitSale(page);

		await expect(saleItem(page, 'CMQ-0001')).toContainText('(descuento $1,400)');
		expect(creates(backend)[0]).toMatchObject({ packageId: 'completa', chargedAmount: 899 });
		const recent = page.getByRole('region', { name: 'Ventas recientes' });
		await expect(recent.getByRole('link', { name: 'Pedidos' })).toHaveAttribute(
			'href',
			'/dashboard/pedidos',
		);
	});

	test('records an off-catalog price without a discount', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Diana Soto', 'meta_instagram');
		await form.getByLabel('Paquete').selectOption('custom');
		await expect(form.getByText('Precio fuera de catálogo, sin descuento.')).toBeVisible();
		await form.getByLabel('Precio cobrado').fill('999');
		await submitSale(page);

		await expect(saleItem(page, 'CMQ-0001')).toContainText('$999');
		await expect(saleItem(page, 'CMQ-0001')).not.toContainText('descuento');
		expect(creates(backend)[0]).toMatchObject({ packageId: 'custom', chargedAmount: 999 });
	});

	test('captures a past sale with an unknown origin and price', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await form.getByLabel('Venta pasada (captura retroactiva)').check();
		await expect(form.getByLabel('Origen (opcional)')).toHaveValue('unknown');
		await form.getByLabel('Nombre del cliente').fill('Elena Vega');
		await form.getByLabel('Precio cobrado (opcional)').fill('');
		await expect(form.getByLabel('Precio cobrado (opcional)')).toHaveAttribute(
			'placeholder',
			'Desconocido',
		);
		await form.getByRole('combobox', { name: 'Pago', exact: true }).selectOption('none');
		await form.getByLabel('Fecha de la venta').fill('2026-03-14');
		await submitSale(page);

		const item = saleItem(page, 'CMQ-0001');
		await expect(item).toContainText('Precio desconocido');
		await expect(item).toContainText('venta pasada');
		await expect(item).toContainText('Desconocido');
		expect(creates(backend)[0]).toMatchObject({
			saleSource: 'unknown',
			chargedAmount: 0,
			amountPaid: 0,
			isRetroactive: true,
			soldAt: '2026-03-14',
		});
	});

	test('opens from an invitation and explains a duplicate sale', async ({ page }) => {
		const backend = await mockSalesApi(page);
		backend.failNextCreate = {
			status: 409,
			message: 'Esta invitación ya tiene la venta CMQ-0099.',
		};
		await openSales(page, `?invitacion=${INVITATION.id}`);
		const form = saleForm(page);
		await expect(form.getByLabel('Invitación (opcional)')).toHaveValue(INVITATION.id);
		await expect(form.getByLabel('Nombre del cliente')).toHaveValue('Laura Ramírez');
		await form.getByLabel(/^Origen/).selectOption('meta_whatsapp');
		await submitSale(page);

		await expect(form.getByRole('alert')).toContainText(
			'Esta invitación ya tiene la venta CMQ-0099.',
		);
		expect(creates(backend)[0]).toMatchObject({ invitationId: INVITATION.id });
		expect(backend.sales).toHaveLength(0);
	});

	test('asks whose sale it is when the email and the phone disagree', async ({
		page,
	}, testInfo) => {
		const backend = await mockSalesApi(page);
		backend.failNextCreate = {
			status: 409,
			code: 'customer_conflict',
			message: 'El correo es de Ana Pérez y el WhatsApp es de Beto Ruiz.',
			details: {
				customers: [
					{ id: 'customer-email', name: 'Ana Pérez', matchedBy: 'email' },
					{ id: 'customer-phone', name: 'Beto Ruiz', matchedBy: 'phone' },
				],
			},
		};
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Ana Pérez');
		await submitSale(page);

		const choice = form.getByRole('group', { name: '¿De quién es la venta?' });
		await expect(choice).toBeVisible();
		// The names decide who owes the money, so none of them may spill out of the box.
		expect(await choice.evaluate((box) => box.scrollWidth <= box.clientWidth)).toBe(true);
		await page.screenshot({
			path: testInfo.outputPath('quick-sale-customer-choice.png'),
			fullPage: true,
		});
		await submitSale(page);
		await expect(form.getByRole('alert')).toContainText('Elija de quién es la venta.');
		expect(creates(backend)).toHaveLength(1);

		await choice.getByRole('radio', { name: /Beto Ruiz/ }).check();
		await submitSale(page);
		await expect(saleItem(page, 'CMQ-0001')).toBeVisible();
		expect(creates(backend)[1]).toMatchObject({ customerId: 'customer-phone' });
	});

	for (const [name, width] of [
		['phone', 375],
		['desktop', 1280],
	] as const) {
		test(`links a sale to its folio and retries its card on a ${name}`, async ({
			page,
		}, testInfo) => {
			await page.setViewportSize({ width, height: 844 });
			const shoot = (step: string) =>
				page.screenshot({
					path: testInfo.outputPath(`folio-${step}-${name}.png`),
					fullPage: true,
				});
			const fits = () =>
				page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
			const backend = await mockSalesApi(page);
			backend.leadCard = { status: 'failed' };
			await openSales(page);
			const form = saleForm(page);
			const folio = form.getByLabel(/^Folio/);

			await folio.fill('CM-ZZ99ZZ');
			await expect(form.getByText(/No existe el folio CM-ZZ99ZZ/)).toBeVisible();
			await expect(folio).toHaveAttribute('aria-invalid', 'true');
			await shoot('refused');
			expect(await fits()).toBe(true);

			await folio.fill('cm-ab12cd');
			await expect(
				form.getByText('Ficha de Gabriela Luna. Llegó por meta / XV diciembre.'),
			).toBeVisible();
			await expect(form.getByLabel(/^Origen/)).toHaveValue('meta_whatsapp');
			await shoot('found');
			await form.getByLabel('Nombre del cliente').fill('Gabriela Luna');
			await submitSale(page);

			await expect(saleItem(page, 'CMQ-0001')).toBeVisible();
			expect(creates(backend)[0]).toMatchObject({ leadCode: 'CM-AB12CD' });
			const notice = page
				.getByRole('alert')
				.filter({ hasText: 'La venta sí quedó guardada' });
			await expect(notice).toBeVisible();
			await shoot('failed');
			expect(await fits()).toBe(true);

			backend.leadCard = { status: 'moved', stage: 'order_confirmed' };
			await notice.getByRole('button', { name: 'Reintentar' }).click();
			await expect(
				page.getByRole('status').filter({ hasText: 'Ficha del cliente:' }),
			).toBeVisible();
			await expect(notice).toHaveCount(0);
			expect(backend.sales).toHaveLength(1);
			await shoot('retried');
		});
	}

	test('keeps the data and the idempotency key after a network error', async ({ page }) => {
		const backend = await mockSalesApi(page);
		backend.failNextCreate = 'abort';
		await openSales(page);
		const form = saleForm(page);
		await fillCustomer(page, 'Fernanda Ortiz');
		await submitSale(page);

		await expect(form.getByRole('alert')).toContainText(
			'No se pudo guardar por un problema de conexión.',
		);
		await expect(form.getByLabel('Nombre del cliente')).toHaveValue('Fernanda Ortiz');
		await submitSale(page);

		await expect(
			page.getByRole('status').filter({ hasText: 'Venta CMQ-0001 registrada.' }),
		).toBeVisible();
		const [first, retry] = creates(backend);
		expect(retry?.idempotencyKey).toBeTruthy();
		expect(retry?.idempotencyKey).toBe(first?.idempotencyKey);
		expect(backend.sales).toHaveLength(1);
	});

	test('explains invalid fields without sending anything', async ({ page }) => {
		const backend = await mockSalesApi(page);
		await openSales(page);
		const form = saleForm(page);
		await form.getByLabel('Correo (opcional)').fill('ana@');
		await form.getByLabel('Precio cobrado').fill('mil');
		await submitSale(page);

		await expect(form.getByText('Revise los campos marcados.')).toBeVisible();
		await expect(form.getByText('Escriba el nombre del cliente.')).toBeVisible();
		await expect(form.getByText('Correo inválido.')).toBeVisible();
		await expect(form.getByText('Elija el origen de la venta.')).toBeVisible();
		await expect(
			form.getByText('Escriba el precio con números, por ejemplo 1899.'),
		).toBeVisible();
		await expect(form.getByLabel('Nombre del cliente')).toHaveAttribute('aria-invalid', 'true');
		expect(backend.writes).toEqual([]);
	});

	test('edits a sale later and marks a test order as QA', async ({ page }, testInfo) => {
		const backend = await mockSalesApi(page, [
			sale(),
			sale({ id: 'order-qa', orderNumber: 'CMQ-0101', customerName: 'Prueba interna' }),
		]);
		await openSales(page);
		const item = saleItem(page, 'CMQ-0100');
		await item.getByRole('button', { name: 'Editar' }).click();
		const edit = page.getByRole('form', { name: 'Editar CMQ-0100' });
		await edit.getByRole('button', { name: 'Guardar cambios' }).click();
		await expect(edit.getByRole('alert')).toContainText('No hay cambios que guardar.');
		await edit.getByLabel('Origen').selectOption('referral');
		await edit.getByRole('button', { name: 'Guardar cambios' }).click();

		await expect(
			page.getByRole('status').filter({ hasText: 'Venta CMQ-0100 actualizada.' }),
		).toBeVisible();
		expect(backend.writes.at(-1)).toMatchObject({
			method: 'PATCH',
			body: { saleSource: 'referral' },
		});
		await expect(item).toContainText('Recomendación');

		const qa = saleItem(page, 'CMQ-0101');
		await qa.getByRole('button', { name: 'Marcar como prueba (QA)' }).click();
		const mark = page.getByRole('form', { name: 'Marcar como prueba CMQ-0101' });
		await mark.getByLabel('Motivo').fill('Pedido de prueba del equipo');
		await page.screenshot({
			path: testInfo.outputPath('quick-sale-mark-test.png'),
			fullPage: true,
		});
		await mark.getByRole('button', { name: 'Marcar como prueba' }).click();

		await expect(qa).toContainText('Prueba (QA)');
		await expect(qa.getByRole('button')).toHaveCount(0);
		expect(backend.writes.at(-1)?.body).toMatchObject({ action: 'mark-test' });
	});

	test('cancels a sale with a partial refund', async ({ page }) => {
		const backend = await mockSalesApi(page, [sale()]);
		await openSales(page);
		const item = saleItem(page, 'CMQ-0100');
		await item.getByRole('button', { name: 'Cancelar o reembolsar' }).click();
		const panel = page.getByRole('form', { name: 'Cancelar CMQ-0100' });
		await panel.getByRole('button', { name: 'Marcar como cancelada' }).click();
		await expect(panel.getByRole('alert')).toContainText(
			'Escriba el motivo (mínimo 3 letras).',
		);
		await panel.getByLabel('Motivo').fill('El cliente canceló el evento');
		await panel.getByLabel('Monto reembolsado').fill('3000');
		await panel.getByRole('button', { name: 'Marcar como cancelada' }).click();
		await expect(panel.getByRole('alert')).toContainText(
			'El reembolso no puede pasar de lo pagado',
		);
		await panel.getByLabel('Monto reembolsado').fill('900');
		await panel.getByRole('button', { name: 'Marcar como cancelada' }).click();

		await expect(item).toContainText('Cancelada');
		await expect(item).toContainText('reembolsado $900');
		await expect(item).toContainText('Motivo: El cliente canceló el evento');
		expect(backend.writes.at(-1)?.body).toEqual({
			action: 'cancel',
			reason: 'El cliente canceló el evento',
			refundedAmount: 900,
		});
		await expect(page.getByText('Aún no hay ventas para resumir.')).toBeVisible();
	});
});

test.describe('dashboard quick sales permissions', () => {
	test('redirects a host away from the sales registry', async ({ context, page, baseURL }) => {
		test.skip(
			process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
			'Requires synthetic authentication.',
		);
		await signIn(context, baseURL!, CANONICAL_HOST_ACCESS_TOKEN);
		await page.goto('/dashboard/ventas');
		await expect(page).toHaveURL(/\/dashboard\/invitados/);
	});
});

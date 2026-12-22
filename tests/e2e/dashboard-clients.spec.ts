import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
	CANONICAL_ADMIN_ACCESS_TOKEN,
	CANONICAL_HOST_ACCESS_TOKEN,
} from '../../scripts/playwright/canonical-host-fixture';
import {
	buildClientDirectory,
	findClient,
	listClients,
	toClientDetail,
	type DirectoryLead,
	type DirectoryOrder,
	type DirectoryRows,
} from '../../src/lib/commercial/client-directory';
import type { LeadConversation } from '../../src/lib/commercial/chats/conversation';
import { parseClientFilter } from '../../src/lib/commercial/client-view';
import { ANDROID_CHAT, IPHONE_CHAT } from '../unit/commercial-chats/chat-samples';

const NOW = '2026-12-21T19:00:00.000Z';
const PAGE = '/dashboard/ventas/nueva';

function lead(id: string, overrides: Partial<DirectoryLead> = {}): DirectoryLead {
	return {
		id,
		leadCode: `CM-${id.toUpperCase()}`,
		customerId: null,
		name: null,
		email: null,
		phone: null,
		phoneE164: null,
		eventType: 'xv',
		eventDate: '2027-04-10',
		channel: 'whatsapp',
		source: 'facebook',
		stage: 'new',
		lostReason: null,
		isPastSale: false,
		createdAt: '2026-12-20T18:00:00.000Z',
		stageChangedAt: null,
		qualifiedAt: null,
		lostAt: null,
		...overrides,
	};
}

function order(id: string, overrides: Partial<DirectoryOrder> = {}): DirectoryOrder {
	return {
		id: `order-${id}`,
		orderNumber: `CMO-20261201-${id.toUpperCase()}`,
		customerId: id,
		leadId: null,
		status: 'deposit_paid',
		eventType: 'boda',
		eventDate: '2027-02-20',
		packageName: 'Invitación Completa',
		totalAmount: 1600,
		amountPaid: 600,
		isCourtesy: false,
		isPastSale: false,
		createdAt: '2026-12-01T18:00:00.000Z',
		soldAt: null,
		cancelledAt: null,
		dataRequestStatus: 'submitted',
		dataSubmittedAt: '2026-12-05T18:00:00.000Z',
		invitationId: `invitation-${id}`,
		invitationStatus: 'published',
		invitationPaid: false,
		packageId: 'complete',
		saleSource: 'referral',
		cancelReason: null,
		refundedAmount: 0,
		updatedAt: '2026-12-05T18:00:00.000Z',
		...overrides,
	};
}

const customer = (id: string, name: string) => ({
	id,
	name,
	email: null,
	phoneE164: null,
	createdFromLeadId: null,
	createdAt: '2026-12-01T18:00:00.000Z',
});

function seedRows(): DirectoryRows {
	const settled = Array.from({ length: 24 }, (_, index) => `done${index}`);
	return {
		leads: [
			lead('ab12cd', { name: 'Gabriela Luna', phone: '6681234567' }),
			lead('xx00xx'),
			lead('old111', { customerId: 'mariana', createdAt: '2026-11-28T18:00:00.000Z' }),
		],
		customers: [
			customer('mariana', 'Mariana Torres'),
			customer('paid', 'Lucía Ortega'),
			...settled.map((id, index) => customer(id, `Clienta entregada ${index + 1}`)),
		],
		orders: [
			order('mariana'),
			order('paid', { status: 'paid', amountPaid: 1600 }),
			...settled.map((id) =>
				order(id, { status: 'paid', amountPaid: 1600, invitationPaid: true }),
			),
		],
	};
}

interface Backend {
	rows: DirectoryRows;
	stages: unknown[];
	conversations: LeadConversation[];
	fail: { list: boolean; detail: boolean; payments: boolean };
	signedOut: boolean;
}

async function mockClientsApi(page: Page, rows = seedRows()): Promise<Backend> {
	const backend: Backend = {
		rows,
		stages: [],
		conversations: [],
		fail: { list: false, detail: false, payments: false },
		signedOut: false,
	};
	const failure = (status: number) => ({
		status,
		json: { success: false, error: { code: 'error', message: 'Falla simulada.' } },
	});
	await page.route('**/api/dashboard/commercial/clients**', async (route) => {
		if (backend.signedOut) return route.fulfill(failure(401));
		const params = new URL(route.request().url()).searchParams;
		const now = new Date(NOW);
		const entries = buildClientDirectory(backend.rows, now);
		const reference = params.get('cliente');
		if (reference) {
			if (backend.fail.detail) return route.fulfill(failure(500));
			const entry = findClient(entries, reference);
			if (!entry) return route.fulfill(failure(404));
			return route.fulfill({
				json: { success: true, data: toClientDetail(entry, backend.conversations) },
			});
		}
		if (backend.fail.list) return route.fulfill(failure(500));
		const list = listClients(entries, {
			filter: parseClientFilter(params.get('filtro')),
			query: params.get('q') ?? '',
			offset: Number(params.get('offset')),
			now,
		});
		return route.fulfill({ json: { success: true, data: { ...list, currentPrice: 999 } } });
	});
	await page.route('**/api/dashboard/commercial/orders/*/detail', (route) =>
		route.fulfill(
			backend.fail.payments
				? failure(500)
				: {
						json: {
							success: true,
							data: {
								payments: [
									{
										id: 'payment-1',
										kind: 'deposit',
										amount: 600,
										paidAt: '2026-12-01T18:00:00.000Z',
									},
								],
							},
						},
					},
		),
	);
	await page.route('**/api/dashboard/commercial/lead-records', async (route) => {
		const body = route.request().postDataJSON() as Partial<DirectoryLead> & { leadId: string };
		backend.stages.push(body);
		const target = backend.rows.leads.find((item) => item.id === body.leadId);
		if (target)
			Object.assign(target, {
				stage: body.stage,
				lostReason: body.lostReason ?? null,
				lostAt: NOW,
				stageChangedAt: NOW,
			});
		return route.fulfill({ json: { success: true, data: {} } });
	});
	return backend;
}

/** Leads by folio or phone, and one stored summary per lead and channel, as the database does. */
async function mockChatsApi(page: Page, backend: Backend): Promise<string[]> {
	const sent: string[] = [];
	await page.route('**/api/dashboard/commercial/lead-ad-codes', (route) =>
		route.fulfill({ json: { success: true, data: [] } }),
	);
	await page.route('**/api/dashboard/commercial/lead-records?q=*', (route) => {
		const query = new URL(route.request().url()).searchParams.get('q') ?? '';
		const found = backend.rows.leads.filter(
			(item) => item.leadCode === query || item.phoneE164 === query,
		);
		return route.fulfill({ json: { success: true, data: found } });
	});
	await page.route('**/api/dashboard/commercial/lead-conversations', (route) => {
		const body = route.request().postDataJSON() as Omit<LeadConversation, 'id' | 'capturedAt'>;
		sent.push(route.request().postData() ?? '');
		const id = `${body.leadId}-${body.channel}`;
		const saved = { ...body, id, capturedAt: NOW };
		backend.conversations = [
			saved,
			...backend.conversations.filter((other) => other.id !== id),
		];
		return route.fulfill({ status: 201, json: { success: true, data: saved } });
	});
	return sent;
}

async function zipOf(name: string, text: string): Promise<Buffer> {
	const writer = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false });
	await writer.add(name, new TextReader(text));
	return Buffer.from(await (await writer.close()).arrayBuffer());
}

async function signIn(context: BrowserContext, baseURL: string, token: string): Promise<void> {
	await context.addCookies([
		{ name: 'sb-access-token', value: token, url: baseURL },
		{ name: 'sb-idle-seen', value: String(Math.floor(Date.now() / 1000)), url: baseURL },
	]);
}

async function openPage(page: Page, query = ''): Promise<void> {
	await page.clock.setFixedTime(NOW);
	await page.goto(PAGE + query);
	await expect(page.locator('.clients[data-ready="true"]')).toBeVisible();
}

const cards = (page: Page) => page.getByRole('list', { name: 'Clientes' }).getByRole('listitem');
const card = (page: Page, name: string) => cards(page).filter({ hasText: name });
const chip = (page: Page, name: RegExp) =>
	page.getByRole('group', { name: 'Filtrar clientes' }).getByRole('button', { name });
const title = (page: Page, name: string) =>
	page.getByRole('region', { name: 'Cliente', exact: true }).getByRole('heading', { name });

/** Nothing overflows sideways, and every control on screen can be tapped. */
async function expectUsable(page: Page): Promise<void> {
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
		true,
	);
	const small = await page
		.locator('.clients :is(button, a, input, select):visible')
		.evaluateAll((controls) =>
			controls
				.filter((control) => {
					// A radio or a checkbox is tapped through the label around it.
					const target = control.closest('label') ?? control;
					return target.getBoundingClientRect().height < 44;
				})
				.map((control) => control.textContent),
		);
	expect(small).toEqual([]);
}

test.describe('dashboard clients', () => {
	test.beforeEach(async ({ context, baseURL }) => {
		test.skip(
			process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
			'Requires isolated synthetic authentication; never uses a real account.',
		);
		await signIn(context, baseURL!, CANONICAL_ADMIN_ACCESS_TOKEN);
	});

	test('goes from the list to a client and back on a phone', async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 375, height: 760 });
		await mockClientsApi(page);
		await openPage(page);

		await expect(cards(page)).toHaveCount(3);
		await expect(page.getByText('Precio vigente de Invitación Completa: $999')).toBeVisible();
		await expect(card(page, 'Lucía Ortega').getByRole('link')).toHaveAttribute(
			'href',
			'/dashboard/invitaciones/invitation-paid',
		);
		await expectUsable(page);
		await page.screenshot({
			path: testInfo.outputPath('clients-list-phone.png'),
			fullPage: true,
		});

		await chip(page, /^Todas/).click();
		await expect(cards(page)).toHaveCount(20);
		await page.getByRole('button', { name: 'Ver más' }).click();
		await expect(cards(page)).toHaveCount(27);
		await expect(cards(page).nth(20).getByRole('button')).toBeFocused();

		const last = cards(page).last();
		const name = await last.getByRole('heading').innerText();
		await last.getByRole('button').scrollIntoViewIfNeeded();
		const position = await page.evaluate(() => window.scrollY);
		expect(position).toBeGreaterThan(500);
		await last.getByRole('button').click();
		await expect(title(page, name)).toBeFocused();
		await expect(page).toHaveURL(/filtro=todas&cliente=/);
		await expect(cards(page).first()).toBeHidden();

		await page.getByRole('button', { name: 'Volver a la lista' }).click();
		await expect(page).toHaveURL(/filtro=todas$/);
		await expect(cards(page)).toHaveCount(27);
		await expect(last.getByRole('button')).toBeFocused();
		expect(Math.abs((await page.evaluate(() => window.scrollY)) - position)).toBeLessThan(5);
	});

	test('shows a published invitation with a balance, and retries its payments alone', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: 375, height: 760 });
		const backend = await mockClientsApi(page);
		backend.fail.payments = true;
		await openPage(page, '?filtro=por-cobrar&cliente=CMO-20261201-MARIANA');

		await expect(title(page, 'Mariana Torres')).toBeVisible();
		const panel = page.getByRole('region', { name: 'Cliente', exact: true });
		await expect(panel.getByText('Publicada, falta el pago').first()).toBeVisible();
		await expect(panel.getByText('Dio anticipo, debe $1,000').first()).toBeVisible();
		await expect(panel.locator('[aria-current="step"]')).toContainText('Pagada');
		await expect(panel.getByRole('link', { name: 'Registrar pago' })).toBeVisible();

		await expect(panel.getByText('No se pudieron cargar los pagos.')).toBeVisible();
		backend.fail.payments = false;
		await panel.getByRole('button', { name: 'Reintentar los pagos' }).click();
		await expect(panel.getByRole('list', { name: 'Pagos' })).toContainText('Anticipo · $600');
		await expectUsable(page);
		await page.screenshot({
			path: testInfo.outputPath('clients-detail-phone.png'),
			fullPage: true,
		});

		await page.getByRole('button', { name: 'Volver a la lista' }).click();
		await expect(cards(page)).toHaveCount(1);
	});

	test('keeps list and client side by side, and saves why a prospect did not buy', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const backend = await mockClientsApi(page);
		await openPage(page);
		await card(page, 'Gabriela Luna').getByRole('button').click();
		await expect(title(page, 'Gabriela Luna')).toBeFocused();
		await expect(card(page, 'Gabriela Luna')).toBeVisible();
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('clients-desktop.png'), fullPage: true });

		await page.getByRole('button', { name: 'Le interesa' }).click();
		await expect(page.getByText('Guardado: le interesa.')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Le interesa' })).toHaveCount(0);

		await page.getByRole('button', { name: 'No compró' }).click();
		await page.getByRole('button', { name: 'Guardar motivo' }).click();
		await expect(page.getByRole('alert')).toContainText('Seleccione el motivo.');
		await page.getByLabel('Motivo').selectOption('price');
		await page.getByRole('button', { name: 'Guardar motivo' }).click();
		await expect(page.getByText('Guardado: no compró.')).toBeVisible();
		await expect(page.getByText('No compró: Precio')).toBeVisible();
		await expect(card(page, 'Gabriela Luna')).toHaveCount(0);
		expect(backend.stages).toEqual([
			{ leadId: 'ab12cd', stage: 'qualified' },
			{ leadId: 'ab12cd', stage: 'lost', lostReason: 'price' },
		]);
	});

	for (const screen of [
		{ name: 'phone', width: 375, height: 760 },
		{ name: 'desktop', width: 1280, height: 800 },
	]) {
		test(`registers WhatsApp chats without sending a message (${screen.name})`, async ({
			page,
		}, testInfo) => {
			await page.setViewportSize(screen);
			const rows = seedRows();
			rows.leads.push(
				lead('prueb1', { name: 'Ana Prueba', phoneE164: '+526675550101' }),
				lead('prueb2', { name: 'Berta Prueba', phoneE164: '+526675550102' }),
			);
			const backend = await mockClientsApi(page, rows);
			const sent = await mockChatsApi(page, backend);
			const texts: string[] = [];
			page.on('request', (request) => texts.push(request.url() + (request.postData() ?? '')));
			await openPage(page);
			await page.getByText('Registrar un chat', { exact: true }).click();
			const form = page.getByRole('form', { name: 'Registrar un chat' });
			const upload = form.getByLabel('Archivo del chat (opcional)');

			await upload.setInputFiles({
				name: 'notas.txt',
				mimeType: 'text/plain',
				buffer: Buffer.from('leche\npan'),
			});
			await expect(
				form.getByText('No se entendió el archivo y no se guardó nada'),
			).toBeVisible();

			const android = 'Chat de WhatsApp con +52 667 555 0101.txt';
			await upload.setInputFiles({
				name: android,
				mimeType: 'text/plain',
				buffer: Buffer.from(ANDROID_CHAT),
			});
			await expect(form.getByRole('radio', { name: /CM-PRUEB1/ })).toBeChecked();
			await expect(form.getByLabel('¿Quién es Celebra-me en este chat?')).toHaveValue(
				'Celebra-me',
			);
			await expectUsable(page);
			await form.screenshot({ path: testInfo.outputPath(`chat-form-${screen.name}.png`) });
			await form.getByRole('button', { name: 'Guardar chat' }).click();
			await expect(form.getByText('Chat guardado en la ficha CM-PRUEB1.')).toBeVisible();

			// The same chat again, now inside the .zip: one summary, not two.
			await upload.setInputFiles({
				name: android.replace('.txt', '.zip'),
				mimeType: 'application/zip',
				buffer: await zipOf(android, ANDROID_CHAT),
			});
			await expect(form.getByRole('radio', { name: /CM-PRUEB1/ })).toBeChecked();
			await form.getByRole('button', { name: 'Guardar chat' }).click();
			await expect(form.getByText('Chat guardado en la ficha CM-PRUEB1.')).toBeVisible();
			expect(sent).toHaveLength(2);
			expect(sent[1]).toBe(sent[0]);
			expect(backend.conversations).toHaveLength(1);

			// iPhone calls the file of every chat the same; the .zip names the customer.
			await upload.setInputFiles({
				name: 'WhatsApp Chat - +52 667 555 0102.zip',
				mimeType: 'application/zip',
				buffer: await zipOf('_chat.txt', IPHONE_CHAT),
			});
			await expect(form.getByRole('radio', { name: /CM-PRUEB2/ })).toBeChecked();
			await form.getByRole('button', { name: 'Guardar chat' }).click();
			await expect(form.getByText('Chat guardado en la ficha CM-PRUEB2.')).toBeVisible();

			for (const words of ['colores rosa', 'me recomendó', 'no abre', 'Te paso'])
				expect(texts.filter((text) => decodeURIComponent(text).includes(words))).toEqual(
					[],
				);

			backend.conversations = backend.conversations.filter(
				({ leadId }) => leadId === 'prueb1',
			);
			await openPage(page, '?cliente=CM-PRUEB1');
			const chats = page.getByRole('region', { name: 'Chats' });
			await expect(chats.getByText('Precio', { exact: false })).toBeVisible();
			await chats.scrollIntoViewIfNeeded();
			await expectUsable(page);
			await chats.screenshot({ path: testInfo.outputPath(`chat-panel-${screen.name}.png`) });
		});
	}

	test('searches everyone and explains a search without results', async ({ page }) => {
		await mockClientsApi(page);
		await openPage(page);
		const search = page.getByLabel('Buscar cliente');
		await search.fill('668 123 4567');
		await expect(cards(page)).toHaveCount(1);
		await expect(cards(page)).toContainText('Gabriela Luna');
		await search.fill('CM-ZZZZZZ');
		await expect(page.getByText('No existe el folio CM-ZZZZZZ.')).toBeVisible();
		await search.fill('99 88');
		await expect(page.getByText('Al teléfono le faltan números.')).toBeVisible();
		// A search is personal data, so the address never holds it.
		expect(new URL(page.url()).search).toBe('');

		await page.getByRole('button', { name: 'Sin identificar 1' }).click();
		await expect(search).toHaveValue('');
		await expect(cards(page)).toHaveCount(1);
		await expect(cards(page)).toContainText('Prospecto CM-XX00XX');
	});

	test('says when everything is up to date and what comes next', async ({ page }) => {
		const rows = seedRows();
		await mockClientsApi(page, {
			leads: [],
			customers: rows.customers.slice(2, 3),
			orders: rows.orders.slice(2, 3),
		});
		await openPage(page);
		await expect(page.getByRole('heading', { name: 'Todo al día' })).toBeVisible();
		await expect(
			page.getByText('Próximo evento: Clienta entregada 1, 20 feb 2027.'),
		).toBeVisible();
	});

	test('retries the list and the client on their own', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const backend = await mockClientsApi(page);
		backend.fail.list = true;
		backend.fail.detail = true;
		await openPage(page, '?cliente=mariana');
		const panel = page.getByRole('region', { name: 'Cliente', exact: true });
		await expect(panel.getByText('No se pudo cargar a este cliente.')).toBeVisible();
		backend.fail.detail = false;
		await panel.getByRole('button', { name: 'Reintentar' }).click();
		await expect(title(page, 'Mariana Torres')).toBeVisible();
		await expect(page.getByText('No se pudo cargar la lista.')).toBeVisible();
		backend.fail.list = false;
		await page.getByRole('button', { name: 'Reintentar', exact: true }).click();
		await expect(cards(page)).toHaveCount(3);
	});

	test('returns to the same client after the session ends', async ({
		context,
		page,
		baseURL,
	}) => {
		const backend = await mockClientsApi(page);
		const next = `${PAGE}?filtro=por-cobrar&cliente=mariana`;
		backend.signedOut = true;
		const login = page.waitForRequest(
			(request) => new URL(request.url()).pathname === '/login',
		);
		await page.goto(next);
		const { searchParams } = new URL((await login).url());
		expect(searchParams.get('reason')).toBe('session_expired');
		expect(searchParams.get('next')).toBe(next);
		await page.waitForLoadState();

		await context.clearCookies();
		await page.goto(next);
		await expect(page).toHaveURL(`${baseURL}/login?next=${encodeURIComponent(next)}`);
		await expect(page.locator('.auth-shell')).toHaveAttribute('data-next', next);
	});

	for (const path of ['ventas', 'pedidos', 'fichas'])
		test(`offers the new screen from ${path}`, async ({ page }) => {
			await page.goto(`/dashboard/${path}`);
			await expect(page.getByRole('link', { name: 'Probar la nueva' })).toHaveAttribute(
				'href',
				PAGE,
			);
		});
});

test('keeps a host out of the clients screen', async ({ context, page, baseURL }) => {
	test.skip(
		process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
		'Requires synthetic authentication.',
	);
	await signIn(context, baseURL!, CANONICAL_HOST_ACCESS_TOKEN);
	await page.goto(PAGE);
	await expect(page).toHaveURL(/\/dashboard\/invitados/);
});

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
	CANONICAL_ADMIN_ACCESS_TOKEN,
	CANONICAL_HOST_ACCESS_TOKEN,
} from '../../scripts/playwright/canonical-host-fixture';
import { ANA, createInboxBackend, INBOX_NOW, LUIS, SOFIA } from '../helpers/whatsapp-inbox';

const PAGE = '/dashboard/whatsapp';
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

const PIXEL = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
	'base64',
);

/** A tenth of a second of silence. */
function silence(): Buffer {
	const samples = 800;
	const file = Buffer.alloc(44 + samples, 128);
	file.write('RIFF', 0);
	file.writeUInt32LE(36 + samples, 4);
	file.write('WAVEfmt ', 8);
	file.writeUInt32LE(16, 16);
	file.writeUInt16LE(1, 20);
	file.writeUInt16LE(1, 22);
	file.writeUInt32LE(8000, 24);
	file.writeUInt32LE(8000, 28);
	file.writeUInt16LE(1, 32);
	file.writeUInt16LE(8, 34);
	file.write('data', 36);
	file.writeUInt32LE(samples, 40);
	return file;
}

/** Stands in for the inbox, so no test reads a real chat or sends a message. */
async function mockInbox(page: Page) {
	const backend = createInboxBackend();
	const files = { areStored: true };
	await page.route('**/api/dashboard/commercial/clients?cliente=*', (route) =>
		route.fulfill(backend.handle('GET', route.request().url())),
	);
	await page.route('**/api/dashboard/whatsapp/**', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		if (url.pathname.endsWith('/media') && files.areStored) {
			const isPhoto = request.resourceType() === 'image';
			return route.fulfill({
				contentType: isPhoto ? 'image/png' : 'audio/wav',
				body: isPhoto ? PIXEL : silence(),
			});
		}
		const body = request.method() === 'POST' ? request.postDataJSON() : undefined;
		return route.fulfill(backend.handle(request.method(), request.url(), body));
	});
	return { backend, files };
}

async function signIn(context: BrowserContext, baseURL: string, token: string): Promise<void> {
	await context.addCookies([
		{ name: 'sb-access-token', value: token, url: baseURL },
		{ name: 'sb-idle-seen', value: String(Math.floor(Date.now() / 1000)), url: baseURL },
	]);
}

async function openPage(page: Page, query = ''): Promise<void> {
	await page.clock.setFixedTime(INBOX_NOW);
	await page.goto(PAGE + query);
	await expect(page.locator('.inbox[data-ready="true"]')).toBeVisible();
}

const chats = (page: Page) => page.getByRole('region', { name: 'Lista de chats' });
const chat = (page: Page, name: string) => chats(page).getByRole('button', { name });
const thread = (page: Page) => page.getByRole('region', { name: 'Chat', exact: true });
const reply = (page: Page) => page.getByRole('textbox', { name: 'Su respuesta' });

/** The page itself never scrolls, and every control on screen can be tapped. */
async function expectUsable(page: Page): Promise<void> {
	const overflow = await page.evaluate(() => {
		const { scrollWidth, scrollHeight } = document.documentElement;
		return [scrollWidth - innerWidth, scrollHeight - innerHeight];
	});
	expect(Math.max(...overflow)).toBeLessThanOrEqual(0);
	const small = await page
		.locator('.inbox :is(button, a, textarea, input):visible')
		.evaluateAll((controls) =>
			controls
				.filter((control) => control.getBoundingClientRect().height < 44)
				.map((control) => control.textContent),
		);
	expect(small).toEqual([]);
}

test.describe('dashboard WhatsApp inbox', () => {
	test.beforeEach(async ({ context, baseURL }) => {
		test.skip(
			process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
			'Requires isolated synthetic authentication; never uses a real account.',
		);
		await signIn(context, baseURL!, CANONICAL_ADMIN_ACCESS_TOKEN);
	});

	test('reads a chat, opens its files, replies and goes back on a phone', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize(PHONE);
		const { backend } = await mockInbox(page);
		await openPage(page);
		await expect(chat(page, 'Ana López')).toContainText('3 sin leer');
		await expect(chat(page, 'Ana López')).toContainText('Quedan 23 h 30 min');
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-list-phone.png') });

		await chat(page, 'Ana López').click();
		await expect(thread(page).getByRole('heading', { name: 'Ana López' })).toBeFocused();
		await expect(chats(page)).toBeHidden();
		await expect(page.getByRole('button', { name: 'Volver' })).toBeInViewport({ ratio: 1 });
		await expect(page.getByRole('button', { name: 'Enviar' })).toBeInViewport({ ratio: 1 });
		const photo = page.getByRole('img', { name: /Foto de Ana López/ });
		await expect
			.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth))
			.toBe(1);
		const photoFits = await photo.evaluate((image) => {
			const bubble = image.closest('.inbox__message')!.getBoundingClientRect();
			return image.getBoundingClientRect().right <= bubble.right;
		});
		expect(photoFits).toBe(true);
		await page.getByRole('button', { name: /Escuchar audio/ }).click();
		await expect(page.locator('audio')).toBeFocused();
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-chat-phone.png') });

		await expect(thread(page).getByRole('link', { name: /Llegó del anuncio/ })).toContainText(
			'«XV años: invitación con pase QR»',
		);
		await page.getByRole('button', { name: 'Demos', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Demo graduación' })).toBeInViewport({
			ratio: 1,
		});
		await expect(page.locator('.inbox__message').last()).toBeInViewport({ ratio: 1 });
		await expectUsable(page);
		await page.getByRole('button', { name: 'Precio', exact: true }).click();
		await expect(reply(page)).toHaveValue(/Invitación Completa/);
		await expect(reply(page)).toBeFocused();
		await expect(page.getByRole('button', { name: 'Enviar' })).toBeInViewport({ ratio: 1 });
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-ready-reply-phone.png') });
		expect(backend.replies).toHaveLength(0);

		await reply(page).fill('Claro que sí, le ayudo.');
		await page.getByRole('button', { name: 'Enviar' }).click();
		await expect(page.getByText('Mensaje enviado.')).toBeVisible();
		await expect(thread(page).getByText('Claro que sí, le ayudo.')).toBeInViewport();
		expect(backend.replies).toHaveLength(1);

		await page.getByRole('button', { name: 'Volver' }).click();
		await expect(chat(page, 'Ana López')).toBeFocused();
		await expect(chat(page, 'Ana López')).not.toContainText('sin leer');

		await expect(page.getByRole('button', { name: /^Sin contestar/ })).toContainText('1');
		await page.getByRole('button', { name: /^Por vencer/ }).click();
		await expect(chats(page).getByRole('listitem')).toHaveCount(1);
		await chat(page, 'Luis Ortega').click();
		await page.getByRole('button', { name: 'Ver ficha' }).click();
		await expect(thread(page).getByText('Aún no tiene pedido.')).toBeVisible();
		await expect(thread(page).getByRole('link', { name: 'Registrar pedido' })).toBeVisible();
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-record-phone.png') });
		await page.getByRole('button', { name: 'Volver' }).click();
		await page.getByRole('button', { name: /^Todos/ }).click();

		await page.getByRole('searchbox', { name: 'Buscar chat' }).fill('614 000 0002');
		await expect(chats(page).getByRole('listitem')).toHaveCount(1);
		await expect(chat(page, 'Luis Ortega')).toBeVisible();
		await expectUsable(page);
		await page.getByRole('searchbox', { name: 'Buscar chat' }).fill('nadie');
		await expect(chats(page).getByText(/Ningún chat coincide con «nadie»/)).toBeVisible();
	});

	test('says on every page of the panel that someone wrote', async ({ page }, testInfo) => {
		const { backend } = await mockInbox(page);
		const notice = page.getByRole('link', { name: 'WhatsApp: 3 nuevos' });
		const menu = page.getByRole('navigation').getByRole('link', { name: /WhatsApp.*sin leer/ });
		for (const [name, size] of Object.entries({ phone: PHONE, desktop: DESKTOP })) {
			await page.setViewportSize(size);
			await page.goto('/dashboard/invitados');
			await expect(notice).toBeInViewport({ ratio: 1 });
			await expect(page).toHaveTitle(/^\(3\) /);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
			).toBeLessThanOrEqual(0);
			await page.screenshot({ path: testInfo.outputPath(`unread-notice-${name}.png`) });
		}
		await expect(menu).toContainText('3');

		await notice.click();
		await chat(page, 'Ana López').click();
		await expect(menu).toHaveCount(0);
		await expect(page).toHaveTitle(/^(?!\()/);

		await page.goto('/dashboard/invitados');
		await expect.poll(() => backend.calls.at(-1)).toBe('GET unread');
		await expect(page.locator('[data-whatsapp-unread-link]')).toBeHidden();
		backend.receive(LUIS, 'Hola, ¿siguen ahí?');
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
		await expect(page.getByRole('link', { name: 'WhatsApp: 1 nuevo' })).toBeVisible();
	});

	test('keeps list and chat side by side, and locks the reply after 24 hours', async ({
		page,
	}, testInfo) => {
		await page.setViewportSize(DESKTOP);
		await mockInbox(page);
		await openPage(page, `?chat=${LUIS}`);
		await expect(page.getByRole('button', { name: 'Enviar' })).toBeInViewport({ ratio: 1 });
		await expect(thread(page).getByRole('link', { name: 'Abrir la ficha' })).toHaveAttribute(
			'href',
			'/dashboard/ventas?cliente=lead-luis',
		);
		await expect(thread(page).getByRole('button', { name: /Ver video de Luis/ })).toBeVisible();
		const quote = thread(page).getByRole('button', { name: /En respuesta a usted/ });
		await expect(quote).toContainText('Con gusto le mando el catálogo de demos');
		await quote.click();
		await expect(thread(page).locator('.inbox__message:focus')).toContainText('Entregado');
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-desktop.png') });

		await chat(page, 'Sofía Martínez').click();
		await expect(page).toHaveURL(new RegExp(SOFIA));
		await expect(thread(page).getByText(/Pasaron más de 24 horas/)).toBeVisible();
		await expect(reply(page)).not.toBeEditable();
		await expect(page.getByRole('button', { name: 'Enviar' })).toBeDisabled();
		await expect(page.getByRole('group', { name: 'Respuestas listas' })).toBeHidden();
		const record = page.getByRole('complementary', { name: 'Ficha en Ventas' });
		await expect(record.getByText('P-0007 · Invitación Completa')).toBeVisible();
		await expect(record.getByRole('link', { name: 'Registrar pago' })).toBeVisible();
		await expect(record.getByRole('button', { name: 'Ocultar' })).toBeHidden();
		await expectUsable(page);
		await page.screenshot({ path: testInfo.outputPath('inbox-closed-desktop.png') });
	});

	test('says why a file or a reply failed, and creates the record', async ({ page }) => {
		await page.setViewportSize(DESKTOP);
		const { backend, files } = await mockInbox(page);
		files.areStored = false;
		backend.replyWith.push({ outcome: 'failed', message: 'La clave de WhatsApp venció.' });
		await openPage(page, `?chat=${ANA}`);
		await expect(thread(page).getByText(/Falta crear el almacén/)).toBeVisible();

		await reply(page).fill('Hola');
		await page.keyboard.press('Control+Enter');
		await expect(page.getByRole('alert')).toContainText('La clave de WhatsApp venció.');
		await expect(reply(page)).toHaveValue('Hola');

		await page.getByRole('button', { name: 'Crear la ficha' }).click();
		await expect(page.getByRole('link', { name: 'Abrir la ficha' })).toBeFocused();
	});

	test('answers nobody but an administrator', async ({ page, context, baseURL }) => {
		await context.clearCookies();
		const read = () => context.request.get(`${baseURL}/api/dashboard/whatsapp/chats`);
		expect((await read()).status()).toBe(401);
		await signIn(context, baseURL!, CANONICAL_HOST_ACCESS_TOKEN);
		expect((await read()).status()).toBe(403);
		await page.goto(PAGE);
		await expect(page).toHaveURL(/\/dashboard\/invitados/);
	});
});

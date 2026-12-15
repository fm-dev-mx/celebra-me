import {
	chromium,
	expect,
	test,
	type Browser,
	type BrowserContext,
	type BrowserContextOptions,
	type Page,
} from '@playwright/test';
import {
	CANONICAL_DOOR_PASSES,
	CANONICAL_DOOR_RESET_PATH,
	CANONICAL_DOOR_TOKEN,
} from '../../scripts/playwright/canonical-door-fixture';
import { buildDoorPassUrl } from '../../src/lib/door/door-pass-qr';
import { writeQrCameraClip } from './harness/fake-camera-video';

/**
 * The door (/puerta) on the phones that open the host's link: Pixel 7, iPhone 14 and the browser
 * inside WhatsApp (see the projects in `playwright.memories.config.ts`). Every project runs on
 * Chromium because only Chromium can play a fake camera; the iPhone and WhatsApp projects still
 * reproduce the screen, touch input and user agent. The event is the canonical door fixture, which
 * stands for any event with a door, so no invitation slug is involved.
 */

const FIXTURE_ORIGIN = 'http://127.0.0.1:54321';
const { open, used, foreign } = CANONICAL_DOOR_PASSES;
const NARROW_VIEWPORT = { width: 375, height: 812 };

/** The project's device options as Playwright hands them to a test. */
type PhoneFixtures = Pick<
	BrowserContextOptions,
	| 'viewport'
	| 'userAgent'
	| 'isMobile'
	| 'hasTouch'
	| 'deviceScaleFactor'
	| 'locale'
	| 'timezoneId'
> & { baseURL: string | undefined };

test.describe('Door on phones', () => {
	test.skip(
		process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES !== 'true',
		'Needs the canonical door event served by the fixture transport.',
	);

	let browser: Browser | null = null;
	let context: BrowserContext | null = null;

	test.beforeEach(async ({ request }) => {
		const reset = await request.post(`${FIXTURE_ORIGIN}${CANONICAL_DOOR_RESET_PATH}`);
		expect(reset.status()).toBe(204);
	});

	test.afterEach(async () => {
		await context?.close();
		await browser?.close();
		context = null;
		browser = null;
	});

	/** A phone context of the running project whose camera shows the pass `inviteId`. */
	async function openPhone(
		fixtures: {
			baseURL: string;
			outputPath: (name: string) => string;
			device: BrowserContextOptions;
		},
		inviteId: string,
		viewport?: { width: number; height: number },
	): Promise<Page> {
		const file = fixtures.outputPath('pass.y4m');
		writeQrCameraClip(file, buildDoorPassUrl(fixtures.baseURL, inviteId));
		browser = await chromium.launch({
			args: [
				'--use-fake-device-for-media-stream',
				'--use-fake-ui-for-media-stream',
				`--use-file-for-fake-video-capture=${file}`,
			],
		});
		context = await browser.newContext({
			...fixtures.device,
			...(viewport ? { viewport } : {}),
			baseURL: fixtures.baseURL,
			permissions: ['camera'],
		});
		return context.newPage();
	}

	async function openDoorLink(page: Page): Promise<void> {
		await page.goto(`/puerta/${CANONICAL_DOOR_TOKEN}`);
		await expect(page).toHaveURL(/\/puerta$/u);
	}

	async function expectNoHorizontalOverflow(page: Page): Promise<void> {
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow).toBeLessThanOrEqual(0);
	}

	async function checkedInOf(page: Page, inviteId: string): Promise<number> {
		const response = await page.request.get(`/api/puerta/guest?inviteId=${inviteId}`);
		expect(response.status()).toBe(200);
		const body = (await response.json()) as { data?: { guest: { checkedInCount: number } } };
		return (body.data ?? (body as unknown as { guest: { checkedInCount: number } })).guest
			.checkedInCount;
	}

	test('opens the link, scans, registers the arrival and takes it back', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await openPhone(
			{
				baseURL: baseURL!,
				outputPath: (name) => testInfo.outputPath(name),
				device: {
					viewport,
					userAgent,
					isMobile,
					hasTouch,
					deviceScaleFactor,
					locale,
					timezoneId,
				},
			},
			open.inviteId,
		);
		await openDoorLink(page);
		await page.getByRole('button', { name: 'Escanear QR' }).click();

		await expect(page.getByRole('heading', { name: open.fullName })).toBeVisible();
		await expect(page.getByText('Pase válido')).toBeVisible();
		await page.getByRole('button', { name: /^Registrar \d+ persona/u }).click();

		const arrived = page.getByRole('alert');
		await expect(arrived.getByText('Adelante')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);
		await expectNoHorizontalOverflow(page);

		await page.getByRole('button', { name: 'Deshacer' }).click();
		await expect(page.getByRole('alert').getByText('Entrada deshecha')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	test('shows an expired door link without opening the door', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await openPhone(
			{
				baseURL: baseURL!,
				outputPath: (name) => testInfo.outputPath(name),
				device: {
					viewport,
					userAgent,
					isMobile,
					hasTouch,
					deviceScaleFactor,
					locale,
					timezoneId,
				},
			},
			open.inviteId,
		);
		const expired = await page.goto('/puerta/vencido-vencido-vencido-vencido-vencido-00');
		expect(expired?.status()).toBe(404);
		await expect(
			page.getByRole('heading', { name: 'Este enlace ya no es válido' }),
		).toBeVisible();
		await expectNoHorizontalOverflow(page);

		// Without the cookie the door itself stays closed.
		const door = await page.goto('/puerta');
		expect(door?.status()).toBe(401);
		await expect(page.getByRole('button', { name: 'Escanear QR' })).toHaveCount(0);
	});

	test('stops a pass from another event on the phone', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await openPhone(
			{
				baseURL: baseURL!,
				outputPath: (name) => testInfo.outputPath(name),
				device: {
					viewport,
					userAgent,
					isMobile,
					hasTouch,
					deviceScaleFactor,
					locale,
					timezoneId,
				},
			},
			foreign.inviteId,
		);
		await openDoorLink(page);
		await page.getByRole('button', { name: 'Escanear QR' }).click();

		const alert = page.getByRole('alert');
		await expect(alert.getByText('No está en la lista')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	/** Opens the door, scans the `open` pass and waits for the register button. */
	async function scanOpenPass(
		fixtures: PhoneFixtures,
		testInfo: { outputPath: (name: string) => string },
	): Promise<Page> {
		const page = await openPhone(
			{
				baseURL: fixtures.baseURL!,
				outputPath: (name) => testInfo.outputPath(name),
				device: {
					viewport: fixtures.viewport,
					userAgent: fixtures.userAgent,
					isMobile: fixtures.isMobile,
					hasTouch: fixtures.hasTouch,
					deviceScaleFactor: fixtures.deviceScaleFactor,
					locale: fixtures.locale,
					timezoneId: fixtures.timezoneId,
				},
			},
			open.inviteId,
		);
		await openDoorLink(page);
		await page.getByRole('button', { name: 'Escanear QR' }).click();
		await expect(page.getByRole('heading', { name: open.fullName })).toBeVisible();
		return page;
	}

	const registerButton = (page: Page) =>
		page.getByRole('button', { name: /^Registrar \d+ persona/u });

	/** Counts the check-ins the phone sends from now on, whether or not they get an answer. */
	function countCheckIns(page: Page): () => number {
		let sent = 0;
		page.on('request', (request) => {
			if (
				request.method() === 'POST' &&
				new URL(request.url()).pathname === '/api/puerta/check-in'
			) {
				sent += 1;
			}
		});
		return () => sent;
	}

	test('cut network while confirming warns, counts nothing and registers once on retry', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await scanOpenPass(
			{
				baseURL,
				viewport,
				userAgent,
				isMobile,
				hasTouch,
				deviceScaleFactor,
				locale,
				timezoneId,
			},
			testInfo,
		);

		await context!.setOffline(true);
		await registerButton(page).click();
		const warning = page.getByRole('alert');
		await expect(warning.getByText('No se pudo confirmar')).toBeVisible();
		await expect(warning.getByText('Adelante')).toHaveCount(0);

		// Nothing was sent, so no false arrival.
		await context!.setOffline(false);
		expect(await checkedInOf(page, open.inviteId)).toBe(0);

		await page.getByRole('button', { name: 'Abrir el pase otra vez' }).click();
		await expect(page.getByRole('heading', { name: open.fullName })).toBeVisible();
		const checkInsSent = countCheckIns(page);
		await registerButton(page).click();
		await expect(page.getByRole('alert').getByText('Adelante')).toBeVisible();
		expect(checkInsSent()).toBe(1);
		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);
	});

	test('lost reply after the write never double counts when the pass is reopened', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await scanOpenPass(
			{
				baseURL,
				viewport,
				userAgent,
				isMobile,
				hasTouch,
				deviceScaleFactor,
				locale,
				timezoneId,
			},
			testInfo,
		);

		// The server registers the arrival, but the answer never reaches the phone.
		const checkInsSent = countCheckIns(page);
		await context!.route('**/api/puerta/check-in', async (route) => {
			await route.fetch();
			await route.abort('connectionreset');
		});
		await registerButton(page).click();
		const warning = page.getByRole('alert');
		await expect(warning.getByText('Abra el pase otra vez antes de repetir')).toBeVisible();
		await context!.unroute('**/api/puerta/check-in');

		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);

		// Reopening shows the pass as already complete: there is nothing left to register twice.
		await page.getByRole('button', { name: 'Abrir el pase otra vez' }).click();
		await expect(page.getByRole('alert').getByText('Pase completo')).toBeVisible();
		await expect(registerButton(page)).toHaveCount(0);
		expect(checkInsSent()).toBe(1);
		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);
	});

	test('slow network registers one arrival even with repeated taps', async ({
		baseURL,
		viewport,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await scanOpenPass(
			{
				baseURL,
				viewport,
				userAgent,
				isMobile,
				hasTouch,
				deviceScaleFactor,
				locale,
				timezoneId,
			},
			testInfo,
		);

		const cdp = await context!.newCDPSession(page);
		await cdp.send('Network.enable');
		await cdp.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: 2500,
			downloadThroughput: (50 * 1024) / 8,
			uploadThroughput: (50 * 1024) / 8,
		});

		const checkInsSent = countCheckIns(page);
		const button = registerButton(page);
		const box = (await button.boundingBox())!;
		// Two taps before React can disable the button, then a third on the same spot while the
		// first request is still in flight.
		await button.evaluate((element: HTMLButtonElement) => {
			element.click();
			element.click();
		});
		await expect(page.getByRole('button', { name: 'Registrando…' })).toBeDisabled();
		await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

		await expect(page.getByRole('alert').getByText('Adelante')).toBeVisible({
			timeout: 20_000,
		});
		await cdp.send('Network.emulateNetworkConditions', {
			offline: false,
			latency: 0,
			downloadThroughput: -1,
			uploadThroughput: -1,
		});
		expect(checkInsSent()).toBe(1);
		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);
	});

	test('fits a 375 px screen with the scanner and a result open', async ({
		baseURL,
		userAgent,
		isMobile,
		hasTouch,
		deviceScaleFactor,
		locale,
		timezoneId,
	}, testInfo) => {
		const page = await openPhone(
			{
				baseURL: baseURL!,
				outputPath: (name) => testInfo.outputPath(name),
				device: { userAgent, isMobile, hasTouch, deviceScaleFactor, locale, timezoneId },
			},
			used.inviteId,
			NARROW_VIEWPORT,
		);
		await openDoorLink(page);
		await expectNoHorizontalOverflow(page);

		await page.getByRole('button', { name: 'Escanear QR' }).click();
		await expect(page.getByRole('alert').getByText('Pase completo')).toBeVisible();
		await expectNoHorizontalOverflow(page);
	});
});

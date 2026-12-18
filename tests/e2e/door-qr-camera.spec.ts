import {
	chromium,
	expect,
	test,
	type Browser,
	type BrowserContext,
	type Page,
} from '@playwright/test';
import {
	CANONICAL_DOOR_PASSES,
	CANONICAL_DOOR_RESET_PATH,
	CANONICAL_DOOR_SLUG,
	CANONICAL_DOOR_TOKEN,
} from '../../scripts/playwright/canonical-door-fixture';
import { buildDoorPassUrl } from '../../src/lib/door/door-pass-qr';
import { writeQrCameraClip } from './harness/fake-camera-video';

/**
 * The door (/puerta) reading a real QR through a real camera stream. Chromium runs with a fake
 * camera that plays a video generated here from the pass QR, so `getUserMedia`, the video element
 * and the jsQR reader are the production ones; nothing in the page is stubbed. The event, its
 * door link and its passes come from the canonical fixture transport (an in-memory event that
 * stands for any event with a door), so no invitation slug is involved.
 */

const FIXTURE_ORIGIN = 'http://127.0.0.1:54321';
const { open, used, foreign } = CANONICAL_DOOR_PASSES;

test.describe('Door QR scanning with a fake camera', () => {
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

	/** Opens the door the way the host's link does, with the camera showing `clip`. */
	async function openDoor(
		testInfo: { outputPath: (name: string) => string },
		baseURL: string,
		clip: { text: string; invert?: boolean },
		cameraAllowed = true,
	): Promise<Page> {
		const file = testInfo.outputPath('pass.y4m');
		writeQrCameraClip(file, clip.text, { invert: clip.invert });
		browser = await chromium.launch({
			args: [
				'--use-fake-device-for-media-stream',
				// Headless Chromium has no permission prompt: without this answer it rejects every
				// camera request as unsupported, and the denied case would pass for the wrong reason.
				`--use-fake-ui-for-media-stream${cameraAllowed ? '' : '=deny'}`,
				`--use-file-for-fake-video-capture=${file}`,
			],
		});
		context = await browser.newContext({
			baseURL,
			permissions: cameraAllowed ? ['camera'] : [],
		});
		const page = await context.newPage();
		await page.goto(`/puerta/${CANONICAL_DOOR_TOKEN}`);
		await expect(page).toHaveURL(/\/puerta$/u);
		await page.getByRole('button', { name: 'Escanear QR' }).click();
		return page;
	}

	async function checkedInOf(page: Page, inviteId: string): Promise<number> {
		const response = await page.request.get(`/api/puerta/guest?inviteId=${inviteId}`);
		expect(response.status()).toBe(200);
		const body = (await response.json()) as { data?: { guest: { checkedInCount: number } } };
		return (body.data ?? (body as unknown as { guest: { checkedInCount: number } })).guest
			.checkedInCount;
	}

	test('reads a pass, registers the arrival and takes it back', async ({ baseURL }, testInfo) => {
		const page = await openDoor(testInfo, baseURL!, {
			text: buildDoorPassUrl(baseURL!, open.inviteId),
		});

		await expect(page.getByRole('heading', { name: open.fullName })).toBeVisible();
		await expect(page.getByText('Pase válido')).toBeVisible();
		await page.getByRole('button', { name: /^Registrar \d+ persona/u }).click();

		const arrived = page.getByRole('alert');
		await expect(arrived.getByText('Adelante')).toBeVisible();
		await expect(arrived.getByRole('heading', { name: open.fullName })).toBeVisible();
		// Nobody confirmed, so the stepper starts at every place of the pass.
		expect(await checkedInOf(page, open.inviteId)).toBe(open.max);

		await page.getByRole('button', { name: 'Deshacer' }).click();
		await expect(page.getByRole('alert').getByText('Entrada deshecha')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	for (const [source, path] of [
		['the QR glued to a printed invitation', `/i/${open.shortId}`],
		['the link shared by WhatsApp', `/${CANONICAL_DOOR_SLUG}/${open.guestCode}`],
	]) {
		test(`reads ${source} as that guest`, async ({ baseURL }, testInfo) => {
			const page = await openDoor(testInfo, baseURL!, { text: `${baseURL}${path}` });

			await expect(page.getByRole('heading', { name: open.fullName })).toBeVisible();
			await page.getByRole('button', { name: /^Registrar \d+ persona/u }).click();
			await expect(page.getByRole('alert').getByText('Adelante')).toBeVisible();
			expect(await checkedInOf(page, open.inviteId)).toBe(open.max);
		});
	}

	test('stops a guest link of another event even when the code matches', async ({
		baseURL,
	}, testInfo) => {
		const page = await openDoor(testInfo, baseURL!, {
			text: `${baseURL}/otra-fiesta/${open.guestCode}`,
		});

		await expect(page.getByRole('alert').getByText('No está en la lista')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	test('stops a pass from another event without registering anyone', async ({
		baseURL,
	}, testInfo) => {
		const page = await openDoor(testInfo, baseURL!, {
			text: buildDoorPassUrl(baseURL!, foreign.inviteId),
		});

		const alert = page.getByRole('alert');
		await expect(alert.getByText('No está en la lista')).toBeVisible();
		await expect(alert.getByText('Pase de otro evento')).toBeVisible();
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	test('stops a pass that is already complete', async ({ baseURL }, testInfo) => {
		const page = await openDoor(testInfo, baseURL!, {
			text: buildDoorPassUrl(baseURL!, used.inviteId),
		});

		const alert = page.getByRole('alert');
		await expect(alert.getByText('Pase completo')).toBeVisible();
		await expect(alert.getByRole('heading', { name: used.fullName })).toBeVisible();
		await expect(alert.getByText(`Ya entraron ${used.max} de ${used.max}`)).toBeVisible();
		expect(await checkedInOf(page, used.inviteId)).toBe(used.max);
	});

	test('says so when the camera permission is denied and registers nobody', async ({
		baseURL,
	}, testInfo) => {
		const page = await openDoor(
			testInfo,
			baseURL!,
			{ text: buildDoorPassUrl(baseURL!, open.inviteId) },
			false,
		);

		await expect(page.getByText('No se pudo abrir la cámara.')).toBeVisible();
		await expect(page.getByText('Permita la cámara en el navegador')).toBeVisible();
		await expect(page.getByRole('alert')).toHaveCount(0);
		expect(await checkedInOf(page, open.inviteId)).toBe(0);
	});

	test('does not read a code the reader cannot decode (guards the reader itself)', async ({
		baseURL,
	}, testInfo) => {
		// White-on-black modules: the same pass, but the door reader must not accept it.
		const page = await openDoor(testInfo, baseURL!, {
			text: buildDoorPassUrl(baseURL!, open.inviteId),
			invert: true,
		});

		await expect(page.locator('video.door-scan__video')).toBeVisible();
		await expect
			.poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.readyState))
			.toBe(4);
		// Several scan intervals pass with the code in front of the lens and nothing opens.
		await page.waitForTimeout(2000);
		await expect(page.getByText('Muestre el QR del pase a la cámara')).toBeVisible();
		await expect(page.getByRole('alert')).toHaveCount(0);
		await expect(page.getByRole('heading', { name: open.fullName })).toHaveCount(0);
	});
});

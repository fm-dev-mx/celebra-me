import { expect, publicPreviewAccessHeaders, test } from './public-preview-test';
import { gotoSettled } from './support';
import {
	PREVIEW_FIXTURE_EVENT_TYPE,
	PREVIEW_FIXTURE_SLUG,
} from '../../../scripts/playwright/preview-environment';

/** Static showroom demo served from the content collection, independent of the fixture row. */
const STATIC_DEMO_ROUTE = '/xv/demo-xv-celestial-blue';
/** Its filmed opening: Safari needs the server to answer byte ranges to play it. */
const DEMO_OPENING_VIDEO = '/videos/demo-xv-celestial-blue/opening.mp4';
const relevantResourceTypes = new Set(['stylesheet', 'script', 'image', 'font']);

test('public routes and representative invitation assets load without runtime errors', async ({
	page,
}) => {
	const failedAssets: string[] = [];
	const loadedAssetTypes = new Set<string>();
	const browserErrors: string[] = [];

	page.on('response', (response) => {
		const resourceType = response.request().resourceType();
		if (!relevantResourceTypes.has(resourceType)) return;
		const pathname = new URL(response.url()).pathname;
		if (response.status() >= 400) {
			failedAssets.push(`${resourceType}:${response.status()}:${pathname}`);
			return;
		}
		loadedAssetTypes.add(resourceType);
	});
	page.on('console', (message) => {
		if (message.type() === 'error') browserErrors.push(message.text());
	});
	page.on('pageerror', (error) => browserErrors.push(error.message));

	const root = await page.goto('/', { waitUntil: 'networkidle' });
	expect(root?.status()).toBe(200);
	await expect(page.locator('main')).toBeVisible();

	const login = await page.goto('/login', { waitUntil: 'networkidle' });
	expect(login?.status()).toBe(200);
	await expect(page.locator('#login-submit')).toBeVisible();

	const health = await page.request.get('/api/health', {
		headers: publicPreviewAccessHeaders,
	});
	expect(health.status()).toBe(200);
	const healthPayload = (await health.json()) as { status?: unknown };
	expect(healthPayload.status).toBe('healthy');

	const invitation = await gotoSettled(page, STATIC_DEMO_ROUTE);
	expect(invitation?.status()).toBe(200);
	await expect(page.locator('main')).toBeVisible();

	const videoPart = await page.request.get(DEMO_OPENING_VIDEO, {
		headers: { ...publicPreviewAccessHeaders, range: 'bytes=0-1' },
	});
	expect(videoPart.status()).toBe(206);
	expect((await videoPart.body()).byteLength).toBe(2);

	expect(failedAssets).toEqual([]);
	expect(browserErrors).toEqual([]);
	for (const resourceType of relevantResourceTypes) {
		expect(loadedAssetTypes.has(resourceType)).toBe(true);
	}
});

test.describe('Synthetic published Preview fixture', () => {
	test.skip(
		!process.env.PLAYWRIGHT_PREVIEW_INVITATION_ID,
		'Requires PLAYWRIGHT_PREVIEW_INVITATION_ID after fixture provisioning.',
	);

	test('is reachable when its identifier is configured', async ({ page }) => {
		const response = await gotoSettled(
			page,
			`/${PREVIEW_FIXTURE_EVENT_TYPE}/${PREVIEW_FIXTURE_SLUG}`,
		);
		expect(response?.status()).toBe(200);
		await expect(page.locator('main')).toBeVisible();
	});
});

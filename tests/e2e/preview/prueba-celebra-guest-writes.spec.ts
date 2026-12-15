import { createHash, randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { PRUEBA_CELEBRA } from '../../../src/lib/invitation/qa-invitations';
import { QA_AGENT_HEADER } from '../../../src/lib/server/qa-agent-guard';
import { loadPlaywrightEnvironment } from '../../../scripts/playwright/preview-environment';
import { validateQaWriteEnvironment } from '../../../scripts/playwright/qa-canary-environment';

/**
 * QA write mode (`pnpm test:e2e:qa-write -- --target preview|production`).
 *
 * Drives the QA invitation's guest flows that need no password, with its `is_test` guests only:
 * guest-link RSVP, door check-in and undo through the door link, and a memories upload that the
 * test deletes again. Every same-origin request carries the QA agent header, so the server fence
 * (`src/lib/server/qa-agent-guard.ts`) refuses anything outside the QA event. On top of that, the
 * browser lets through only writes to this event's guest endpoints and the signed upload URLs
 * those endpoints return; any other write is aborted and fails the test.
 */
loadPlaywrightEnvironment();
const qa = validateQaWriteEnvironment();
const origin = new URL(qa.runtime.baseURL).origin;
const invitationPath = `/${PRUEBA_CELEBRA.eventType}/${PRUEBA_CELEBRA.slug}`;
const memoriesBase = `/api/memories/${encodeURIComponent(PRUEBA_CELEBRA.slug)}`;
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/**
 * Browser beacons the fence aborts on purpose: tracking, engagement and CSP reports on the site,
 * and the Cloudflare Web Analytics report that Production pages send (Preview has none).
 */
const BEACON_WRITE =
	/^[A-Z]+ (?:\/api\/(?:tracking\/|invitacion\/[^/]+\/events$|security\/csp-report$)|https:\/\/cloudflareinsights\.com\/cdn-cgi\/rum$)/;
const PNG_1X1 = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
	'base64',
);

function isAllowedQaWrite(pathname: string): boolean {
	if (pathname === `/api/invitacion/${encodeURIComponent(qa.guestInviteId)}/rsvp`) return true;
	if (pathname === '/api/puerta/check-in' || pathname === '/api/puerta/undo') return true;
	return pathname === `${memoriesBase}/session` || pathname.startsWith(`${memoriesBase}/`);
}

interface WriteFence {
	blocked: string[];
	uploadUrls: Set<string>;
}

async function fenceWrites(page: Page, fence: WriteFence): Promise<void> {
	const protection = qa.runtime.protectionHeaders ?? {};
	await page.route('**/*', async (route) => {
		const request = route.request();
		const url = new URL(request.url());
		const isWrite = !READ_METHODS.has(request.method());
		if (url.origin === origin) {
			if (isWrite && !isAllowedQaWrite(url.pathname)) {
				fence.blocked.push(`${request.method()} ${url.pathname}`);
				return route.abort('blockedbyclient');
			}
			return route.continue({
				headers: {
					...request.headers(),
					...protection,
					[QA_AGENT_HEADER]: 'prueba-celebra-e2e',
				},
			});
		}
		if (isWrite && !fence.uploadUrls.has(request.url())) {
			fence.blocked.push(`${request.method()} ${url.origin}${url.pathname}`);
			return route.abort('blockedbyclient');
		}
		return route.fallback();
	});
}

/** JSON request from the page, so it goes through the fence above and carries the page cookies. */
async function pageJson(
	page: Page,
	method: string,
	path: string,
	body?: unknown,
): Promise<{ status: number; json: Record<string, unknown> }> {
	return page.evaluate(
		async ({ method, path, body }) => {
			const response = await fetch(path, {
				method,
				headers: body === undefined ? undefined : { 'content-type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
				credentials: 'same-origin',
			});
			const text = await response.text();
			return { status: response.status, json: text ? JSON.parse(text) : {} };
		},
		{ method, path, body },
	);
}

test.describe(`QA guest writes · ${qa.target}`, () => {
	test.describe.configure({ mode: 'serial' });
	let fence: WriteFence;

	test.beforeEach(async ({ page }) => {
		fence = { blocked: [], uploadUrls: new Set() };
		await fenceWrites(page, fence);
	});

	test.afterEach(() => {
		expect(fence.blocked.filter((entry) => !BEACON_WRITE.test(entry))).toEqual([]);
	});

	test('the server refuses a tagged write outside the QA guest flows', async ({ page }) => {
		const response = await page.request.post(`${origin}/api/dashboard/guests`, {
			headers: {
				...(qa.runtime.protectionHeaders ?? {}),
				[QA_AGENT_HEADER]: 'prueba-celebra-e2e',
			},
			data: {},
			maxRedirects: 0,
		});
		expect(response.status()).toBe(403);
		const body = (await response.json()) as { error?: { code?: string } };
		expect(body.error?.code).toBe('forbidden');
	});

	test('an is_test guest answers the RSVP through the guest link', async ({ page }) => {
		await page.goto(
			`${invitationPath}?invite=${encodeURIComponent(qa.guestInviteId)}&skipEnvelope=true`,
			{
				waitUntil: 'domcontentloaded',
			},
		);
		const result = await pageJson(
			page,
			'POST',
			`/api/invitacion/${encodeURIComponent(qa.guestInviteId)}/rsvp`,
			{
				attendanceStatus: 'confirmed',
				attendeeCount: 2,
				guestComment: 'Prueba automática de QA',
			},
		);
		expect(result.status).toBe(200);
		expect(result.json).toMatchObject({
			success: true,
			data: { attendanceStatus: 'confirmed', attendeeCount: 2 },
		});
	});

	test('the door link checks in an is_test guest and undoes it', async ({ page }) => {
		const response = await page.goto(`/puerta/${encodeURIComponent(qa.doorToken)}`, {
			waitUntil: 'domcontentloaded',
		});
		expect(response?.status()).toBe(200);
		expect(new URL(page.url()).pathname).toBe('/puerta');

		const checkIn = await pageJson(page, 'POST', '/api/puerta/check-in', {
			inviteId: qa.guestInviteId,
			people: 1,
		});
		expect(checkIn.status).toBe(200);
		const checkInId = checkIn.json.checkInId;
		expect(typeof checkInId).toBe('string');

		const undo = await pageJson(page, 'POST', '/api/puerta/undo', { checkInId });
		expect(undo.status).toBe(200);
		expect(undo.json).toMatchObject({ status: 'ok', checkInId });
	});

	test('the door screen registers an is_test guest and takes the entry back', async ({
		page,
	}) => {
		const opened = await page.goto(`/puerta/${encodeURIComponent(qa.doorToken)}`, {
			waitUntil: 'domcontentloaded',
		});
		expect(opened?.status()).toBe(200);

		// The page a scanned pass QR opens, so the canary does not need a camera.
		await page.goto(`/puerta/p/${encodeURIComponent(qa.guestInviteId)}`, {
			waitUntil: 'domcontentloaded',
		});
		await expect(page.getByText('Pase válido')).toBeVisible();

		// The stepper starts at the confirmed party (2 after the RSVP test): register one person.
		const people = page.getByRole('group', { name: 'Personas que entran' });
		const fewer = people.getByRole('button', { name: 'Una persona menos' });
		while (await fewer.isEnabled()) await fewer.click();

		const [checkIn] = await Promise.all([
			page.waitForResponse((response) => response.url().endsWith('/api/puerta/check-in')),
			page.getByRole('button', { name: 'Registrar 1 persona', exact: true }).click(),
		]);
		expect(checkIn.status()).toBe(200);
		const { checkInId } = (await checkIn.json()) as { checkInId?: string };
		expect(typeof checkInId).toBe('string');

		let undone = false;
		try {
			await expect(page.getByText('Adelante')).toBeVisible();
			await page.getByRole('button', { name: 'Deshacer' }).click();
			await expect(page.getByText('Entrada deshecha')).toBeVisible();
			undone = true;
		} finally {
			// A failed screen must not leave the QA guest inside for the next run.
			if (!undone) await pageJson(page, 'POST', '/api/puerta/undo', { checkInId });
		}
	});

	test('a memories guest uploads a photo and deletes it again', async ({ page }) => {
		await page.goto(`/r/${PRUEBA_CELEBRA.slug}`, { waitUntil: 'domcontentloaded' });

		const session = await pageJson(page, 'POST', `${memoriesBase}/session`, {
			action: 'create',
			displayName: 'Agente QA',
		});
		expect([200, 201]).toContain(session.status);

		const reserve = await pageJson(page, 'POST', `${memoriesBase}/items`, {
			action: 'reserve',
			mimeType: 'image/png',
			sizeBytes: PNG_1X1.byteLength,
			checksumSha256: createHash('sha256').update(PNG_1X1).digest('hex'),
			clientRequestId: randomUUID(),
		});
		expect(reserve.status).toBe(201);
		const item = reserve.json.item as { id: string };
		const upload = reserve.json.upload as {
			uploadUrl: string;
			requiredHeaders: Record<string, string>;
		} | null;

		if (upload) {
			fence.uploadUrls.add(upload.uploadUrl);
			const putStatus = await page.evaluate(
				async ({ upload, bytes }) => {
					const response = await fetch(upload.uploadUrl, {
						method: 'PUT',
						headers: upload.requiredHeaders,
						body: new Uint8Array(bytes),
					});
					return response.status;
				},
				{ upload, bytes: [...PNG_1X1] },
			);
			expect(putStatus).toBeLessThan(300);
		}

		const itemPath = `${memoriesBase}/items/${encodeURIComponent(item.id)}`;
		const complete = await pageJson(page, 'POST', itemPath, { action: 'complete' });
		expect(complete.status).toBe(200);

		const removed = await pageJson(page, 'DELETE', itemPath);
		expect(removed.status).toBeLessThan(300);
	});
});

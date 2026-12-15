import { randomUUID } from 'node:crypto';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, previewEnvironment as preview, test } from './preview-test';
import {
	assertExpectedPreviewAccountEmail,
	assertExpectedPreviewAccountRole,
	assertPreviewPublicationTarget,
	PREVIEW_FIXTURE_EVENT_TYPE,
	PREVIEW_FIXTURE_SLUG,
	PREVIEW_FIXTURE_TITLE,
} from '../../../scripts/playwright/preview-environment';
import {
	establishDeploymentProtectionBypass,
	getJson,
	loginAsPreviewAdmin,
	mutateJson,
	previewAccessHeaders,
	readEditorContext,
	readPublicationPreflight,
	readSessionIdentity,
} from './support';

const PREVIEW_AUTH_CONCURRENT_USERS = 20;
// Direct page.request calls skip the page route, so they carry the Access token themselves.
const accessHeaders = previewAccessHeaders(preview.runtime);

interface PublishResponse {
	idempotent: boolean;
	publishedContent: { id: string; version: number; publishedAt: string };
	outcome?: { operationId: string; status: string; replayedFromOperationId?: string };
	context: { publication: { version: number | null } };
}

async function timedLoginRequest(page: Page): Promise<{ durationMs: number; status: number }> {
	const startedAt = Date.now();
	const response = await page.request.get('/login', { headers: accessHeaders });
	return { durationMs: Date.now() - startedAt, status: response.status() };
}

async function assertFixtureGuards(page: Parameters<typeof readSessionIdentity>[0]) {
	const session = await readSessionIdentity(page);
	assertExpectedPreviewAccountEmail(session.email);
	assertExpectedPreviewAccountRole(session.role);

	const context = await readEditorContext(page, preview.fixtureId);
	expect(context.invitation).toMatchObject({
		id: preview.fixtureId,
		kind: 'client',
		slug: PREVIEW_FIXTURE_SLUG,
		title: PREVIEW_FIXTURE_TITLE,
		eventType: PREVIEW_FIXTURE_EVENT_TYPE,
		clientName: '',
		clientEmail: '',
		clientWhatsapp: '',
		createdBy: session.userId,
	});
	assertPreviewPublicationTarget({
		configuredFixtureId: preview.fixtureId,
		targetInvitationId: context.invitation.id,
		targetSlug: context.invitation.slug,
		targetOwnerEmail: session.email,
		targetEnvironment: preview.runtime.targetEnvironment,
	});
	return { context, session };
}

test.describe.serial('Authenticated external Preview', () => {
	test('login, dashboard navigation, fixture preflight, and logout stay authorized', async ({
		page,
	}) => {
		await loginAsPreviewAdmin(page, preview);
		await expect(page.getByRole('heading', { name: 'Invitados', exact: true })).toBeVisible();

		const { session, context } = await assertFixtureGuards(page);
		await expect(page.locator('.dashboard-sidebar__account')).toContainText(session.email);

		await page.goto('/dashboard/admin');
		await expect(page.getByRole('heading', { name: 'Administración global' })).toBeVisible();
		await expect(page.locator('.dashboard-env-banner--preview')).toBeVisible();

		await page.goto(`/dashboard/invitaciones/${encodeURIComponent(preview.fixtureId)}/editar`);
		await expect(page.getByRole('heading', { name: PREVIEW_FIXTURE_TITLE })).toBeVisible();

		// Fixture bootstrap guarantees a public demo-derived version plus an editable draft.
		// The intentional divergence makes publication flows testable without mutating customer data.
		expect(context.draftStatus).toBe('draft');
		expect(context.publication.hasPublishedContent).toBe(true);
		expect(context.publication.hasUnpublishedChanges).toBe(true);
		const preflight = await readPublicationPreflight(page, preview.fixtureId);
		expect(preflight.changedPaths.length).toBeGreaterThan(0);
		expect(preflight.projectionHash).toMatch(/^[a-f0-9]{32}$/);
		await expect(page.getByText('Hay cambios sin publicar')).toBeVisible();
		const publicResponse = await page.request.get(
			`/${PREVIEW_FIXTURE_EVENT_TYPE}/${PREVIEW_FIXTURE_SLUG}`,
			{ headers: accessHeaders },
		);
		expect(publicResponse.status()).toBe(200);

		// Admin accounts also get «Cerrar sesión en todos los dispositivos».
		const logoutButton = page.getByRole('button', { name: 'Cerrar sesión', exact: true });
		// The sidebar account is SSR markup; editor readiness does not hydrate this separate island.
		await expect(page.locator('.dashboard-sidebar astro-island')).not.toHaveAttribute('ssr');
		await logoutButton.focus();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/\/login$/);
		await expect(page.locator('#login-submit')).toBeVisible();

		const sessionAfterLogout = await page.request.get('/api/auth/session', {
			headers: accessHeaders,
		});
		expect(sessionAfterLogout.status()).toBe(401);
		await page.goto('/dashboard/invitados');
		await expect(page).toHaveURL(/\/login/);
	});

	// Unit tests feed login a synthetic account, so only this check proves that the alias of a
	// real Preview account is stored where login reads it (app_metadata.login_alias).
	test('the Preview account logs in with its login alias', async ({ page }) => {
		const alias = process.env.PLAYWRIGHT_HOST_LOGIN_ALIAS?.trim() ?? '';
		test.skip(
			!alias,
			'Alias login is NOT checked: set the repository variable PLAYWRIGHT_HOST_LOGIN_ALIAS to the login alias of the Preview account.',
		);
		expect(alias, 'PLAYWRIGHT_HOST_LOGIN_ALIAS must be an alias, not an email').not.toContain(
			'@',
		);

		await loginAsPreviewAdmin(page, preview, alias);
		const session = await readSessionIdentity(page);
		assertExpectedPreviewAccountEmail(session.email);
	});

	test('handles 20 concurrent anonymous and invalid session validations', async ({ browser }) => {
		test.setTimeout(120_000);
		const contexts: BrowserContext[] = [];
		const clients: Array<{ context: BrowserContext; index: number; page: Page }> = [];

		try {
			for (let index = 0; index < PREVIEW_AUTH_CONCURRENT_USERS; index += 1) {
				const context = await browser.newContext({ baseURL: preview.runtime.baseURL });
				contexts.push(context);
				const page = await context.newPage();
				clients.push({ context, index, page });
			}

			await Promise.all(
				clients.map(({ page }) =>
					establishDeploymentProtectionBypass(page, preview.runtime),
				),
			);
			const anonymousResults = await Promise.all(
				clients.map(({ page }) => timedLoginRequest(page)),
			);
			expect(anonymousResults).toHaveLength(PREVIEW_AUTH_CONCURRENT_USERS);
			expect(anonymousResults.every(({ status }) => status === 200)).toBe(true);
			expect(anonymousResults.every(({ durationMs }) => durationMs < 10_000)).toBe(true);

			await Promise.all(
				clients.map(({ context, index }) =>
					context.addCookies([
						{
							name: 'sb-access-token',
							value: `invalid-concurrency-session-${index}`,
							url: preview.runtime.baseURL,
							httpOnly: true,
							secure: true,
							sameSite: 'Lax',
						},
					]),
				),
			);

			const invalidSessionResults = await Promise.all(
				clients.map(({ page }) => timedLoginRequest(page)),
			);
			expect(invalidSessionResults).toHaveLength(PREVIEW_AUTH_CONCURRENT_USERS);
			expect(invalidSessionResults.every(({ status }) => status === 200)).toBe(true);
			expect(invalidSessionResults.every(({ durationMs }) => durationMs < 10_000)).toBe(true);

			for (const { context } of clients) {
				const cookies = await context.cookies(preview.runtime.baseURL);
				expect(cookies.some(({ name }) => name === 'sb-access-token')).toBe(false);
			}
		} finally {
			await Promise.all(contexts.map((context) => context.close()));
		}
	});

	test.describe('Opt-in publication', () => {
		test.skip(
			!preview.allowPublication,
			'Publication requires PLAYWRIGHT_ALLOW_PREVIEW_PUBLICATION=true.',
		);

		test('publication stays limited to the synthetic fixture', async ({ page }) => {
			await loginAsPreviewAdmin(page, preview);
			const { context } = await assertFixtureGuards(page);

			const before = await readPublicationPreflight(page, preview.fixtureId);
			// Fixture postcondition is published content + intentional unpublished draft divergence.
			expect(context.publication.hasPublishedContent).toBe(true);
			expect(before.changedPaths.length).toBeGreaterThan(0);
			const idempotencyKey = randomUUID();
			const publicationInput = { ...before, idempotencyKey };

			const result = await mutateJson<PublishResponse>(
				page,
				`/api/dashboard/intake/${encodeURIComponent(preview.fixtureId)}/editor/publish`,
				'POST',
				publicationInput,
				'Synthetic fixture publication',
			);
			expect(result.idempotent).toBe(false);
			expect(result.outcome?.status).toBe('applied');
			expect(result.publishedContent.version).toBeGreaterThan(before.publishedVersion ?? 0);

			// publish_invitation_atomic replays the stored response verbatim (including its original
			// `idempotent: false`), so the replay is identified by its outcome and by the absence of a
			// new published version, not by the `idempotent` flag.
			const replay = await mutateJson<PublishResponse>(
				page,
				`/api/dashboard/intake/${encodeURIComponent(preview.fixtureId)}/editor/publish`,
				'POST',
				publicationInput,
				'Synthetic fixture publication replay',
			);
			expect(replay.publishedContent).toEqual(result.publishedContent);
			expect(replay.outcome).toMatchObject({
				status: 'replayed',
				replayedFromOperationId: result.outcome?.operationId,
			});
			expect(replay.context.publication.version).toBe(result.publishedContent.version);

			const publicResponse = await page.request.get(
				`/${PREVIEW_FIXTURE_EVENT_TYPE}/${PREVIEW_FIXTURE_SLUG}`,
				{ headers: accessHeaders },
			);
			expect(publicResponse.status()).toBe(200);

			const editor = await getJson<{ publication: { hasUnpublishedChanges: boolean } }>(
				page,
				`/api/dashboard/intake/${encodeURIComponent(preview.fixtureId)}/editor`,
				'Post-publication editor check',
			);
			expect(editor.publication.hasUnpublishedChanges).toBe(false);
		});
	});
});

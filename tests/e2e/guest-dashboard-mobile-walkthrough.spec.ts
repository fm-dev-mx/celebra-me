import { expect, test, type Locator, type Page } from '@playwright/test';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { CANONICAL_HOST_ACCESS_TOKEN } from '../../scripts/playwright/canonical-host-fixture';
import { isVisualParityDeferred } from './harness/visual-baseline-policy';
import { gotoAfterIslandEffect } from './harness/hydrated-navigation';
import { waitForSettledAnimations } from './harness/settled-animations';

const EVENT_ID = 'eaeb63e4-809b-427b-a52d-c61c2328c900';
const ROUTE = `/dashboard/invitados?eventId=${EVENT_ID}`;

async function resolveAuthToken(): Promise<string> {
	// The canonical fixture transport admits the synthetic host session. Loading the local admin
	// config first would exit the worker in credential-free CI.
	if (process.env.PLAYWRIGHT_USE_CANONICAL_FIXTURES === 'true')
		return CANONICAL_HOST_ACCESS_TOKEN;
	try {
		const { loadAppEnv, requireLocalSuperAdminConfig } =
			await import('../../scripts/db/db-workflow-lib.ts');
		const appEnv = loadAppEnv();
		const { email, password } = requireLocalSuperAdminConfig(appEnv);
		const res = await fetch(`${appEnv.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
			method: 'POST',
			headers: {
				apikey: appEnv.SUPABASE_ANON_KEY,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({ email, password }),
		});
		if (res.ok) {
			const data = (await res.json()) as { access_token?: string };
			if (data.access_token) return data.access_token;
		}
	} catch {
		// Canonical fixture or CI environment
	}
	return CANONICAL_HOST_ACCESS_TOKEN;
}

function makeMockGuest(options: {
	id: string;
	fullName: string;
	phone?: string;
	attendanceStatus?: 'pending' | 'confirmed' | 'declined';
	deliveryStatus?: 'generated' | 'shared';
}) {
	return {
		guestId: options.id,
		inviteId: `inv-${options.id}`,
		fullName: options.fullName,
		phone: options.phone ?? '',
		countryCode: '+52',
		email: null,
		tags: [],
		maxAllowedAttendees: 2,
		attendanceStatus: options.attendanceStatus ?? 'pending',
		attendeeCount: options.attendanceStatus === 'confirmed' ? 2 : 0,
		guestComment: '',
		deliveryStatus: options.deliveryStatus ?? 'generated',
		firstSharedAt: options.deliveryStatus === 'shared' ? '2026-10-20T00:00:00Z' : null,
		viewPercentage: 0,
		isViewed: false,
		firstViewedAt: null,
		respondedAt: options.attendanceStatus === 'confirmed' ? '2026-10-21T00:00:00Z' : null,
		waShareUrl: '',
		shareText: '',
		updatedAt: '2026-10-20T00:00:00Z',
	};
}

type MockGuest = ReturnType<typeof makeMockGuest>;

function defaultMockGuests(): MockGuest[] {
	return [
		makeMockGuest({
			id: 'guest-1',
			fullName: 'Sofía Martínez',
			phone: '6691112233',
			attendanceStatus: 'confirmed',
			deliveryStatus: 'shared',
		}),
		makeMockGuest({
			id: 'guest-2',
			fullName: 'Carlos Gómez',
			phone: '6699876543',
			attendanceStatus: 'pending',
			deliveryStatus: 'generated',
		}),
	];
}

/** Twelve invitations across every stage, as in the T269 mobile reference. */
function twelveMockGuests(): MockGuest[] {
	const stages: Array<
		Pick<Parameters<typeof makeMockGuest>[0], 'attendanceStatus' | 'deliveryStatus'>
	> = [
		...Array(3).fill({ attendanceStatus: 'pending', deliveryStatus: 'generated' }),
		...Array(3).fill({ attendanceStatus: 'pending', deliveryStatus: 'shared' }),
		...Array(4).fill({ attendanceStatus: 'confirmed', deliveryStatus: 'shared' }),
		...Array(2).fill({ attendanceStatus: 'declined', deliveryStatus: 'shared' }),
	];
	return stages.map((stage, index) =>
		makeMockGuest({
			id: `guest-${index + 1}`,
			fullName: `Invitado ${index + 1}`,
			phone: `66900000${String(index).padStart(2, '0')}`,
			...stage,
		}),
	);
}

async function openGuestDashboard(
	page: Page,
	baseURL: string | undefined,
	guests: MockGuest[] = defaultMockGuests(),
) {
	await page.route('**/api/dashboard/**', async (route) => {
		const url = new URL(route.request().url());
		const path = url.pathname;
		const method = route.request().method();

		if (path === '/api/dashboard/events') {
			return route.fulfill({
				json: {
					items: [
						{
							id: EVENT_ID,
							title: 'Mis XV años — Mía',
							slug: 'xv-mia',
							eventType: 'xv',
							status: 'published',
							brandingRemovalEnabled: false,
						},
					],
				},
			});
		}

		if (path === '/api/dashboard/guests' && method === 'GET') {
			const search = url.searchParams.get('search')?.toLowerCase() ?? '';
			const status = url.searchParams.get('status');

			let filtered = [...guests];
			if (search) {
				filtered = filtered.filter((g) => g.fullName.toLowerCase().includes(search));
			}
			if (status) {
				filtered = filtered.filter((g) => g.attendanceStatus === status);
			}

			return route.fulfill({
				json: {
					eventId: EVENT_ID,
					items: filtered,
					shareDateContext: {
						eventDate: '2026-11-20',
						daysUntilEvent: '26 días',
						rawDaysUntilEvent: 26,
						rsvpDeadline: '2026-11-10',
						eventTimingText: '',
						rsvpDeadlineText: '',
					},
					totals: {
						totalInvitations: guests.length,
						totalPeople: guests.length * 2,
						generatedInvitations: guests.filter((g) => g.deliveryStatus === 'generated')
							.length,
						sharedInvitations: guests.filter((g) => g.deliveryStatus === 'shared')
							.length,
						pendingInvitations: guests.filter((g) => g.attendanceStatus === 'pending')
							.length,
						pendingPeople:
							guests.filter((g) => g.attendanceStatus === 'pending').length * 2,
						confirmedInvitations: guests.filter(
							(g) => g.attendanceStatus === 'confirmed',
						).length,
						confirmedPeople:
							guests.filter((g) => g.attendanceStatus === 'confirmed').length * 2,
						declinedInvitations: 0,
						declinedPeople: 0,
						unconfirmedShared: 0,
						viewed: 0,
					},
					engagement: null,
				},
			});
		}

		if (path.startsWith('/api/dashboard/guests/') && method === 'PATCH') {
			const guestId = path.split('/').pop()!;
			const body = route.request().postDataJSON() as Record<string, unknown>;
			const target = guests.find((g) => g.guestId === guestId);
			if (target) {
				Object.assign(target, body);
				return route.fulfill({ json: { item: target } });
			}
			return route.fulfill({ status: 404, json: { message: 'Not found' } });
		}

		return route.fulfill({ status: 200, json: {} });
	});

	await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
	const token = await resolveAuthToken();
	await page.context().addCookies([
		{ name: 'sb-access-token', value: token, url: baseURL },
		{ name: 'sb-idle-seen', value: String(Math.floor(Date.now() / 1000)), url: baseURL },
	]);

	// GuestDashboardApp fetches guests from a mount effect; network idle alone cannot prove hydration.
	await gotoAfterIslandEffect(page, ROUTE, '**/api/dashboard/guests?*');
	await page.addStyleTag({ content: 'astro-dev-toolbar { display: none !important; }' });
}

/**
 * Moves focus away and back with the keyboard so `:focus-visible` applies, then checks the
 * dashboard ring (2px solid `--dashboard-focus-ring`) rather than the browser default outline.
 */
async function expectKeyboardFocusRing(button: Locator) {
	const page = button.page();
	await button.focus();
	await page.keyboard.press('Shift+Tab');
	await page.keyboard.press('Tab');
	await expect(button).toBeFocused();
	const ring = await button.evaluate((element) => {
		const probe = document.createElement('span');
		probe.style.color = 'var(--dashboard-focus-ring)';
		element.append(probe);
		const tokenColor = getComputedStyle(probe).color;
		probe.remove();
		const style = getComputedStyle(element);
		return {
			focusVisible: element.matches(':focus-visible'),
			outlineStyle: style.outlineStyle,
			outlineWidth: style.outlineWidth,
			outlineColor: style.outlineColor,
			tokenColor,
		};
	});
	expect(ring.focusVisible).toBe(true);
	expect(ring.outlineStyle).toBe('solid');
	expect(ring.outlineWidth).toBe('2px');
	expect(ring.outlineColor).toBe(ring.tokenColor);
}

async function expectMobileFooterCancel(modal: Locator) {
	// The entry animation scales the dialog, so measure only once it has settled.
	await expect(modal).toBeVisible();
	await waitForSettledAnimations(modal.page());
	const closeBtn = modal.locator('.btn-close');
	await expect(closeBtn).toBeVisible();
	const closeBox = await closeBtn.boundingBox();
	expect(closeBox).not.toBeNull();
	expect(closeBox!.width).toBeGreaterThanOrEqual(44);
	expect(closeBox!.height).toBeGreaterThanOrEqual(44);

	const cancelBtn = modal.locator('.dashboard-modal__footer-cancel');
	await expect(cancelBtn).toBeVisible();
	const cancelBox = await cancelBtn.boundingBox();
	expect(cancelBox).not.toBeNull();
	expect(cancelBox!.height).toBeGreaterThanOrEqual(44);
	await expectKeyboardFocusRing(cancelBtn);
	await cancelBtn.click();
	await expect(modal).not.toBeVisible();
}

/** The list/cards switch lives in the toolbar "Opciones" menu. */
async function switchToCardsView(page: Page) {
	await page.getByRole('button', { name: 'Opciones', exact: true }).click();
	await page.getByRole('menuitem', { name: 'Ver como tarjetas' }).click();
}

test('uses the hydrated sidebar for keyboard logout', async ({ page, baseURL }) => {
	let logouts = 0;
	await page.route('**/api/auth/logout', async (route) => {
		logouts++;
		expect(route.request().method()).toBe('POST');
		await route.fulfill({ status: 204 });
	});
	// Only exercise the sidebar handler and navigation, without a real authentication mutation.
	await page.route('**/login', (route) =>
		route.fulfill({ contentType: 'text/html', body: '<h1>Acceda a su panel</h1>' }),
	);
	await openGuestDashboard(page, baseURL);
	await expect(page.locator('.dashboard-sidebar astro-island')).not.toHaveAttribute('ssr');
	await page.getByRole('button', { name: 'Cerrar sesión' }).focus();
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL(/\/login$/);
	expect(logouts).toBe(1);
});

// Runs on every pull request: the mobile Cancel buttons have no other pre-merge coverage.
test.describe('Mobile modal cancel buttons at 390px', () => {
	test.use({
		viewport: { width: 390, height: 844 },
	});

	test('send and share-template modals expose a 44px Cancel button with a focus ring', async ({
		page,
		baseURL,
	}) => {
		await openGuestDashboard(page, baseURL);

		await switchToCardsView(page);
		const shareBtn = page
			.locator('.guest-card:has-text("Carlos Gómez")')
			.locator('.dashboard-guests__share-button');
		await expect(shareBtn).toBeVisible();
		await shareBtn.click();
		await expectMobileFooterCancel(page.locator('.dashboard-modal--send-invitation'));

		// Compact screens show the menu as an icon beside the search; the toolbar copy is hidden.
		await page.getByRole('button', { name: 'Opciones' }).click();
		await page.locator('.guest-actions-menu__item:has-text("Plantillas de mensaje")').click();
		await expectMobileFooterCancel(page.locator('.dashboard-modal--share-templates'));
	});
});

test.describe('Mobile guest dashboard walkthrough at 390px', () => {
	test.use({
		viewport: { width: 390, height: 844 },
	});

	test.skip(
		isVisualParityDeferred(),
		'Mobile guest dashboard walkthrough runs on develop pushes and nightly builds.',
	);

	test('walkthrough covers filtering, copying link, sending invitation and confirming attendance', async ({
		page,
		baseURL,
	}) => {
		await openGuestDashboard(page, baseURL);

		// 1. FILTRAR: Search for "Carlos"
		const searchInput = page.locator('input[type="search"]');
		await expect(searchInput).toBeVisible();
		await searchInput.fill('Carlos');

		// Verify Carlos is shown and Sofía is filtered out
		await expect(page.locator('text=Carlos Gómez')).toBeVisible();
		await expect(page.locator('text=Sofía Martínez')).not.toBeVisible();

		// Clear search
		await searchInput.clear();
		await expect(page.locator('text=Sofía Martínez')).toBeVisible();
		await expect(page.locator('text=Carlos Gómez')).toBeVisible();

		// Verify no horizontal overflow in initial list view at 390px
		const hasListOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth,
		);
		expect(hasListOverflow).toBe(false);

		// 2. Switch to Tarjetas view and verify button layout styling
		await switchToCardsView(page);
		await expect(page.locator('.guest-card').first()).toBeVisible();

		// Verify no horizontal overflow in cards view at 390px
		const hasCardsOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth,
		);
		expect(hasCardsOverflow).toBe(false);

		const copyBtn = page.locator('.guest-card__copy-btn').first();
		const detailsBtn = page.locator('.guest-card__details-btn').first();

		await expect(copyBtn).toBeVisible();
		await expect(detailsBtn).toBeVisible();

		// Layout check: Verify 48px height touch target alignment
		const copyBox = await copyBtn.boundingBox();
		const detailsBox = await detailsBtn.boundingBox();
		expect(copyBox).not.toBeNull();
		expect(detailsBox).not.toBeNull();
		expect(copyBox!.height).toBeGreaterThanOrEqual(47);
		expect(detailsBox!.height).toBeGreaterThanOrEqual(47);

		// 3. COPIAR ENLACE
		const copyButton = page.locator('.guest-card__copy-btn, .guest-row__copy').first();
		await copyButton.click();
		await expect(
			page.locator('.copy-link-button--copied, button:has-text("Enlace copiado")').first(),
		).toBeVisible();

		// 4. MANDAR INVITACIÓN: Open modal for Carlos
		const carlosCard = page.locator('.guest-card:has-text("Carlos Gómez")');
		const shareBtn = carlosCard.locator('.dashboard-guests__share-button');
		await expect(shareBtn).toBeVisible();
		await shareBtn.click();

		// Modal should open
		const sendModal = page.locator('.dashboard-modal--send-invitation');
		await expect(sendModal).toBeVisible();

		// The Cancel button contract runs on every pull request in the describe above.
		await sendModal.locator('.dashboard-modal__footer-cancel').click();
		await expect(sendModal).not.toBeVisible();

		// 5. CONFIRMAR: Open details -> Edit -> Confirm attendance
		const carlosDetailsBtn = carlosCard.locator('.guest-card__details-btn');
		await carlosDetailsBtn.click();

		const detailSheet = page.locator('.guest-detail-sheet');
		await expect(detailSheet).toBeVisible();

		const editBtn = page.locator('.guest-detail-actions button:has-text("Editar")');
		await expect(editBtn).toBeVisible();
		await editBtn.click();

		const formModal = page.locator('.guest-form-modal');
		await expect(formModal).toBeVisible();

		// Expand response fields
		const responseToggle = page.locator('.guest-form__response-toggle');
		await responseToggle.click();

		// Select "confirmed"
		const attendanceSelect = page.locator('#attendanceStatus');
		await expect(attendanceSelect).toBeVisible();
		await attendanceSelect.selectOption('confirmed');

		// Save changes
		const saveBtn = formModal
			.locator('button:has-text("Guardar cambios"), button[type="submit"]')
			.first();
		await saveBtn.click();

		// Verify form modal closes
		await expect(formModal).not.toBeVisible({ timeout: 5000 });
	});
});

// Runs on every pull request: keeps the pending work and the list on the first mobile screen.
test.describe('Pending-first guest dashboard at 375px', () => {
	test.use({
		viewport: { width: 375, height: 812 },
	});

	test('first guest row sits on the first screen and the full summary is collapsible', async ({
		page,
		baseURL,
	}, testInfo) => {
		await openGuestDashboard(page, baseURL, twelveMockGuests());

		const firstRow = page.locator('.guest-row').first();
		await expect(firstRow).toBeVisible();
		await page.screenshot({ path: testInfo.outputPath('guests-375-first-screen.png') });

		const dock = page.locator('.dashboard-guests__mobile-dock');
		const rowBox = await firstRow.boundingBox();
		const dockBox = await dock.boundingBox();
		expect(rowBox).not.toBeNull();
		const firstScreenBottom = dockBox ? dockBox.y : 812;
		expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(firstScreenBottom);
		const hasOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth,
		);
		expect(hasOverflow).toBe(false);

		// Charts, funnel and stage cards wait behind "Más datos".
		const summaryToggle = page.getByRole('button', { name: 'Más datos' });
		await expect(summaryToggle).toHaveAttribute('aria-expanded', 'false');
		await expect(page.locator('.guest-overview__stages')).toBeHidden();
		await summaryToggle.click();
		await expect(page.locator('.guest-overview__stages')).toBeVisible();

		// The choice is remembered for the next visit.
		await page.reload({ waitUntil: 'networkidle' });
		await expect(page.getByRole('button', { name: 'Ocultar' })).toHaveAttribute(
			'aria-expanded',
			'true',
		);
	});
});

test.describe('Guest dashboard summary on wide screens', () => {
	test.use({
		viewport: { width: 1366, height: 900 },
	});

	test('keeps the compact strip and folds the full overview behind Más datos', async ({
		page,
		baseURL,
	}, testInfo) => {
		await openGuestDashboard(page, baseURL, twelveMockGuests());

		await expect(page.locator('.guest-strip')).toBeVisible();
		await expect(page.locator('.guest-overview__stages')).toBeHidden();
		await page.getByRole('button', { name: 'Más datos' }).click();
		await expect(page.locator('.guest-overview__stages')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Opciones', exact: true })).toHaveCount(1);
		await page.screenshot({ path: testInfo.outputPath('guests-1366.png') });
	});
});

test.describe('Personal QR for printed invitations', () => {
	test.use({ viewport: { width: 1366, height: 900 } });

	/** CSS pixels per centimeter on paper: 96 px per inch. */
	const PX_PER_CM = 96 / 2.54;

	test('prints one readable QR per guest, at least 2.5 cm wide, with its address', async ({
		page,
		baseURL,
	}, testInfo) => {
		const guests = twelveMockGuests().map((guest, index) => ({
			...guest,
			eventType: 'xv',
			eventSlug: 'xv-mia',
			guestCode: `k7${String(index).padStart(2, '0')}`,
			shortId: `Ab12Cd${String(index).padStart(2, '0')}`,
		}));
		await openGuestDashboard(page, baseURL, guests);

		await page.getByRole('button', { name: 'Opciones', exact: true }).click();
		await page.getByRole('menuitem', { name: 'QR para invitaciones impresas' }).click();
		await expect(
			page.getByRole('dialog', { name: 'QR para invitaciones impresas' }),
		).toBeVisible();

		await page.emulateMedia({ media: 'print' });
		const cards = page.locator('.guest-card-qr--paper .guest-card-qr__card');
		await expect(cards).toHaveCount(guests.length);
		await expect(page.getByRole('dialog')).toBeHidden();

		const printed = new Set<string>();
		for (const card of await cards.all()) {
			const code = await card.locator('svg').boundingBox();
			expect(code!.width).toBeGreaterThanOrEqual(2.5 * PX_PER_CM);
			expect(code!.height).toBeGreaterThanOrEqual(2.5 * PX_PER_CM);

			// One pixel per CSS pixel is 96 dpi, coarser than any printer or phone camera.
			const { data, info } = await sharp(await card.screenshot({ scale: 'css' }))
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			const decoded = jsQR(new Uint8ClampedArray(data), info.width, info.height);
			const address = await card.locator('.guest-card-qr__address').innerText();
			expect(decoded?.data.replace(/^https?:\/\//, '')).toBe(address);
			expect(address).toMatch(/\/i\/Ab12Cd\d{2}$/);
			printed.add(address);
		}
		expect(printed.size).toBe(guests.length);
		await page.pdf({ path: testInfo.outputPath('card-qr.pdf'), format: 'Letter' });
	});
});

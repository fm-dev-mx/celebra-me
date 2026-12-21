import { webcrypto } from 'node:crypto';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MemoriesCapture from '@/components/memories/MemoriesCapture';
import {
	MemoriesRequestError,
	createMemoriesGuestApi,
	type MemoriesGuestApi,
	type MemoriesReservation,
} from '@/lib/memories/client/api';
import type {
	MemoriesGuestProfile,
	MemoriesGuestQuota,
	MemoriesMediaPublicItem,
	MemoriesSpaceSummary,
} from '@/lib/memories/contract/catalog';
import {
	MEMORIES_ALLOWED_MIME_TYPES,
	MEMORIES_MAX_IMAGE_BYTES,
	MEMORIES_MAX_VIDEO_BYTES,
} from '@/lib/memories/contract/media-policy';
import {
	memoriesCaptureCopy as copy,
	memoriesGalleryCopy as galleryCopy,
} from '@/lib/memories/copy';
import { fetchPutTransport } from '@/lib/memories/client/upload-pipeline';
import { buildMemoriesChallenges } from '@/lib/memories/challenges';
import { memoriesChallengesCopy as challengesCopy } from '@/lib/memories/copy';
import { memoriesChallengeStorageKey } from '@/lib/memories/client/challenge-store';

jest.mock('@/lib/memories/client/api', () => {
	const actual = jest.requireActual<typeof import('@/lib/memories/client/api')>(
		'@/lib/memories/client/api',
	);
	return { ...actual, createMemoriesGuestApi: jest.fn() };
});

jest.mock('@/lib/memories/client/media-prep', () => {
	const actual = jest.requireActual<typeof import('@/lib/memories/client/media-prep')>(
		'@/lib/memories/client/media-prep',
	);
	return {
		...actual,
		optimizeMemoriesImage: jest.fn(async (file: File) => file),
		measureVideoDurationSeconds: jest.fn(async () => 5),
		calculateFileSha256Hex: jest.fn(async () => 'ab'.repeat(32)),
	};
});

Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });

const PUBLIC_SLUG = 'victoria-y-roberto';
const CHECKSUM = 'ab'.repeat(32);

const PROFILE: MemoriesGuestProfile = {
	displayName: 'Tía Ana',
	expiresAt: '2027-01-30T06:00:00.000Z',
};

const QUOTA: MemoriesGuestQuota = {
	files: { used: 0, remaining: 20, limit: 20 },
	videos: { used: 0, remaining: 5, limit: 5 },
	bytes: { used: 0, remaining: 512 * 1024 * 1024, limit: 512 * 1024 * 1024 },
	inFlight: { used: 0, remaining: 2, limit: 2 },
};

function buildSpace(windowState: MemoriesSpaceSummary['windowState']): MemoriesSpaceSummary {
	return {
		publicSlug: PUBLIC_SLUG,
		eventTitle: 'Boda de Victoria y Roberto',
		timeZone: 'America/Mazatlan',
		uploadStartsAt: '2026-10-30T18:00:00.000Z',
		uploadEndsAt: '2026-11-02T06:00:00.000Z',
		retentionEndsAt: '2027-01-30T06:00:00.000Z',
		windowState,
	};
}

function buildItem(overrides: Partial<MemoriesMediaPublicItem> = {}): MemoriesMediaPublicItem {
	return {
		id: 'item-1',
		mimeType: 'image/png',
		sizeBytes: 4,
		durationSeconds: null,
		caption: '',
		status: 'uploading',
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		acceptedAt: null,
		rejectedAt: null,
		deletedAt: null,
		hasThumbnail: false,
		...overrides,
	};
}

function buildReservation(): MemoriesReservation & {
	upload: NonNullable<MemoriesReservation['upload']>;
} {
	return {
		item: buildItem(),
		upload: {
			uploadUrl: 'https://memories-upload.example.invalid/upload/victoria-y-roberto',
			requiredHeaders: {
				Authorization: 'Bearer capability.signature',
				'Content-Type': 'image/png',
				'x-amz-checksum-sha256': CHECKSUM,
			},
			expiresAt: new Date(Date.now() + 300_000).toISOString(),
		},
	};
}

function createGuestApiFake(): jest.Mocked<MemoriesGuestApi> {
	const itemsUrl = `/api/memories/${PUBLIC_SLUG}/items`;
	const fake = {
		itemsUrl,
		itemMediaUrl: jest.fn((itemId: string) => `${itemsUrl}/${encodeURIComponent(itemId)}`),
		itemThumbnailUrl: jest.fn(
			(itemId: string) => `${itemsUrl}/${encodeURIComponent(itemId)}?variant=thumb`,
		),
		getSession: jest.fn(),
		createSession: jest.fn(),
		recoverSession: jest.fn(),
		updateProfile: jest.fn(),
		endSession: jest.fn(),
		rotateRecoveryCode: jest.fn(),
		listItems: jest.fn(),
		reserve: jest.fn(),
		complete: jest.fn(),
		updateCaption: jest.fn(),
		deleteItem: jest.fn(),
	};
	return fake as unknown as jest.Mocked<MemoriesGuestApi>;
}

function httpResponse(status: number): Response {
	return { ok: status >= 200 && status < 300, status, json: async () => null } as Response;
}

const mockedCreateGuestApi = createMemoriesGuestApi as jest.MockedFunction<
	typeof createMemoriesGuestApi
>;

const pngFile = (name = 'familia.png') =>
	new File([new Uint8Array([1, 2, 3, 4])], name, { type: 'image/png' });

describe('MemoriesCapture island', () => {
	let guestApi: jest.Mocked<MemoriesGuestApi>;

	beforeEach(() => {
		// The global fetch stub from tests/setup.ts keeps its call history across tests.
		(globalThis.fetch as jest.Mock).mockClear();
		guestApi = createGuestApiFake();
		mockedCreateGuestApi.mockReset();
		mockedCreateGuestApi.mockReturnValue(guestApi);
		guestApi.listItems.mockResolvedValue({ items: [], quota: QUOTA });
	});

	type Space = MemoriesSpaceSummary['windowState'];
	type User = ReturnType<typeof userEvent.setup>;

	function renderCapture(
		windowState: Space = 'open',
		props: Partial<Parameters<typeof MemoriesCapture>[0]> = {},
	) {
		return render(
			<MemoriesCapture
				space={buildSpace(windowState)}
				maxSessionVideos={5}
				putFile={fetchPutTransport}
				{...props}
			/>,
		);
	}

	async function pickFiles(user: User, ...files: File[]) {
		await user.upload(await screen.findByLabelText(copy.chooseFile), files);
	}

	/** «Mis recuerdos» lives in its own tab next to «Compartir». */
	async function openMyMemories(user: User) {
		await user.click(await screen.findByRole('tab', { name: new RegExp(copy.myMemories) }));
	}

	async function uploadPicked(user: User) {
		await user.click(screen.getByRole('button', { name: /^Subir \d+ recuerdos?$/ }));
	}

	it('builds the guest API from the public slug received in the space summary', async () => {
		guestApi.getSession.mockResolvedValue(null);

		renderCapture();

		await waitFor(() => expect(guestApi.getSession).toHaveBeenCalledTimes(1));
		expect(mockedCreateGuestApi).toHaveBeenCalledWith(PUBLIC_SLUG);
	});

	it('asks a fresh visitor for a name once before offering the file picker', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(null);
		guestApi.createSession.mockResolvedValue({
			profile: PROFILE,
			recoveryCode: 'ABCD-EFGH-JKLM',
		});

		renderCapture();

		const nameInput = screen.getByLabelText(copy.displayNameLabel);
		expect(screen.getByText(copy.welcomeNameHelp)).toBeInTheDocument();
		expect(screen.queryByLabelText(copy.chooseFile)).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: copy.continueLabel })).toBeDisabled();

		await user.type(nameInput, PROFILE.displayName);
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));

		expect(await screen.findByLabelText(copy.chooseFile)).toBeEnabled();
		expect(guestApi.createSession).toHaveBeenCalledWith(PROFILE.displayName);
		expect(screen.getByText(PROFILE.displayName)).toBeInTheDocument();
		// The recovery code waits for the first saved memory, when it starts to matter.
		expect(screen.queryByText('ABCD-EFGH-JKLM')).not.toBeInTheDocument();
		expect(guestApi.listItems).toHaveBeenCalled();
	});

	it('shows the recovery code after the first saved memory', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(null);
		guestApi.createSession.mockResolvedValue({
			profile: PROFILE,
			recoveryCode: 'ABCD-EFGH-JKLM',
		});
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await user.type(screen.getByLabelText(copy.displayNameLabel), PROFILE.displayName);
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByText('ABCD-EFGH-JKLM')).toBeInTheDocument();
		expect(screen.getByText(copy.recoveryCodeTitle)).toBeInTheDocument();
		expect(screen.getByText(copy.thanks(PROFILE.displayName))).toBeInTheDocument();
	});

	it('opens «Mis recuerdos» from the thanks screen and keeps the new code there', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(null);
		guestApi.createSession.mockResolvedValue({
			profile: PROFILE,
			recoveryCode: 'ABCD-EFGH-JKLM',
		});
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await user.type(screen.getByLabelText(copy.displayNameLabel), PROFILE.displayName);
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));
		await pickFiles(user, pngFile());
		await uploadPicked(user);
		await user.click(await screen.findByRole('button', { name: copy.viewMemories }));

		const tab = screen.getByRole('tab', { name: new RegExp(copy.myMemories) });
		expect(tab).toHaveAttribute('aria-selected', 'true');
		expect(screen.getByRole('tabpanel')).toHaveTextContent('ABCD-EFGH-JKLM');
		// Arrow keys move between the two tabs.
		tab.focus();
		await user.keyboard('{ArrowLeft}');
		expect(screen.getByRole('tab', { name: copy.tabShare })).toHaveFocus();
		expect(await screen.findByLabelText(copy.chooseFile)).toBeEnabled();
	});

	it('leads a fresh visitor through three steps, moving focus to each new one', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(null);
		guestApi.createSession.mockResolvedValue({ profile: PROFILE, recoveryCode: null });
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));
		const [nameStep, photosStep, doneStep] = copy.stepNames;

		renderCapture();
		expect(screen.getByText(copy.stepCurrent(1, 3, nameStep))).toBeInTheDocument();

		await user.type(screen.getByLabelText(copy.displayNameLabel), PROFILE.displayName);
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));
		expect(await screen.findByText(copy.stepCurrent(2, 3, photosStep))).toHaveFocus();

		await pickFiles(user, pngFile());
		await uploadPicked(user);

		const thanks = await screen.findByRole('heading', {
			name: copy.thanks(PROFILE.displayName),
		});
		expect(thanks).toHaveFocus();
		expect(screen.getByText(copy.stepCurrent(3, 3, doneStep))).toBeInTheDocument();
		// Once every file is saved the summary says so; the per-file rows step aside.
		expect(screen.queryByText(copy.statusDone)).not.toBeInTheDocument();
	});

	it('puts a returning guest on the photos step without taking the focus', async () => {
		guestApi.getSession.mockResolvedValue(PROFILE);

		renderCapture();

		expect(
			await screen.findByText(copy.stepCurrent(2, 3, copy.stepNames[1])),
		).not.toHaveFocus();
		expect(document.body).toHaveFocus();
	});

	it('offers a single retry when part of the batch was saved', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve
			.mockResolvedValueOnce(buildReservation())
			.mockRejectedValueOnce(new MemoriesRequestError(429, 'rate_limited'));
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'));
		await uploadPicked(user);

		expect(await screen.findByText(copy.failedCount(1))).toBeInTheDocument();
		expect(screen.getAllByRole('button', { name: copy.retryAll(1) })).toHaveLength(1);
	});

	it('retries every failed file of the batch from one button', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve
			.mockRejectedValueOnce(new MemoriesRequestError(429, 'rate_limited'))
			.mockRejectedValueOnce(new MemoriesRequestError(429, 'rate_limited'))
			.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'));
		await uploadPicked(user);

		expect(await screen.findByRole('heading', { name: copy.noneSaved })).toBeInTheDocument();
		expect(screen.getByText(copy.stepCurrent(2, 3, copy.stepNames[1]))).toBeInTheDocument();
		await user.click(screen.getByRole('button', { name: copy.retryAll(2) }));

		expect(await screen.findByText(copy.successCount(2))).toBeInTheDocument();
		expect(guestApi.reserve).toHaveBeenCalledTimes(4);
	});

	it('reserves, PUTs the file to the signed upload URL with the required headers, then completes', async () => {
		const user = userEvent.setup();
		const reservation = buildReservation();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(reservation);
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(200));

		renderCapture();
		await screen.findByText(PROFILE.displayName);

		const file = pngFile();
		await pickFiles(user, file);
		expect(screen.getByText('familia.png')).toBeInTheDocument();
		expect(guestApi.reserve).not.toHaveBeenCalled();

		await user.click(screen.getByRole('button', { name: copy.confirmUploadCount(1) }));

		expect(await screen.findByText(copy.successCount(1))).toBeInTheDocument();

		expect(guestApi.reserve).toHaveBeenCalledTimes(1);
		const reserveInput = guestApi.reserve.mock.calls[0][0];
		expect(reserveInput).toMatchObject({
			mimeType: 'image/png',
			sizeBytes: file.size,
			checksumSha256: CHECKSUM,
			durationSeconds: undefined,
		});
		expect(reserveInput.clientRequestId).toMatch(/^[0-9a-f-]{36}$/i);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [putUrl, putInit] = fetchMock.mock.calls[0];
		expect(putUrl).toBe(reservation.upload.uploadUrl);
		expect(putInit).toMatchObject({
			method: 'PUT',
			headers: reservation.upload.requiredHeaders,
		});
		expect((putInit as RequestInit).body).toBeInstanceOf(File);

		expect(guestApi.complete).toHaveBeenCalledWith(reservation.item.id);
		const reserveOrder = guestApi.reserve.mock.invocationCallOrder[0];
		const putOrder = fetchMock.mock.invocationCallOrder[0];
		const completeOrder = guestApi.complete.mock.invocationCallOrder[0];
		expect(reserveOrder).toBeLessThan(putOrder);
		expect(putOrder).toBeLessThan(completeOrder);
	});

	it('uploads several files with one caption and counts the saved ones', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		let next = 0;
		guestApi.reserve.mockImplementation(async () => {
			next += 1;
			return { ...buildReservation(), item: buildItem({ id: `item-${next}` }) };
		});
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		guestApi.updateCaption.mockResolvedValue({ item: buildItem() });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'), pngFile('tres.png'));
		expect(screen.getByRole('heading', { name: copy.reviewTitle(3) })).toBeInTheDocument();

		await user.click(screen.getByText(copy.captionToggle));
		await user.type(screen.getByLabelText(copy.captionLabelAll), 'Primer baile');
		await user.click(screen.getByRole('button', { name: copy.confirmUploadCount(3) }));

		expect(await screen.findByText(copy.successCount(3))).toBeInTheDocument();
		expect(guestApi.reserve).toHaveBeenCalledTimes(3);
		expect(guestApi.updateCaption).toHaveBeenCalledTimes(3);
		expect(guestApi.updateCaption).toHaveBeenCalledWith('item-2', 'Primer baile');
		expect(
			new Set(guestApi.reserve.mock.calls.map(([input]) => input.clientRequestId)).size,
		).toBe(3);
	});

	it('lets the guest drop a picked file before uploading', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'));
		await user.click(screen.getByRole('button', { name: copy.removeFile('uno.png') }));

		expect(screen.queryByText('uno.png')).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: copy.confirmUploadCount(1) })).toBeEnabled();
	});

	it('hides the upload panel when the window is closed while keeping the guest catalog', async () => {
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems.mockResolvedValue({
			items: [buildItem({ id: 'accepted-item', status: 'accepted', caption: 'Familia' })],
			quota: QUOTA,
		});

		renderCapture('closed');

		expect(await screen.findByRole('heading', { name: /Mis recuerdos/ })).toBeInTheDocument();
		expect(await screen.findByRole('img', { name: 'Familia' })).toHaveAttribute(
			'src',
			`/api/memories/${PUBLIC_SLUG}/items/accepted-item?variant=thumb`,
		);
		expect(screen.getByText(PROFILE.displayName)).toBeInTheDocument();
		expect(screen.queryByLabelText(copy.chooseFile)).not.toBeInTheDocument();
	});

	it('shows a first frame and a video badge on a video without thumbnail, and plays it in its options', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems.mockResolvedValue({
			items: [
				buildItem({
					id: 'video-item',
					status: 'accepted',
					caption: 'Baile',
					mimeType: 'video/mp4',
					hasThumbnail: false,
				}),
			],
			quota: QUOTA,
		});

		const { container } = renderCapture();
		await openMyMemories(user);
		const tile = await screen.findByRole('button', { name: /Baile/ });
		const tileVideo = tile.querySelector('video');
		// WebKit paints no frame for preload="metadata" without a start offset.
		expect(tileVideo).toHaveAttribute(
			'src',
			`/api/memories/${PUBLIC_SLUG}/items/video-item#t=0.001`,
		);
		expect(within(tile).getByText(galleryCopy.video)).toBeInTheDocument();

		await user.click(tile);
		const sheet = screen.getByRole('dialog', { name: copy.memoryOptions });
		const player = sheet.querySelector('video');
		expect(player).toHaveAttribute('controls');
		expect(player).toHaveAttribute('playsinline');
		expect(player).toHaveAttribute(
			'src',
			`/api/memories/${PUBLIC_SLUG}/items/video-item#t=0.001`,
		);
		expect(container.querySelectorAll('img.memories-guest-sheet__media')).toHaveLength(0);
	});

	it('offers a calendar reminder instead of the form before the window opens', async () => {
		guestApi.getSession.mockResolvedValue(null);

		renderCapture('before');

		expect(screen.getByRole('button', { name: copy.addToCalendar })).toBeInTheDocument();
		expect(screen.queryByLabelText(copy.displayNameLabel)).not.toBeInTheDocument();
	});

	it('deletes one of the guest memories after confirming in its options', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems.mockResolvedValue({
			items: [buildItem({ id: 'accepted-item', status: 'accepted', caption: 'Familia' })],
			quota: QUOTA,
		});
		guestApi.deleteItem.mockResolvedValue({ success: true });

		renderCapture();
		await openMyMemories(user);
		await user.click(await screen.findByRole('button', { name: /Familia/ }));
		const sheet = screen.getByRole('dialog', { name: copy.memoryOptions });
		await user.click(within(sheet).getByRole('button', { name: copy.deleteMemory }));
		expect(within(sheet).getByText(copy.deleteBody)).toBeInTheDocument();
		await user.click(within(sheet).getByRole('button', { name: copy.deleteMemory }));

		await waitFor(() => expect(guestApi.deleteItem).toHaveBeenCalledWith('accepted-item'));
		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
	});

	it('rejects an oversized image locally without reserving capacity', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(200));

		renderCapture();
		await screen.findByText(PROFILE.displayName);

		const oversized = new File([new Uint8Array(MEMORIES_MAX_IMAGE_BYTES + 1)], 'grande.png', {
			type: 'image/png',
		});
		await pickFiles(user, oversized);
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.fileTooLarge);
		expect(guestApi.reserve).not.toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('confirms a replayed upload whose bytes already arrived without sending them again', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue({
			item: buildItem({ status: 'validating' }),
			upload: null,
		});
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(200));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByText(copy.successCount(1))).toBeInTheDocument();
		expect(fetchMock).not.toHaveBeenCalled();
		expect(guestApi.complete).toHaveBeenCalledWith('item-1');
	});

	it.each([
		['a closed reservation', 'reserve'],
		['a released reservation', 'complete'],
	] as const)('starts over with a new request id after %s', async (_label, failingStep) => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		if (failingStep === 'reserve') {
			guestApi.reserve.mockRejectedValueOnce(new MemoriesRequestError(409, 'conflict'));
		} else {
			guestApi.reserve.mockResolvedValueOnce(buildReservation());
			guestApi.complete.mockRejectedValueOnce(new MemoriesRequestError(404, 'not_found'));
			jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(200));
		}

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.uploadExpired);
		expect(guestApi.complete).toHaveBeenCalledTimes(failingStep === 'complete' ? 1 : 0);

		guestApi.reserve.mockRejectedValueOnce(new MemoriesRequestError(429, 'rate_limited'));
		await user.click(screen.getByRole('button', { name: copy.retry }));

		await waitFor(() => expect(guestApi.reserve).toHaveBeenCalledTimes(2));
		const [first, second] = guestApi.reserve.mock.calls.map(([input]) => input);
		expect(second.clientRequestId).not.toBe(first.clientRequestId);
	});

	it('maps a 429 reservation failure to the rate-limited copy', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockRejectedValue(new MemoriesRequestError(429, 'rate_limited'));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile('rapido.png'));
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.rateLimited);
		expect(guestApi.reserve).toHaveBeenCalledTimes(1);
		expect(guestApi.complete).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: copy.retry })).toBeInTheDocument();
	});

	it.each([
		['a throttled request', new MemoriesRequestError(429, 'rate_limited'), copy.rateLimited],
		['an unavailable space', new MemoriesRequestError(404, 'not_found'), copy.unavailable],
		['a dropped connection', new MemoriesRequestError(null), copy.unavailable],
	])('says why the session could not start after %s', async (_label, failure, message) => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(null);
		guestApi.createSession.mockRejectedValueOnce(failure);

		renderCapture();
		await user.type(screen.getByLabelText(copy.displayNameLabel), PROFILE.displayName);
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));

		expect(await screen.findByRole('alert')).toHaveTextContent(message);

		guestApi.createSession.mockResolvedValueOnce({ profile: PROFILE, recoveryCode: null });
		await user.click(screen.getByRole('button', { name: copy.continueLabel }));

		expect(await screen.findByLabelText(copy.chooseFile)).toBeEnabled();
		expect(screen.queryByRole('alert')).not.toBeInTheDocument();
	});

	it('says that the session lookup failed on arrival instead of staying silent', async () => {
		guestApi.getSession.mockRejectedValue(new MemoriesRequestError(503, 'service_unavailable'));

		renderCapture();

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.unavailable);
		expect(screen.getByLabelText(copy.displayNameLabel)).toBeInTheDocument();
	});

	it('says why the display name could not be saved', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.updateProfile.mockRejectedValue(new MemoriesRequestError(401, 'unauthorized'));

		renderCapture();
		await user.click(await screen.findByRole('button', { name: copy.changeName }));
		await user.click(screen.getByRole('button', { name: copy.saveLabel }));

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.sessionLost);
	});

	it('leaves the session after the guest confirms and asks for the name again', async () => {
		const user = userEvent.setup();
		const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.endSession.mockResolvedValue(undefined);

		renderCapture();
		await user.click(await screen.findByRole('button', { name: copy.changeName }));
		await user.click(screen.getByRole('button', { name: copy.leaveSession }));

		expect(confirm).toHaveBeenCalledWith(copy.leaveSessionConfirm);
		expect(guestApi.endSession).toHaveBeenCalledTimes(1);
		expect(await screen.findByLabelText(copy.displayNameLabel)).toHaveValue('');
		expect(screen.queryByText(PROFILE.displayName)).not.toBeInTheDocument();
		expect(screen.queryByText(copy.myMemories)).not.toBeInTheDocument();
		confirm.mockRestore();
	});

	it('keeps the session when the guest cancels the leave confirmation', async () => {
		const user = userEvent.setup();
		const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
		guestApi.getSession.mockResolvedValue(PROFILE);

		renderCapture();
		await user.click(await screen.findByRole('button', { name: copy.changeName }));
		await user.click(screen.getByRole('button', { name: copy.leaveSession }));

		expect(guestApi.endSession).not.toHaveBeenCalled();
		expect(screen.getByLabelText(copy.displayNameLabel)).toHaveValue(PROFILE.displayName);
		confirm.mockRestore();
	});

	it('shows a new recovery code with a copy button from «Mis recuerdos»', async () => {
		const user = userEvent.setup();
		const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.rotateRecoveryCode.mockResolvedValue('WXYZ-2345-6789');

		renderCapture();
		await openMyMemories(user);
		await user.click(await screen.findByRole('button', { name: copy.showRecoveryCode }));

		expect(confirm).toHaveBeenCalledWith(copy.showRecoveryCodeConfirm);
		expect(await screen.findByText('WXYZ-2345-6789')).toBeInTheDocument();
		expect(screen.getByRole('button', { name: copy.copyRecoveryCode })).toBeInTheDocument();
		expect(
			screen.queryByRole('button', { name: copy.showRecoveryCode }),
		).not.toBeInTheDocument();
		confirm.mockRestore();
	});

	it('says when a new recovery code could not be issued', async () => {
		const user = userEvent.setup();
		const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.rotateRecoveryCode.mockRejectedValue(
			new MemoriesRequestError(429, 'rate_limited'),
		);

		renderCapture();
		await openMyMemories(user);
		await user.click(await screen.findByRole('button', { name: copy.showRecoveryCode }));

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.showRecoveryCodeFailed);
		expect(screen.getByRole('button', { name: copy.showRecoveryCode })).toBeEnabled();
		confirm.mockRestore();
	});

	it('treats a file the storage already holds as sent and goes on to confirm it', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		// The first PUT stored the object but its response was lost; the retry gets 412.
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(412));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByText(copy.successCount(1))).toBeInTheDocument();
		expect(guestApi.complete).toHaveBeenCalledWith('item-1');
	});

	it('retries a failed video upload with the same request id and duration', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		jest.spyOn(globalThis, 'fetch')
			.mockRejectedValueOnce(new TypeError('Load failed'))
			.mockResolvedValue(httpResponse(201));

		renderCapture('open', { readVideoDurationSeconds: async () => 12.345678 });
		await screen.findByText(PROFILE.displayName);
		await pickFiles(
			user,
			new File([new Uint8Array([1, 2, 3, 4])], 'baile.mov', { type: 'video/quicktime' }),
		);
		await uploadPicked(user);
		expect(await screen.findByRole('alert')).toHaveTextContent(copy.putFailed);

		await user.click(screen.getByRole('button', { name: copy.retry }));

		expect(await screen.findByText(copy.successCount(1))).toBeInTheDocument();
		const [first, second] = guestApi.reserve.mock.calls.map(([input]) => input);
		expect(second).toEqual(first);
		expect(first).toMatchObject({ mimeType: 'video/quicktime', durationSeconds: 12.345678 });
	});

	it.each([
		['the per-guest file limit', 'session_files', copy.sessionFilesReached],
		['the per-guest video limit', 'session_videos', copy.sessionVideosReached],
		['the per-guest storage limit', 'session_bytes', copy.sessionBytesReached],
		['the event capacity', 'event_capacity', copy.eventFull],
	])('names %s when the reservation is refused', async (_label, reason, message) => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockRejectedValue(new MemoriesRequestError(409, 'limit_reached', reason));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(message);
	});

	it('stops the rest of the batch once the guest file limit is reached', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockRejectedValue(
			new MemoriesRequestError(409, 'limit_reached', 'session_files'),
		);

		renderCapture('open', {});
		await screen.findByText(PROFILE.displayName);
		await pickFiles(
			user,
			pngFile('a.png'),
			pngFile('b.png'),
			pngFile('c.png'),
			pngFile('d.png'),
		);
		await uploadPicked(user);

		expect(await screen.findAllByText(copy.sessionFilesReached)).toHaveLength(4);
		// Two ran at once; the two still waiting were not attempted.
		expect(guestApi.reserve).toHaveBeenCalledTimes(2);
	});

	it('stops confirming and asks to reload when the session is gone', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockRejectedValue(new MemoriesRequestError(401, 'unauthorized'));
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.sessionLost);
		expect(guestApi.complete).toHaveBeenCalledTimes(1);
	});

	it('explains an upload that failed validation instead of a bare status word', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'rejected' }) });
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByText(copy.completionRejected)).toBeInTheDocument();
		expect(screen.getByRole('heading', { name: copy.noneSaved })).toBeInTheDocument();
		expect(screen.queryByText(copy.successCount(1))).not.toBeInTheDocument();
	});

	it('waits while the guest is offline and resumes on its own when the signal returns', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.reserve.mockResolvedValue(buildReservation());
		guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
		const online = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
		jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));

		try {
			renderCapture();
			await screen.findByText(PROFILE.displayName);
			await pickFiles(user, pngFile());
			await uploadPicked(user);

			expect(await screen.findByText(copy.offline)).toBeInTheDocument();
			expect(screen.getByText(copy.statusWaiting)).toBeInTheDocument();
			expect(guestApi.reserve).not.toHaveBeenCalled();

			online.mockReturnValue(true);
			act(() => {
				window.dispatchEvent(new Event('online'));
			});

			expect(await screen.findByText(copy.successCount(1))).toBeInTheDocument();
			expect(guestApi.reserve).toHaveBeenCalledTimes(1);
		} finally {
			online.mockRestore();
		}
	});

	it('after a reload during confirmation, confirms the validating file of the guest again', async () => {
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems
			.mockResolvedValueOnce({
				items: [buildItem({ id: 'interrupted', status: 'validating' })],
				quota: QUOTA,
			})
			.mockResolvedValue({
				items: [buildItem({ id: 'interrupted', status: 'accepted' })],
				quota: QUOTA,
			});
		guestApi.complete.mockResolvedValue({
			item: buildItem({ id: 'interrupted', status: 'accepted' }),
		});

		renderCapture();

		await waitFor(() => expect(guestApi.listItems).toHaveBeenCalledTimes(2));
		expect(guestApi.complete).toHaveBeenCalledTimes(1);
		expect(guestApi.complete).toHaveBeenCalledWith('interrupted');
		await waitFor(() =>
			expect(screen.queryByText(copy.validationPending)).not.toBeInTheDocument(),
		);
	});

	it('tells the guest to choose again a file whose upload never finished', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems.mockResolvedValue({
			items: [
				buildItem({
					id: 'stale',
					status: 'uploading',
					createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
				}),
				buildItem({
					id: 'fresh',
					status: 'uploading',
					createdAt: new Date().toISOString(),
				}),
			],
			quota: QUOTA,
		});

		renderCapture();
		await openMyMemories(user);

		expect(await screen.findByText(copy.uploadUnfinished)).toBeInTheDocument();
		expect(screen.getByText(copy.validationPending)).toBeInTheDocument();
		expect(guestApi.complete).not.toHaveBeenCalled();
	});

	it('hides a repeated file from «Mis recuerdos» and never confirms it again', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		guestApi.listItems.mockResolvedValue({
			items: [
				buildItem({ id: 'original', status: 'accepted' }),
				buildItem({ id: 'repeated', status: 'duplicate' }),
			],
			quota: QUOTA,
		});

		renderCapture();
		await openMyMemories(user);

		const heading = await screen.findByRole('heading', { name: `${copy.myMemories} 1` });
		const section = heading.closest('section') as HTMLElement;
		expect(within(section).getAllByRole('listitem')).toHaveLength(1);
		expect(screen.queryByText(copy.duplicate)).not.toBeInTheDocument();
		expect(guestApi.complete).not.toHaveBeenCalled();
	});

	it('after a reload mid-upload, shows the pending file and explains why a new upload must wait', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		// The page was reloaded while two files were uploading: the server still holds both slots.
		guestApi.listItems.mockResolvedValue({
			items: [
				buildItem({
					id: 'pending-1',
					status: 'uploading',
					createdAt: new Date().toISOString(),
				}),
				buildItem({
					id: 'pending-2',
					status: 'uploading',
					createdAt: new Date().toISOString(),
				}),
			],
			quota: { ...QUOTA, inFlight: { used: 2, remaining: 0, limit: 2 } },
		});
		guestApi.reserve.mockRejectedValue(
			new MemoriesRequestError(429, 'rate_limited', 'uploads_in_progress'),
		);

		renderCapture();
		await openMyMemories(user);

		expect(await screen.findAllByText(copy.validationPending)).toHaveLength(2);
		await user.click(screen.getByRole('tab', { name: copy.tabShare }));
		await pickFiles(user, pngFile());
		await uploadPicked(user);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.uploadsInProgress);
	});

	it('offers the file picker every format the upload policy accepts, several at a time', async () => {
		guestApi.getSession.mockResolvedValue(PROFILE);

		renderCapture();

		const input = await screen.findByLabelText(copy.chooseFile);
		expect(input.getAttribute('accept')?.split(',').sort()).toEqual(
			Object.keys(MEMORIES_ALLOWED_MIME_TYPES).sort(),
		);
		expect(input).toHaveAttribute('multiple');
	});

	it('flags an oversized video in the preview with advice, before anything is sent', async () => {
		const user = userEvent.setup();
		guestApi.getSession.mockResolvedValue(PROFILE);
		const oversized = new File([new Uint8Array(4)], 'baile.mp4', { type: 'video/mp4' });
		Object.defineProperty(oversized, 'size', { value: MEMORIES_MAX_VIDEO_BYTES + 1 });

		renderCapture();
		await screen.findByText(PROFILE.displayName);
		await pickFiles(user, oversized);

		expect(await screen.findByRole('alert')).toHaveTextContent(copy.videoTooLarge);
		expect(screen.getByRole('button', { name: copy.confirmUploadCount(0) })).toBeDisabled();
		expect(guestApi.reserve).not.toHaveBeenCalled();
	});

	describe('photo challenges', () => {
		const challenges = buildMemoriesChallenges({ eventType: 'xv', honoree: 'Naomi Alina' });
		const [first, second, third] = challenges;

		beforeEach(() => {
			window.localStorage.clear();
			guestApi.getSession.mockResolvedValue(PROFILE);
			guestApi.reserve.mockResolvedValue(buildReservation());
			guestApi.complete.mockResolvedValue({ item: buildItem({ status: 'accepted' }) });
			jest.spyOn(globalThis, 'fetch').mockResolvedValue(httpResponse(201));
		});

		afterEach(() => {
			jest.restoreAllMocks();
		});

		it('shows the challenges and folded tips under the picker of a signed-in guest', async () => {
			renderCapture('open', { challenges });

			expect(await screen.findByLabelText(copy.chooseFile)).toBeEnabled();
			expect(screen.getByRole('heading', { name: challengesCopy.title })).toBeInTheDocument();
			expect(screen.getByText(challengesCopy.toNext(0, 2, 'Bronce'))).toBeInTheDocument();
			expect(screen.getByLabelText('Una foto con Naomi Alina')).not.toBeChecked();
			expect(
				screen.getByRole('button', { name: challengesCopy.tipsTitle }),
			).toBeInTheDocument();
			// The full list and the storage note wait in a sheet.
			await userEvent
				.setup()
				.click(
					screen.getByRole('button', { name: challengesCopy.showAll(challenges.length) }),
				);
			const sheet = screen.getByRole('dialog', { name: challengesCopy.title });
			expect(within(sheet).getAllByRole('checkbox')).toHaveLength(challenges.length);
			expect(within(sheet).getByText(challengesCopy.intro)).toBeInTheDocument();
		});

		it('keeps progress saved on this phone and restores it on the next visit', async () => {
			const user = userEvent.setup();
			const { unmount } = renderCapture('open', { challenges });

			await user.click(await screen.findByLabelText(first.text));
			await user.click(screen.getByLabelText(second.text));

			expect(screen.getByText(challengesCopy.toNext(2, 5, 'Plata'))).toBeInTheDocument();
			expect(
				JSON.parse(
					window.localStorage.getItem(memoriesChallengeStorageKey(PUBLIC_SLUG)) ?? '[]',
				),
			).toEqual([first.id, second.id]);

			unmount();
			renderCapture('open', { challenges });
			expect(await screen.findByLabelText(second.text)).toBeChecked();
		});

		it('ticks a tagged challenge only once the batch saves, and celebrates the new medal', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });

			await user.click(await screen.findByLabelText(first.text));
			await pickFiles(user, pngFile());
			const tagger = screen.getByRole('group', { name: challengesCopy.tagTitle });
			await user.click(within(tagger).getByRole('button', { name: third.text }));
			await uploadPicked(user);

			expect(await screen.findByText(challengesCopy.celebrate('Bronce'))).toBeInTheDocument();
			expect(
				JSON.parse(
					window.localStorage.getItem(memoriesChallengeStorageKey(PUBLIC_SLUG)) ?? '[]',
				),
			).toEqual([first.id, third.id]);
		});

		it('uploads exactly as before when the phone blocks storage', async () => {
			const user = userEvent.setup();
			jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
				throw new DOMException('blocked', 'SecurityError');
			});
			jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('blocked', 'SecurityError');
			});
			renderCapture('open', { challenges });

			// The sheet says the progress will not survive, and ticking still works for this visit.
			await user.click(
				await screen.findByRole('button', {
					name: challengesCopy.showAll(challenges.length),
				}),
			);
			const sheet = screen.getByRole('dialog', { name: challengesCopy.title });
			expect(within(sheet).getByText(challengesCopy.introNotKept)).toBeInTheDocument();
			expect(screen.queryByText(challengesCopy.intro)).not.toBeInTheDocument();
			await user.click(within(sheet).getByRole('button', { name: challengesCopy.done }));
			await user.click(await screen.findByLabelText(first.text));
			expect(screen.getByLabelText(first.text)).toBeChecked();

			await pickFiles(user, pngFile());
			await uploadPicked(user);

			expect(
				await screen.findByRole('heading', { name: copy.thanks(PROFILE.displayName) }),
			).toBeInTheDocument();
			expect(guestApi.reserve).toHaveBeenCalledTimes(1);
			expect(guestApi.complete).toHaveBeenCalledTimes(1);
		});

		const saved = () =>
			JSON.parse(
				window.localStorage.getItem(memoriesChallengeStorageKey(PUBLIC_SLUG)) ?? '[]',
			);
		const seed = (...ids: string[]) =>
			window.localStorage.setItem(
				memoriesChallengeStorageKey(PUBLIC_SLUG),
				JSON.stringify(ids),
			);
		const card = () =>
			screen.getByRole('heading', { name: challengesCopy.title }).closest('section')!;
		const celebration = () => screen.queryByText(/^¡Ganó su medalla/);
		const rejected = () => new MemoriesRequestError(429, 'rate_limited');

		const taggerBox = (text: string) =>
			within(screen.getByRole('group', { name: challengesCopy.tagTitle })).getByRole(
				'button',
				{ name: text },
			);

		async function tag(user: User, text: string) {
			await user.click(taggerBox(text));
		}

		it('unticks a challenge and forgets it', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });

			const box = await screen.findByLabelText(first.text);
			await user.click(box);
			await user.click(box);

			expect(box).not.toBeChecked();
			expect(saved()).toEqual([]);
			expect(screen.getByText(challengesCopy.toNext(0, 2, 'Bronce'))).toBeInTheDocument();
		});

		it('shows two challenges, opens all in a sheet and closes it without losing ticks', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await screen.findByLabelText(copy.chooseFile);
			const boxes = () => within(card()).getAllByRole('checkbox');
			expect(boxes()).toHaveLength(2);
			const more = screen.getByRole('button', { name: challengesCopy.showAll(10) });
			expect(more).toHaveAttribute('aria-haspopup', 'dialog');

			await user.click(more);
			const sheet = screen.getByRole('dialog', { name: challengesCopy.title });
			expect(within(sheet).getAllByRole('checkbox')).toHaveLength(10);
			await user.click(within(sheet).getByLabelText(challenges[9].text));

			await user.click(within(sheet).getByRole('button', { name: challengesCopy.done }));
			expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
			expect(boxes()).toHaveLength(2);
			expect(more).toHaveFocus();
			expect(screen.getByText(challengesCopy.toNext(1, 2, 'Bronce'))).toBeInTheDocument();
			expect(saved()).toEqual([challenges[9].id]);
		});

		it('announces progress through one live line only', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await user.click(await screen.findByLabelText(first.text));

			const live = card().querySelectorAll('[aria-live]');
			expect(live).toHaveLength(1);
			expect(live[0]).toHaveTextContent(challengesCopy.toNext(1, 2, 'Bronce'));
		});

		it('says «all done» and offers no tagger once the ten are ticked', async () => {
			const user = userEvent.setup();
			seed(...challenges.map((challenge) => challenge.id));
			renderCapture('open', { challenges });

			expect(await screen.findByText(challengesCopy.allDone(10))).toBeInTheDocument();
			await pickFiles(user, pngFile());
			expect(screen.queryByText(challengesCopy.tagTitle)).not.toBeInTheDocument();
		});

		it('hides card, tagger and summary when the event has no challenges', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges: [] });
			await screen.findByLabelText(copy.chooseFile);
			expect(screen.queryByText(challengesCopy.title)).not.toBeInTheDocument();

			await pickFiles(user, pngFile());
			expect(screen.queryByText(challengesCopy.tagTitle)).not.toBeInTheDocument();
			await uploadPicked(user);

			await screen.findByRole('heading', { name: copy.thanks(PROFILE.displayName) });
			expect(screen.queryByText(/^Lleva /)).not.toBeInTheDocument();
		});

		it("ignores another space's progress and damaged data of its own", async () => {
			const user = userEvent.setup();
			window.localStorage.setItem(
				memoriesChallengeStorageKey('otra-fiesta'),
				JSON.stringify([first.id]),
			);
			window.localStorage.setItem(memoriesChallengeStorageKey(PUBLIC_SLUG), '{roto');
			renderCapture('open', { challenges });

			expect(await screen.findByLabelText(first.text)).not.toBeChecked();
			await user.click(screen.getByLabelText(second.text));
			expect(saved()).toEqual([second.id]);
			expect(window.localStorage.getItem(memoriesChallengeStorageKey('otra-fiesta'))).toBe(
				JSON.stringify([first.id]),
			);
		});

		it('keeps the tick and stops promising to save when a later save fails', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await user.click(await screen.findByLabelText(first.text));
			await user.click(screen.getByRole('button', { name: challengesCopy.showAll(10) }));
			const sheet = screen.getByRole('dialog', { name: challengesCopy.title });
			expect(within(sheet).getByText(challengesCopy.intro)).toBeInTheDocument();

			jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('quota', 'QuotaExceededError');
			});
			await user.click(within(sheet).getByLabelText(second.text));

			expect(within(sheet).getByLabelText(second.text)).toBeChecked();
			expect(within(sheet).getByText(challengesCopy.introNotKept)).toBeInTheDocument();
			expect(saved()).toEqual([first.id]);
		});

		// Scanning the QR twice opens a second tab; the older one must not undo its ticks.
		const otherTabSaves = (...ids: string[]) => {
			const key = memoriesChallengeStorageKey(PUBLIC_SLUG);
			window.localStorage.setItem(key, JSON.stringify(ids));
			act(() => {
				window.dispatchEvent(new StorageEvent('storage', { key }));
			});
		};

		it('picks up what another tab ticked before ticking here', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await user.click(await screen.findByLabelText(first.text));

			otherTabSaves(first.id, third.id);
			expect(screen.getByText(challengesCopy.toNext(2, 5, 'Plata'))).toBeInTheDocument();
			await user.click(screen.getByLabelText(second.text));

			expect(saved()).toEqual([first.id, second.id, third.id]);
		});

		it('reads the progress again when the guest comes back to this tab', async () => {
			renderCapture('open', { challenges });
			expect(await screen.findByLabelText(second.text)).not.toBeChecked();

			seed(second.id);
			act(() => {
				document.dispatchEvent(new Event('visibilitychange'));
			});

			expect(screen.getByLabelText(second.text)).toBeChecked();
		});

		it('ignores another space saving in another tab', async () => {
			renderCapture('open', { challenges });
			await screen.findByLabelText(first.text);
			const other = memoriesChallengeStorageKey('otra-fiesta');
			window.localStorage.setItem(other, JSON.stringify([first.id]));
			act(() => {
				window.dispatchEvent(new StorageEvent('storage', { key: other }));
			});

			expect(screen.getByLabelText(first.text)).not.toBeChecked();
		});

		it('keeps its own ticks once storage stops saving them', async () => {
			const user = userEvent.setup();
			seed(first.id);
			renderCapture('open', { challenges });
			await screen.findByText(challengesCopy.toNext(1, 2, 'Bronce'));
			jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
				throw new DOMException('quota', 'QuotaExceededError');
			});
			await user.click(screen.getByLabelText(second.text));

			act(() => {
				document.dispatchEvent(new Event('visibilitychange'));
			});

			expect(screen.getByLabelText(second.text)).toBeChecked();
			expect(screen.getByText(challengesCopy.toNext(2, 5, 'Plata'))).toBeInTheDocument();
		});

		it('drops a tag the guest unmarks before uploading', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await user.click(taggerBox(third.text));
			await uploadPicked(user);

			expect(
				await screen.findByText(challengesCopy.summary(0, 10), { exact: false }),
			).toBeInTheDocument();
			expect(saved()).toEqual([]);
		});

		it('forgets the tags of a cancelled selection', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await user.click(screen.getByRole('button', { name: copy.cancelSelection }));
			await pickFiles(user, pngFile('otra.png'));

			expect(taggerBox(third.text)).toHaveAttribute('aria-pressed', 'false');
			expect(saved()).toEqual([]);
		});

		it('forgets the tags once the guest removes every picked file', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await user.click(screen.getByRole('button', { name: copy.removeFile('familia.png') }));
			await pickFiles(user, pngFile('otra.png'));

			expect(taggerBox(third.text)).toHaveAttribute('aria-pressed', 'false');
		});

		it('offers no tagging while no picked file can be uploaded', async () => {
			const user = userEvent.setup({ applyAccept: false });
			renderCapture('open', { challenges });
			await pickFiles(user, new File(['x'], 'nota.txt', { type: 'text/plain' }));

			expect(
				screen.getByRole('button', { name: copy.removeFile('nota.txt') }),
			).toBeInTheDocument();
			expect(screen.queryByText(challengesCopy.tagTitle)).not.toBeInTheDocument();
		});

		it('keeps the tags while another picked file remains', async () => {
			const user = userEvent.setup();
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'));
			await tag(user, third.text);
			await user.click(screen.getByRole('button', { name: copy.removeFile('uno.png') }));

			expect(taggerBox(third.text)).toHaveAttribute('aria-pressed', 'true');
		});

		it('claims nothing for a failed batch, then ticks the tag when a retry saves', async () => {
			const user = userEvent.setup();
			guestApi.reserve.mockRejectedValueOnce(rejected());
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await uploadPicked(user);

			await screen.findByRole('heading', { name: copy.noneSaved });
			expect(saved()).toEqual([]);
			expect(screen.queryByText(/^Lleva /)).not.toBeInTheDocument();

			await user.click(screen.getByRole('button', { name: copy.retryAll(1) }));
			await screen.findByText(copy.successCount(1));
			expect(saved()).toEqual([third.id]);
		});

		it('drops the tags of a failed batch the guest gives up on', async () => {
			const user = userEvent.setup();
			guestApi.reserve.mockRejectedValueOnce(rejected());
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await uploadPicked(user);
			await user.click(await screen.findByRole('button', { name: copy.chooseOtherFiles }));

			await pickFiles(user, pngFile('otra.png'));
			await uploadPicked(user);
			await screen.findByText(copy.successCount(1));
			expect(saved()).toEqual([]);
		});

		it('celebrates a medal from a partial batch and keeps it through the retry', async () => {
			const user = userEvent.setup();
			seed(first.id);
			guestApi.reserve
				.mockResolvedValueOnce(buildReservation())
				.mockRejectedValueOnce(rejected());
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile('uno.png'), pngFile('dos.png'));
			await tag(user, third.text);
			await uploadPicked(user);

			await screen.findByText(copy.failedCount(1));
			expect(saved()).toEqual([first.id, third.id]);
			expect(screen.getByText(challengesCopy.celebrate('Bronce'))).toBeInTheDocument();

			await user.click(screen.getByRole('button', { name: copy.retryAll(1) }));
			await screen.findByText(copy.successCount(2));
			expect(screen.getAllByText(challengesCopy.celebrate('Bronce'))).toHaveLength(1);
			expect(saved()).toEqual([first.id, third.id]);
		});

		it('clears the note on «Subir más» and does not celebrate the same medal again', async () => {
			const user = userEvent.setup();
			seed(first.id);
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await uploadPicked(user);
			await screen.findByText(challengesCopy.celebrate('Bronce'));

			await user.click(screen.getByRole('button', { name: copy.uploadAnother }));
			expect(celebration()).not.toBeInTheDocument();
			expect(screen.queryByText(/^Lleva /)).not.toBeInTheDocument();

			await pickFiles(user, pngFile('otra.png'));
			await uploadPicked(user);
			await screen.findByText(challengesCopy.summary(2, 10), { exact: false });
			expect(celebration()).not.toBeInTheDocument();
		});

		it('moves the focus to the steps line when «Subir más» goes back to step 2', async () => {
			const user = userEvent.setup();
			seed(first.id);
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await uploadPicked(user);
			await screen.findByText(copy.successCount(1));

			await user.click(screen.getByRole('button', { name: copy.uploadAnother }));

			expect(document.body).not.toHaveFocus();
			expect(
				screen.getByRole('navigation', { name: copy.stepsLabel }).querySelector('p'),
			).toHaveFocus();
		});

		it("does not carry a medal note into the next guest's batch on a shared phone", async () => {
			const user = userEvent.setup();
			seed(first.id);
			jest.spyOn(window, 'confirm').mockReturnValue(true);
			guestApi.endSession.mockResolvedValue(undefined as never);
			guestApi.createSession.mockResolvedValue({ profile: PROFILE, recoveryCode: null });
			renderCapture('open', { challenges });
			await pickFiles(user, pngFile());
			await tag(user, third.text);
			await uploadPicked(user);
			await screen.findByText(challengesCopy.celebrate('Bronce'));

			// The thanks screen has no identity row: the guest leaves from the share screen.
			await user.click(screen.getByRole('button', { name: copy.uploadAnother }));
			await user.click(screen.getByRole('button', { name: copy.changeName }));
			await user.click(screen.getByRole('button', { name: copy.leaveSession }));
			await user.type(
				await screen.findByLabelText(copy.displayNameLabel),
				PROFILE.displayName,
			);
			await user.click(screen.getByRole('button', { name: copy.continueLabel }));
			await pickFiles(user, pngFile('otra.png'));
			await uploadPicked(user);

			await screen.findByText(challengesCopy.summary(2, 10), { exact: false });
			expect(celebration()).not.toBeInTheDocument();
		});
	});
});

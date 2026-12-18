/** @jest-environment node */
jest.mock('@/lib/server/authorization', () => ({
	requireDashboardSessionFromLocals: jest.fn(),
}));

jest.mock('@/lib/memories/server/organizer.service', () => ({
	listOrganizerUploaders: jest.fn(),
	requireOrganizerMemorySpace: jest.fn(),
}));

jest.mock('@/lib/memories/server/rate-limit', () => ({
	requireMemoriesRateLimit: jest.fn(),
}));

jest.mock('@/lib/memories/server/share.service', () => ({
	requireSharedGallerySpace: jest.fn(),
}));

jest.mock('@/lib/memories/server/guest-media.service', () => ({
	getMediaObjectForRetrieval: jest.fn(),
}));

jest.mock('@/lib/memories/server/worker-gateway', () => ({
	retrieveMemoriesObject: jest.fn(),
}));

import { GET as getUploaders } from '@/pages/api/dashboard/memories/[eventId]/uploaders';
import { GET as getGalleryItem } from '@/pages/api/memories/[slug]/gallery/[token]/items/[itemId]';
import { requireDashboardSessionFromLocals } from '@/lib/server/authorization';
import {
	listOrganizerUploaders,
	requireOrganizerMemorySpace,
} from '@/lib/memories/server/organizer.service';
import { requireMemoriesRateLimit } from '@/lib/memories/server/rate-limit';
import { requireSharedGallerySpace } from '@/lib/memories/server/share.service';
import { getMediaObjectForRetrieval } from '@/lib/memories/server/guest-media.service';
import { retrieveMemoriesObject } from '@/lib/memories/server/worker-gateway';
import { ApiError } from '@/lib/rsvp/core/errors';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';
import {
	EVENT_ID,
	ITEM_ID,
	OBJECT_KEY,
	OWNER_USER_ID,
	PUBLIC_SLUG,
	buildSpace,
} from '../unit/memories/fixtures';

const mockSessionFromLocals = jest.mocked(requireDashboardSessionFromLocals);
const mockRequireSpace = jest.mocked(requireOrganizerMemorySpace);
const mockListUploaders = jest.mocked(listOrganizerUploaders);
const mockRateLimit = jest.mocked(requireMemoriesRateLimit);
const mockSharedSpace = jest.mocked(requireSharedGallerySpace);
const mockGetObject = jest.mocked(getMediaObjectForRetrieval);
const mockRetrieve = jest.mocked(retrieveMemoriesObject);

const SPACE = buildSpace();
const HOST_SESSION = {
	userId: OWNER_USER_ID,
	email: 'host@example.com',
	accessToken: 'host-token',
	role: 'host_client' as const,
	isSuperAdmin: false,
};

describe('GET /api/dashboard/memories/[eventId]/uploaders', () => {
	const url = `https://celebra-me.com/api/dashboard/memories/${EVENT_ID}/uploaders`;

	beforeEach(() => {
		jest.resetAllMocks();
		mockSessionFromLocals.mockReturnValue(HOST_SESSION);
		mockRateLimit.mockResolvedValue(undefined);
		mockRequireSpace.mockResolvedValue(SPACE);
		mockListUploaders.mockResolvedValue([]);
	});

	it('returns 401 when dashboard session is missing', async () => {
		mockSessionFromLocals.mockImplementation(() => {
			throw new ApiError(401, 'unauthorized', 'No autorizado.');
		});

		const response = await getUploaders(
			createApiContext(createMockRequest(undefined, undefined, url), {
				eventId: EVENT_ID,
			}) as never,
		);

		expect(response.status).toBe(401);
		expect(mockRateLimit).not.toHaveBeenCalled();
		expect(mockRequireSpace).not.toHaveBeenCalled();
		expect(mockListUploaders).not.toHaveBeenCalled();
	});

	it('returns 403 when caller does not own the memory space', async () => {
		mockRequireSpace.mockRejectedValue(new ApiError(403, 'forbidden', 'No autorizado.'));

		const response = await getUploaders(
			createApiContext(createMockRequest(undefined, undefined, url), {
				eventId: EVENT_ID,
			}) as never,
		);

		expect(response.status).toBe(403);
		expect(mockListUploaders).not.toHaveBeenCalled();
	});

	it('returns 400 for a non-uuid eventId before checking session', async () => {
		const response = await getUploaders(
			createApiContext(
				createMockRequest(
					undefined,
					undefined,
					'https://celebra-me.com/api/dashboard/memories/not-a-uuid/uploaders',
				),
				{ eventId: 'not-a-uuid' },
			) as never,
		);

		expect(response.status).toBe(400);
		expect(mockSessionFromLocals).not.toHaveBeenCalled();
	});

	it('returns uploaders with private cache headers for authorized organizer', async () => {
		const uploaders = [{ displayName: 'Ana', count: 3 }];
		mockListUploaders.mockResolvedValue(uploaders as never);

		const response = await getUploaders(
			createApiContext(createMockRequest(undefined, undefined, url), {
				eventId: EVENT_ID,
			}) as never,
		);

		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe('no-store, private');
		await expect(response.json()).resolves.toEqual({ uploaders });
		expect(mockRateLimit).toHaveBeenCalledWith(expect.anything(), 'organizer', OWNER_USER_ID);
		expect(mockRequireSpace).toHaveBeenCalledWith(EVENT_ID, HOST_SESSION);
		expect(mockListUploaders).toHaveBeenCalledWith(SPACE);
	});
});

describe('GET /api/memories/[slug]/gallery/[token]/items/[itemId]', () => {
	const TOKEN = 'valid-gallery-token';
	const ITEM_URL = `https://celebra-me.com/api/memories/${PUBLIC_SLUG}/gallery/${TOKEN}/items/${ITEM_ID}`;
	const MEDIA_OBJECT = {
		objectKey: OBJECT_KEY,
		mimeType: 'image/jpeg',
		downloadName: 'recuerdo.jpg',
	};

	beforeEach(() => {
		jest.resetAllMocks();
		mockRateLimit.mockResolvedValue(undefined);
		mockSharedSpace.mockResolvedValue(SPACE);
		mockGetObject.mockResolvedValue(MEDIA_OBJECT);
		mockRetrieve.mockResolvedValue(new Response('binary', { status: 200 }));
	});

	it('denies access when gallery share token is invalid without fetching media', async () => {
		mockSharedSpace.mockRejectedValue(
			new ApiError(404, 'not_found', 'Esta galería no está disponible.'),
		);

		const response = await getGalleryItem(
			createApiContext(createMockRequest(undefined, undefined, ITEM_URL), {
				slug: PUBLIC_SLUG,
				token: 'bad-token',
				itemId: ITEM_ID,
			}) as never,
		);

		expect(response.status).toBe(404);
		expect(mockGetObject).not.toHaveBeenCalled();
		expect(mockRetrieve).not.toHaveBeenCalled();
	});

	it('returns 400 for an invalid itemId before validating gallery token', async () => {
		const response = await getGalleryItem(
			createApiContext(createMockRequest(undefined, undefined, ITEM_URL), {
				slug: PUBLIC_SLUG,
				token: TOKEN,
				itemId: 'invalid-id',
			}) as never,
		);

		expect(response.status).toBe(400);
		expect(mockSharedSpace).not.toHaveBeenCalled();
	});

	it('streams the original media inline when gallery token is valid', async () => {
		const upstream = new Response('binary', { status: 200 });
		mockRetrieve.mockResolvedValue(upstream);

		const response = await getGalleryItem(
			createApiContext(createMockRequest(undefined, undefined, ITEM_URL), {
				slug: PUBLIC_SLUG,
				token: TOKEN,
				itemId: ITEM_ID,
			}) as never,
		);

		expect(response).toBe(upstream);
		expect(mockRateLimit).toHaveBeenCalledWith(expect.anything(), 'gallery');
		expect(mockSharedSpace).toHaveBeenCalledWith(PUBLIC_SLUG, TOKEN);
		expect(mockGetObject).toHaveBeenCalledWith(SPACE, ITEM_ID, undefined, {
			variant: 'original',
			excludeHidden: true,
		});
		expect(mockRetrieve).toHaveBeenCalledWith({
			...MEDIA_OBJECT,
			mode: 'inline',
			range: null,
		});
	});

	it('caches thumbnails and supports attachment download mode', async () => {
		mockRetrieve.mockResolvedValue(new Response('thumb-bytes', { status: 200 }));

		const response = await getGalleryItem(
			createApiContext(
				createMockRequest(undefined, undefined, `${ITEM_URL}?variant=thumb&download=1`),
				{
					slug: PUBLIC_SLUG,
					token: TOKEN,
					itemId: ITEM_ID,
				},
			) as never,
		);

		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe('private, max-age=86400');
		expect(mockGetObject).toHaveBeenCalledWith(SPACE, ITEM_ID, undefined, {
			variant: 'thumb',
			excludeHidden: true,
		});
		expect(mockRetrieve).toHaveBeenCalledWith({
			...MEDIA_OBJECT,
			mode: 'attachment',
			range: null,
		});
	});

	it('returns empty 404 when worker retrieval fails', async () => {
		mockRetrieve.mockResolvedValue(new Response(null, { status: 404 }));

		const response = await getGalleryItem(
			createApiContext(createMockRequest(undefined, undefined, ITEM_URL), {
				slug: PUBLIC_SLUG,
				token: TOKEN,
				itemId: ITEM_ID,
			}) as never,
		);

		expect(response.status).toBe(404);
	});
});

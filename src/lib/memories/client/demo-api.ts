/**
 * The guest API of a demo album: the same shape as the real one, held in memory.
 * No request leaves the page and a reload forgets everything.
 */

import {
	MemoriesRequestError,
	type MemoriesGuestApi,
	type MemoriesReservation,
} from '@/lib/memories/client/api';
import type { MemoriesPutTransport } from '@/lib/memories/client/upload-pipeline';
import type {
	MemoriesGuestProfile,
	MemoriesGuestQuota,
	MemoriesMediaPublicItem,
} from '@/lib/memories/contract/catalog';
import {
	MEMORIES_DEFAULT_LIMIT_PROFILE,
	MEMORIES_LIMIT_PROFILES,
	MEMORIES_SESSION_MAX_IN_FLIGHT,
} from '@/lib/memories/contract/limits';
import {
	isMemoriesVideoMime,
	type MemoriesAllowedMimeType,
} from '@/lib/memories/contract/media-policy';

const UPLOAD_SCHEME = 'demo:';
const SESSION_MS = 60 * 60 * 1000;

export function createMemoriesDemoClient(): {
	api: MemoriesGuestApi;
	putFile: MemoriesPutTransport;
} {
	const limits = MEMORIES_LIMIT_PROFILES[MEMORIES_DEFAULT_LIMIT_PROFILE];
	const items = new Map<string, MemoriesMediaPublicItem>();
	/** Object URLs of the picked files, so the guest sees their own photos. */
	const urls = new Map<string, string>();
	let profile: MemoriesGuestProfile | null = null;
	let lastId = 0;

	const find = (itemId: string): MemoriesMediaPublicItem => {
		const item = items.get(itemId);
		if (!item) throw new MemoriesRequestError(404);
		return item;
	};
	const save = (item: MemoriesMediaPublicItem) => {
		items.set(item.id, { ...item, updatedAt: new Date().toISOString() });
		return { item: find(item.id) };
	};
	const forget = (itemId: string) => {
		const url = urls.get(itemId);
		if (url) URL.revokeObjectURL(url);
		urls.delete(itemId);
		items.delete(itemId);
	};
	const counter = (used: number, limit: number) => ({
		used,
		limit,
		remaining: Math.max(0, limit - used),
	});
	const quota = (): MemoriesGuestQuota => {
		const all = [...items.values()];
		return {
			files: counter(all.length, limits.maxSessionFiles),
			videos: counter(
				all.filter((item) => isMemoriesVideoMime(item.mimeType)).length,
				limits.maxSessionVideos,
			),
			bytes: counter(
				all.reduce((total, item) => total + item.sizeBytes, 0),
				limits.maxSessionBytes,
			),
			inFlight: counter(0, MEMORIES_SESSION_MAX_IN_FLIGHT),
		};
	};
	const startSession = (displayName: string): MemoriesGuestProfile => {
		profile = {
			displayName: displayName.trim(),
			expiresAt: new Date(Date.now() + SESSION_MS).toISOString(),
		};
		return profile;
	};

	const api: MemoriesGuestApi = {
		itemsUrl: '',
		itemMediaUrl: (itemId) => urls.get(itemId) ?? '',
		itemThumbnailUrl: (itemId) => urls.get(itemId) ?? '',
		getSession: async () => profile,
		createSession: async (displayName) => ({
			profile: startSession(displayName),
			recoveryCode: null,
		}),
		recoverSession: async () => {
			throw new MemoriesRequestError(404);
		},
		endSession: async () => {
			[...items.keys()].forEach(forget);
			profile = null;
		},
		rotateRecoveryCode: async () => {
			throw new MemoriesRequestError(404);
		},
		updateProfile: async (displayName) => startSession(displayName),
		listItems: async () => ({ items: [...items.values()].reverse(), quota: quota() }),
		reserve: async (input): Promise<MemoriesReservation> => {
			const { files, videos, bytes } = quota();
			const video = isMemoriesVideoMime(input.mimeType);
			if (
				!files.remaining ||
				(video && !videos.remaining) ||
				bytes.remaining < input.sizeBytes
			)
				throw new MemoriesRequestError(409, 'limit_reached');
			const now = new Date().toISOString();
			const id = `demo-item-${(lastId += 1)}`;
			const { item } = save({
				id,
				mimeType: input.mimeType as MemoriesAllowedMimeType,
				sizeBytes: input.sizeBytes,
				durationSeconds: input.durationSeconds ?? null,
				caption: '',
				status: 'uploading',
				createdAt: now,
				updatedAt: now,
				acceptedAt: null,
				rejectedAt: null,
				deletedAt: null,
				hasThumbnail: false,
			});
			return {
				item,
				upload: { uploadUrl: `${UPLOAD_SCHEME}${id}`, requiredHeaders: {}, expiresAt: now },
			};
		},
		complete: async (itemId) =>
			save({ ...find(itemId), status: 'accepted', acceptedAt: new Date().toISOString() }),
		updateCaption: async (itemId, caption) => save({ ...find(itemId), caption }),
		deleteItem: async (itemId) => {
			forget(itemId);
			return { success: true };
		},
		// The original already is on the phone: no preview to make.
		reserveThumbnail: async () => ({ upload: null }),
		confirmThumbnail: async () => ({ hasThumbnail: false }),
	};

	const putFile: MemoriesPutTransport = async (upload, file, onProgress) => {
		urls.set(upload.uploadUrl.slice(UPLOAD_SCHEME.length), URL.createObjectURL(file));
		onProgress(1);
		return 200;
	};

	return { api, putFile };
}

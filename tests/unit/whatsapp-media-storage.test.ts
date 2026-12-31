jest.mock('@/lib/whatsapp/inbox.repository', () => ({
	attachWhatsAppMediaReference: jest.fn(),
	findWhatsAppMessageAttachment: jest.fn(),
}));
jest.mock('@/lib/server/env', () => ({ getEnv: jest.fn(() => '') }));

import {
	attachWhatsAppMediaReference,
	findWhatsAppMessageAttachment,
} from '@/lib/whatsapp/inbox.repository';
import {
	buildWhatsAppMediaObjectKey,
	computeWhatsAppMediaExpiresAt,
	deleteWhatsAppMediaForConversation,
	getWhatsAppMediaBucket,
	installWhatsAppMediaBinding,
	isWhatsAppMediaObjectKey,
	purgeExpiredWhatsAppMedia,
	putPrivateWhatsAppMedia,
	readPrivateWhatsAppMedia,
	resetWhatsAppMediaBindingForTests,
	WHATSAPP_MEDIA_CACHE_CONTROL,
	type WhatsAppMediaBucket,
} from '@/lib/whatsapp/media-storage';
import { archiveReceivedWhatsAppMedia, archiveWhatsAppMedia } from '@/lib/whatsapp/media.service';
import { readWhatsAppMessageMedia } from '@/lib/whatsapp/message-media';

const attachMediaRef = attachWhatsAppMediaReference as jest.MockedFunction<
	typeof attachWhatsAppMediaReference
>;

const findAttachment = findWhatsAppMessageAttachment as jest.MockedFunction<
	typeof findWhatsAppMessageAttachment
>;

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const DIGEST_A = 'a'.repeat(64);
const DIGEST_B = 'b'.repeat(64);

function createMemoryBucket(): WhatsAppMediaBucket & {
	store: Map<
		string,
		{
			bytes: Uint8Array;
			httpMetadata: { contentType: string; cacheControl: string };
			customMetadata: Record<string, string>;
			uploaded: Date;
		}
	>;
} {
	const store = new Map<
		string,
		{
			bytes: Uint8Array;
			httpMetadata: { contentType: string; cacheControl: string };
			customMetadata: Record<string, string>;
			uploaded: Date;
		}
	>();

	return {
		store,
		async head(key) {
			const entry = store.get(key);
			return entry
				? { size: entry.bytes.byteLength, customMetadata: entry.customMetadata }
				: null;
		},
		async get(key) {
			const entry = store.get(key);
			if (!entry) return null;
			return {
				body: null,
				async arrayBuffer() {
					return entry.bytes.slice().buffer;
				},
				size: entry.bytes.byteLength,
				httpMetadata: entry.httpMetadata,
				customMetadata: entry.customMetadata,
			};
		},
		async put(key, value, options) {
			store.set(key, {
				bytes: new Uint8Array(value),
				httpMetadata: options.httpMetadata,
				customMetadata: options.customMetadata,
				uploaded: new Date(),
			});
		},
		async delete(keys) {
			for (const key of Array.isArray(keys) ? keys : [keys]) store.delete(key);
		},
		async list(options = {}) {
			const prefix = options.prefix ?? '';
			const limit = options.limit ?? 200;
			const start = options.cursor ? Number(options.cursor) : 0;
			const matching = [...store.entries()]
				.filter(([key]) => key.startsWith(prefix))
				.sort(([a], [b]) => a.localeCompare(b));
			const slice = matching.slice(start, start + limit);
			const nextStart = start + slice.length;
			const truncated = nextStart < matching.length;
			return {
				objects: slice.map(([key, entry]) => ({
					key,
					size: entry.bytes.byteLength,
					uploaded: entry.uploaded,
					customMetadata: options.include?.includes('customMetadata')
						? entry.customMetadata
						: undefined,
				})),
				truncated,
				cursor: truncated ? String(nextStart) : undefined,
			};
		},
	};
}

describe('WhatsApp private media storage', () => {
	afterEach(() => {
		resetWhatsAppMediaBindingForTests();
		jest.clearAllMocks();
	});

	it('builds and validates private keys for photos and audios', () => {
		const imageKey = buildWhatsAppMediaObjectKey({
			conversationId: CONVERSATION_ID,
			mediaId: 'media_123',
			sha256: DIGEST_A,
			mimeType: 'image/jpeg',
		});
		const audioKey = buildWhatsAppMediaObjectKey({
			conversationId: CONVERSATION_ID,
			mediaId: 'voice_456',
			sha256: DIGEST_B,
			mimeType: 'audio/ogg; codecs=opus',
		});

		expect(imageKey).toBe(`whatsapp-media/${CONVERSATION_ID}/media_123-${DIGEST_A}.jpg`);
		expect(audioKey).toBe(`whatsapp-media/${CONVERSATION_ID}/voice_456-${DIGEST_B}.ogg`);
		expect(isWhatsAppMediaObjectKey(imageKey)).toBe(true);
		expect(isWhatsAppMediaObjectKey(audioKey)).toBe(true);
		expect(isWhatsAppMediaObjectKey('invitations/boda/test.jpg')).toBe(false);
		expect(isWhatsAppMediaObjectKey(`whatsapp-media/${CONVERSATION_ID}/../secret.jpg`)).toBe(
			false,
		);
	});

	it('stores attachments privately with 12-month expiry, reuses identical bytes and refuses collisions', async () => {
		const bucket = createMemoryBucket();
		const storedAt = new Date('2026-12-29T10:00:00.000Z');
		const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

		const first = await putPrivateWhatsAppMedia(bucket, {
			conversationId: CONVERSATION_ID,
			mediaId: 'img-1',
			wamid: 'wamid.in.1',
			bytes,
			mimeType: 'image/jpeg',
			sha256: DIGEST_A,
			storedAt,
		});
		expect(first).toEqual({
			objectKey: `whatsapp-media/${CONVERSATION_ID}/img-1-${DIGEST_A}.jpg`,
			mimeType: 'image/jpeg',
			size: 4,
			sha256: DIGEST_A,
			storedAt: '2026-12-29T10:00:00.000Z',
			expiresAt: computeWhatsAppMediaExpiresAt(storedAt),
			reused: false,
		});
		expect(bucket.store.get(first.objectKey)?.httpMetadata).toEqual({
			contentType: 'image/jpeg',
			cacheControl: WHATSAPP_MEDIA_CACHE_CONTROL,
		});

		// Same digest is reused
		const second = await putPrivateWhatsAppMedia(bucket, {
			conversationId: CONVERSATION_ID,
			mediaId: 'img-1',
			wamid: 'wamid.in.1',
			bytes,
			mimeType: 'image/jpeg',
			sha256: DIGEST_A,
			storedAt,
		});
		expect(second.reused).toBe(true);

		// Reading back returns the private bytes; traversal keys are rejected.
		const loaded = await readPrivateWhatsAppMedia(bucket, first.objectKey);
		expect(loaded?.contentType).toBe('image/jpeg');
		expect(new Uint8Array(await loaded!.arrayBuffer())).toEqual(bytes);
		await expect(readPrivateWhatsAppMedia(bucket, '../etc/passwd')).rejects.toThrow('Invalid');
	});

	it('purges only attachments older than 12 months and deletes a full conversation on erasure', async () => {
		const bucket = createMemoryBucket();
		const oldKey = (
			await putPrivateWhatsAppMedia(bucket, {
				conversationId: CONVERSATION_ID,
				mediaId: 'old-photo',
				wamid: 'wamid.old',
				bytes: new Uint8Array([1, 2]),
				mimeType: 'image/png',
				sha256: DIGEST_A,
				storedAt: new Date('2025-11-01T00:00:00.000Z'),
			})
		).objectKey;
		const freshKey = (
			await putPrivateWhatsAppMedia(bucket, {
				conversationId: CONVERSATION_ID,
				mediaId: 'fresh-audio',
				wamid: 'wamid.fresh',
				bytes: new Uint8Array([3, 4]),
				mimeType: 'audio/ogg',
				sha256: DIGEST_B,
				storedAt: new Date('2026-06-01T00:00:00.000Z'),
			})
		).objectKey;

		const purge = await purgeExpiredWhatsAppMedia(bucket, {
			now: new Date('2026-12-29T00:00:00.000Z'),
		});
		expect(purge).toEqual({ deleted: 1, scanned: 2, batches: 1, complete: true });
		expect(bucket.store.has(oldKey)).toBe(false);
		expect(bucket.store.has(freshKey)).toBe(true);

		await expect(deleteWhatsAppMediaForConversation(bucket, CONVERSATION_ID)).resolves.toBe(1);
		expect(bucket.store.size).toBe(0);
	});

	it('installs the Worker WHATSAPP_MEDIA binding and archives inbound media from Meta', async () => {
		const bucket = createMemoryBucket();
		expect(installWhatsAppMediaBinding({})).toBe(false);
		expect(getWhatsAppMediaBucket()).toBeUndefined();
		expect(installWhatsAppMediaBinding({ WHATSAPP_MEDIA: bucket })).toBe(true);
		expect(getWhatsAppMediaBucket()).toBe(bucket);

		const downloadMedia = jest.fn(async () => ({
			bytes: new Uint8Array([9, 8, 7]),
			mimeType: 'audio/ogg',
			size: 3,
			sha256: DIGEST_B,
		}));
		attachMediaRef.mockResolvedValue(true);

		const stored = await archiveWhatsAppMedia({
			conversationId: CONVERSATION_ID,
			wamid: 'wamid.voice.1',
			mediaId: 'voice-99',
			client: { downloadMedia },
			now: () => new Date('2026-12-29T12:00:00.000Z'),
		});

		expect(downloadMedia).toHaveBeenCalledWith('voice-99');
		expect(stored).toMatchObject({
			objectKey: `whatsapp-media/${CONVERSATION_ID}/voice-99-${DIGEST_B}.ogg`,
			mimeType: 'audio/ogg',
			size: 3,
			sha256: DIGEST_B,
			expiresAt: '2027-12-29T12:00:00.000Z',
			reused: false,
		});
		expect(attachMediaRef).toHaveBeenCalledWith('wamid.voice.1', {
			mediaId: 'voice-99',
			objectKey: stored!.objectKey,
			mimeType: 'audio/ogg',
			size: 3,
			sha256: DIGEST_B,
			storedAt: '2026-12-29T12:00:00.000Z',
			expiresAt: '2027-12-29T12:00:00.000Z',
		});
	});

	it('keeps no file when its message was deleted during the download', async () => {
		const bucket = createMemoryBucket();
		attachMediaRef.mockResolvedValue(false);
		await expect(
			archiveWhatsAppMedia({
				conversationId: CONVERSATION_ID,
				wamid: 'wamid.gone',
				mediaId: 'photo-1',
				bucket,
				client: {
					downloadMedia: async () => ({
						bytes: new Uint8Array([1]),
						mimeType: 'image/jpeg',
						size: 1,
						sha256: DIGEST_A,
					}),
				},
			}),
		).resolves.toBeNull();
		expect(bucket.store.size).toBe(0);
	});
});

describe('photo, audio or video of a message', () => {
	it.each([
		['image', { image: { id: 'm1' } }, { kind: 'photo', mediaId: 'm1', objectKey: null }],
		['sticker', { sticker: { id: 'm2' } }, { kind: 'photo', mediaId: 'm2', objectKey: null }],
		[
			'audio',
			{ audio: { id: 'm3' }, stored_media: { object_key: 'key' } },
			{ kind: 'audio', mediaId: 'm3', objectKey: 'key' },
		],
		['video', { video: { id: 'm4' } }, { kind: 'video', mediaId: 'm4', objectKey: null }],
		['document', { document: { id: 'm5' } }, null],
		['image', { image: {} }, null],
		['text', undefined, null],
	])('reads %s %j', (type, content, expected) => {
		expect(readWhatsAppMessageMedia(type, content)).toEqual(expected);
	});
});

describe('archiving the files of a webhook', () => {
	const attachment = (objectKey: string | null) => ({
		conversationId: CONVERSATION_ID,
		wamid: 'wamid.secret',
		media: { kind: 'photo' as const, mediaId: 'photo-1', objectKey },
	});
	let logs: jest.SpyInstance[];

	beforeEach(() => {
		findAttachment.mockReset();
		logs = (['warn', 'error'] as const).map((level) =>
			jest.spyOn(console, level).mockImplementation(() => undefined),
		);
	});
	afterEach(() => {
		expect(JSON.stringify(logs.flatMap((spy) => spy.mock.calls))).not.toContain('wamid');
		for (const spy of logs) spy.mockRestore();
		resetWhatsAppMediaBindingForTests();
	});

	it('does nothing without files, and only warns without a bucket', async () => {
		await archiveReceivedWhatsAppMedia([]);
		expect(logs[0]).not.toHaveBeenCalled();
		await archiveReceivedWhatsAppMedia(['wamid.secret']);
		expect(logs[0]).toHaveBeenCalledTimes(1);
		expect(findAttachment).not.toHaveBeenCalled();
	});

	it('skips what is archived or gone, and goes on after a failure', async () => {
		installWhatsAppMediaBinding({ WHATSAPP_MEDIA: createMemoryBucket() });
		findAttachment
			.mockResolvedValueOnce(attachment('already-there'))
			.mockResolvedValueOnce(null)
			// The access token is missing in this environment.
			.mockResolvedValueOnce(attachment(null))
			.mockRejectedValueOnce(new Error('row of wamid.secret'));
		await expect(
			archiveReceivedWhatsAppMedia(['wamid.1', 'wamid.2', 'wamid.3', 'wamid.4']),
		).resolves.toBeUndefined();
		expect(findAttachment).toHaveBeenCalledTimes(4);
		expect(logs[1]!.mock.calls).toEqual([
			['[whatsapp-media] A received file was not archived (configuration).'],
			['[whatsapp-media] A received file was not archived (storage).'],
		]);
	});
});

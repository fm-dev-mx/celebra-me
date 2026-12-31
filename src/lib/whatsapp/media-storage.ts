/**
 * Private Cloudflare R2 storage for inbound WhatsApp photos and audios.
 *
 * Meta deletes inbound media after 7 days; Celebra-me archives them under `whatsapp-media/`
 * in a private bucket (`WHATSAPP_MEDIA` binding, never public) and purges them after the
 * same 12-month retention window as the chats.
 */
import {
	normalizeWhatsAppMediaMimeType,
	WHATSAPP_ALLOWED_MEDIA_MIMES,
} from '@/lib/whatsapp/cloud-client';

const WHATSAPP_MEDIA_PREFIX = 'whatsapp-media/';
export const WHATSAPP_MEDIA_CACHE_CONTROL = 'private, no-store';
const WHATSAPP_MEDIA_RETENTION_MONTHS = 12;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEDIA_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SHA256_RE = /^[a-f0-9]{64}$/;
const OBJECT_KEY_RE =
	/^whatsapp-media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-zA-Z0-9_-]{1,128}-[a-f0-9]{64}\.(?:jpg|png|webp|ogg|mp3|m4a|aac|amr|opus|mp4|3gp)$/;

interface WhatsAppMediaObject {
	body: ReadableStream<Uint8Array> | null;
	arrayBuffer(): Promise<ArrayBuffer>;
	size: number;
	httpMetadata?: { contentType?: string };
	customMetadata?: Record<string, string>;
}

interface WhatsAppMediaListEntry {
	key: string;
	size: number;
	uploaded?: Date;
	customMetadata?: Record<string, string>;
}

interface WhatsAppMediaListResult {
	objects: readonly WhatsAppMediaListEntry[];
	truncated: boolean;
	cursor?: string;
}

/** Minimal shape of the private R2 bucket binding (no workers-types globals). */
export interface WhatsAppMediaBucket {
	head(key: string): Promise<{ size: number; customMetadata?: Record<string, string> } | null>;
	get(key: string): Promise<WhatsAppMediaObject | null>;
	put(
		key: string,
		value: Uint8Array,
		options: {
			httpMetadata: { contentType: string; cacheControl: string };
			customMetadata: Record<string, string>;
		},
	): Promise<unknown>;
	delete(keys: string | string[]): Promise<void>;
	list(options?: {
		prefix?: string;
		limit?: number;
		cursor?: string;
		include?: ('httpMetadata' | 'customMetadata')[];
	}): Promise<WhatsAppMediaListResult>;
}

let installedBucket: WhatsAppMediaBucket | undefined;

function isWhatsAppMediaBucket(value: unknown): value is WhatsAppMediaBucket {
	if (typeof value !== 'object' || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.head === 'function' &&
		typeof candidate.get === 'function' &&
		typeof candidate.put === 'function' &&
		typeof candidate.delete === 'function' &&
		typeof candidate.list === 'function'
	);
}

/** Adopts `env.WHATSAPP_MEDIA` from a Worker invocation; a missing binding changes nothing. */
export function installWhatsAppMediaBinding(env: Record<string, unknown> | undefined): boolean {
	const candidate = env?.WHATSAPP_MEDIA;
	if (!isWhatsAppMediaBucket(candidate)) return false;
	installedBucket = candidate;
	return true;
}

export function getWhatsAppMediaBucket(): WhatsAppMediaBucket | undefined {
	return installedBucket;
}

/** Forgets the installed binding (tests). */
export function resetWhatsAppMediaBindingForTests(): void {
	installedBucket = undefined;
}

/** Adds 12 UTC months to match `interval '12 months'` in `public.purge_whatsapp_chats`. */
export function computeWhatsAppMediaExpiresAt(storedAt: Date): string {
	const expires = new Date(storedAt.getTime());
	expires.setUTCMonth(expires.getUTCMonth() + WHATSAPP_MEDIA_RETENTION_MONTHS);
	return expires.toISOString();
}

export function buildWhatsAppMediaObjectKey(input: {
	conversationId: string;
	mediaId: string;
	sha256: string;
	mimeType: string;
}): string {
	const mime = normalizeWhatsAppMediaMimeType(input.mimeType);
	const extension = mime ? WHATSAPP_ALLOWED_MEDIA_MIMES[mime] : undefined;
	if (!extension) throw new Error(`Unsupported WhatsApp media type "${input.mimeType}".`);
	if (!UUID_RE.test(input.conversationId)) {
		throw new Error('WhatsApp media requires a conversation UUID.');
	}
	if (!MEDIA_ID_RE.test(input.mediaId)) {
		throw new Error('WhatsApp media requires a valid media id.');
	}
	if (!SHA256_RE.test(input.sha256)) {
		throw new Error('WhatsApp media requires a lowercase sha256 digest.');
	}
	return `${WHATSAPP_MEDIA_PREFIX}${input.conversationId.toLowerCase()}/${input.mediaId}-${input.sha256}.${extension}`;
}

export function isWhatsAppMediaObjectKey(key: string): boolean {
	return OBJECT_KEY_RE.test(key);
}

export interface PutPrivateWhatsAppMediaInput {
	conversationId: string;
	mediaId: string;
	wamid: string;
	bytes: Uint8Array;
	mimeType: string;
	sha256: string;
	storedAt?: Date;
}

export interface StoredPrivateWhatsAppMedia {
	objectKey: string;
	mimeType: string;
	size: number;
	sha256: string;
	storedAt: string;
	expiresAt: string;
	reused: boolean;
}

/**
 * Stores one attachment privately under a content-addressed key. An existing object with the
 * same digest is reused; a collision with different bytes is refused.
 */
export async function putPrivateWhatsAppMedia(
	bucket: WhatsAppMediaBucket,
	input: PutPrivateWhatsAppMediaInput,
): Promise<StoredPrivateWhatsAppMedia> {
	const mimeType = normalizeWhatsAppMediaMimeType(input.mimeType);
	if (!mimeType || !(mimeType in WHATSAPP_ALLOWED_MEDIA_MIMES)) {
		throw new Error(`Unsupported WhatsApp media type "${input.mimeType}".`);
	}
	const storedAtDate = input.storedAt ?? new Date();
	const storedAt = storedAtDate.toISOString();
	const expiresAt = computeWhatsAppMediaExpiresAt(storedAtDate);
	const objectKey = buildWhatsAppMediaObjectKey({
		conversationId: input.conversationId,
		mediaId: input.mediaId,
		sha256: input.sha256,
		mimeType,
	});

	const existing = await bucket.head(objectKey);
	if (existing) {
		const storedDigest = existing.customMetadata?.sha256;
		if (storedDigest !== undefined && storedDigest !== input.sha256) {
			throw new Error(`Private WhatsApp media object ${objectKey} holds different bytes.`);
		}
		return {
			objectKey,
			mimeType,
			size: existing.size,
			sha256: input.sha256,
			storedAt: existing.customMetadata?.stored_at ?? storedAt,
			expiresAt: existing.customMetadata?.expires_at ?? expiresAt,
			reused: true,
		};
	}

	await bucket.put(objectKey, input.bytes, {
		httpMetadata: {
			contentType: mimeType,
			cacheControl: WHATSAPP_MEDIA_CACHE_CONTROL,
		},
		customMetadata: {
			sha256: input.sha256,
			media_id: input.mediaId,
			conversation_id: input.conversationId.toLowerCase(),
			wamid: input.wamid,
			stored_at: storedAt,
			expires_at: expiresAt,
		},
	});

	return {
		objectKey,
		mimeType,
		size: input.bytes.byteLength,
		sha256: input.sha256,
		storedAt,
		expiresAt,
		reused: false,
	};
}

/** Reads a private WhatsApp attachment by its validated object key. Never exposes a public URL. */
export async function readPrivateWhatsAppMedia(
	bucket: WhatsAppMediaBucket,
	objectKey: string,
): Promise<{
	body: ReadableStream<Uint8Array> | null;
	arrayBuffer: () => Promise<ArrayBuffer>;
	contentType: string;
	size: number;
	sha256: string | null;
} | null> {
	if (!isWhatsAppMediaObjectKey(objectKey)) {
		throw new Error('Invalid private WhatsApp media object key.');
	}
	const object = await bucket.get(objectKey);
	if (!object) return null;
	return {
		body: object.body,
		arrayBuffer: () => object.arrayBuffer(),
		contentType: object.httpMetadata?.contentType ?? 'application/octet-stream',
		size: object.size,
		sha256: object.customMetadata?.sha256 ?? null,
	};
}

/** Deletes every private attachment belonging to one conversation (for ARCO / erasure). */
export async function deleteWhatsAppMediaForConversation(
	bucket: WhatsAppMediaBucket,
	conversationId: string,
): Promise<number> {
	if (!UUID_RE.test(conversationId)) {
		throw new Error('WhatsApp media deletion requires a conversation UUID.');
	}
	const prefix = `${WHATSAPP_MEDIA_PREFIX}${conversationId.toLowerCase()}/`;
	let cursor: string | undefined;
	let deleted = 0;
	for (;;) {
		const page = await bucket.list({ prefix, limit: 200, cursor });
		const keys = page.objects.map((entry) => entry.key);
		if (keys.length > 0) {
			await bucket.delete(keys);
			deleted += keys.length;
		}
		if (!page.truncated || !page.cursor) break;
		cursor = page.cursor;
	}
	return deleted;
}

export interface WhatsAppMediaPurgeResult {
	deleted: number;
	scanned: number;
	batches: number;
	complete: boolean;
}

function isMediaEntryExpired(
	entry: WhatsAppMediaListEntry,
	nowMs: number,
	cutoffMs: number,
): boolean {
	const rawExpires = entry.customMetadata?.expires_at;
	if (rawExpires) {
		const expiresMs = Date.parse(rawExpires);
		if (Number.isFinite(expiresMs)) return expiresMs <= nowMs;
	}
	if (entry.uploaded instanceof Date && Number.isFinite(entry.uploaded.getTime())) {
		return entry.uploaded.getTime() < cutoffMs;
	}
	return false;
}

/**
 * Purges private WhatsApp attachments whose 12-month retention window has elapsed.
 * Bounded per invocation so a cron run stays within Workers limits.
 */
export async function purgeExpiredWhatsAppMedia(
	bucket: WhatsAppMediaBucket,
	options: { now?: Date; batchSize?: number; maxBatches?: number } = {},
): Promise<WhatsAppMediaPurgeResult> {
	const now = options.now ?? new Date();
	const batchSize = options.batchSize ?? 200;
	const maxBatches = options.maxBatches ?? 20;
	const cutoff = new Date(now.getTime());
	cutoff.setUTCMonth(cutoff.getUTCMonth() - WHATSAPP_MEDIA_RETENTION_MONTHS);

	let cursor: string | undefined;
	let deleted = 0;
	let scanned = 0;
	let batches = 0;
	let complete = false;

	while (batches < maxBatches) {
		const page = await bucket.list({
			prefix: WHATSAPP_MEDIA_PREFIX,
			limit: batchSize,
			cursor,
			include: ['customMetadata'],
		});
		batches += 1;
		scanned += page.objects.length;

		const expiredKeys = page.objects
			.filter((entry) => isMediaEntryExpired(entry, now.getTime(), cutoff.getTime()))
			.map((entry) => entry.key);
		if (expiredKeys.length > 0) {
			await bucket.delete(expiredKeys);
			deleted += expiredKeys.length;
		}

		if (!page.truncated || !page.cursor) {
			complete = true;
			break;
		}
		cursor = page.cursor;
	}

	return { deleted, scanned, batches, complete };
}

/** Server-only WhatsApp Cloud API transport. Never import from a client island. */
import { META_GRAPH_API_VERSION } from '@/lib/meta/graph-client';
import { getEnv } from '@/lib/server/env';
import { isRecord } from '@/lib/shared/data-utils';

export const WHATSAPP_GRAPH_API_VERSION = META_GRAPH_API_VERSION;
export const WHATSAPP_MAX_TEXT_LENGTH = 4096;
/** WhatsApp Cloud allows up to 5 MB for images and 16 MB for audio. */
const WHATSAPP_MAX_MEDIA_BYTES = 16 * 1024 * 1024;

export const WHATSAPP_ALLOWED_MEDIA_MIMES: Readonly<Record<string, string>> = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'audio/ogg': 'ogg',
	'audio/mpeg': 'mp3',
	'audio/mp4': 'm4a',
	'audio/aac': 'aac',
	'audio/amr': 'amr',
	'audio/opus': 'opus',
	'video/mp4': 'mp4',
	'video/3gpp': '3gp',
};

const GRAPH_ORIGIN = 'https://graph.facebook.com';
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613, 130429, 131048, 131056]);
const PHONE_NUMBER_ID_RE = /^\d+$/;
const MEDIA_ID_RE = /^[a-zA-Z0-9_-]{1,256}$/;
const PHONE_RE = /^\d{7,15}$/;
/** Business-scoped user id (US.1349…, US.ENT.1181…): people with a username may show no phone. */
const USER_ID_RE = /^[A-Z]{2}\.(?:ENT\.)?[a-zA-Z0-9]{1,128}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/;

/** Explicit runtime lookup only: no file loading or requests at import time. */
export function readWhatsAppCloudConfig() {
	return {
		accessToken: getEnv('WHATSAPP_ACCESS_TOKEN').trim(),
		phoneNumberId: getEnv('WHATSAPP_PHONE_NUMBER_ID').trim(),
	};
}

export function normalizeWhatsAppMediaMimeType(raw: string | null | undefined): string | undefined {
	if (!raw) return undefined;
	const base = raw.split(';', 1)[0]?.trim().toLowerCase();
	return base || undefined;
}

export type WhatsAppCloudFailureKind =
	| 'configuration'
	| 'request'
	| 'timeout'
	| 'network'
	| 'response'
	| 'rate_limit'
	| 'media_too_large'
	| 'unsupported_media';

/** Deliberately excludes tokens, URLs, headers, raw bodies and error causes. */
export class WhatsAppCloudError extends Error {
	constructor(
		readonly kind: WhatsAppCloudFailureKind,
		readonly status?: number,
		readonly code?: number,
		readonly subcode?: number,
		readonly errorTitle?: string,
		readonly retryAfterMs?: number,
	) {
		super(`WhatsApp Cloud request failed: ${kind}`);
		this.name = 'WhatsAppCloudError';
	}
}

export interface WhatsAppCloudClientOptions {
	accessToken: string;
	phoneNumberId: string;
	fetchImpl?: typeof fetch;
	timeoutMs?: number;
	mediaTimeoutMs?: number;
	maxMediaBytes?: number;
}

export interface SendWhatsAppTextInput {
	/** Phone in E.164 or digits, or the Meta business-scoped user id. */
	to: string;
	body: string;
	previewUrl?: boolean;
}

export interface WhatsAppMediaMetadata {
	url: string;
	mimeType: string;
	sha256?: string;
	fileSize?: number;
}

export interface DownloadedWhatsAppMedia {
	bytes: Uint8Array;
	mimeType: string;
	size: number;
	sha256: string;
}

function positiveInt(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function retryAfterDelay(headers: Headers): number | undefined {
	const retry = headers.get('retry-after');
	if (!retry) return undefined;
	const seconds = Number(retry);
	const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retry) - Date.now();
	return Number.isFinite(ms) && ms > 0 ? Math.ceil(ms) : undefined;
}

function sanitizeErrorTitle(raw: unknown, secret: string): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const collapsed = raw.replace(/\s+/g, ' ').trim();
	if (!collapsed) return undefined;
	if (secret && collapsed.includes(secret)) return undefined;
	if (/https?:\/\/|bearer\s+/i.test(collapsed)) return undefined;
	return collapsed.slice(0, 160);
}

function isTrustedMediaUrl(raw: string, secret: string): boolean {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return false;
	}
	if (url.protocol !== 'https:' || url.username || url.password || url.hash) return false;
	const host = url.hostname.toLowerCase();
	const allowedHost =
		host === 'lookaside.fbsbx.com' ||
		host.endsWith('.fbsbx.com') ||
		host.endsWith('.facebook.com') ||
		host.endsWith('.whatsapp.net');
	if (!allowedHost) return false;
	if (secret && url.href.includes(secret)) return false;
	return true;
}

function bytesToHex(buffer: ArrayBuffer): string {
	return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join(
		'',
	);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
	return bytesToHex(digest);
}

async function readBytesWithLimit(response: Response, maxBytes: number): Promise<Uint8Array> {
	const declared = response.headers.get('content-length');
	if (declared) {
		const size = Number(declared);
		if (Number.isFinite(size) && size > maxBytes) {
			await response.body?.cancel();
			throw new WhatsAppCloudError('media_too_large', response.status);
		}
	}
	if (!response.body) {
		const buf = new Uint8Array(await response.arrayBuffer());
		if (buf.byteLength > maxBytes) {
			throw new WhatsAppCloudError('media_too_large', response.status);
		}
		return buf;
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new WhatsAppCloudError('media_too_large', response.status);
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return merged;
}

/**
 * Server-only client for sending free-form text replies and downloading incoming media
 * through Meta's WhatsApp Cloud API. Never retries POST sends to avoid double delivery.
 */
export class WhatsAppCloudClient {
	#accessToken: string;
	#phoneNumberId: string;
	#fetch: typeof fetch;
	#timeoutMs: number;
	#mediaTimeoutMs: number;
	#maxMediaBytes: number;

	constructor(options: WhatsAppCloudClientOptions) {
		const {
			timeoutMs = 10_000,
			mediaTimeoutMs = 25_000,
			maxMediaBytes = WHATSAPP_MAX_MEDIA_BYTES,
		} = options;
		if (
			!options.accessToken ||
			/\s/.test(options.accessToken) ||
			!PHONE_NUMBER_ID_RE.test(options.phoneNumberId) ||
			!Number.isInteger(timeoutMs) ||
			timeoutMs < 1 ||
			timeoutMs > 30_000 ||
			!Number.isInteger(mediaTimeoutMs) ||
			mediaTimeoutMs < 1 ||
			mediaTimeoutMs > 60_000 ||
			!Number.isInteger(maxMediaBytes) ||
			maxMediaBytes < 1 ||
			maxMediaBytes > WHATSAPP_MAX_MEDIA_BYTES
		) {
			throw new WhatsAppCloudError('configuration');
		}
		this.#accessToken = options.accessToken;
		this.#phoneNumberId = options.phoneNumberId;
		this.#fetch = options.fetchImpl ?? fetch.bind(globalThis);
		this.#timeoutMs = timeoutMs;
		this.#mediaTimeoutMs = mediaTimeoutMs;
		this.#maxMediaBytes = maxMediaBytes;
	}

	async #requestJson(
		url: URL,
		init: { method: 'GET' | 'POST'; body?: Record<string, unknown> },
	): Promise<Record<string, unknown>> {
		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const result = await Promise.race([
				(async () => {
					const headers: Record<string, string> = {
						Authorization: `Bearer ${this.#accessToken}`,
					};
					if (init.body) headers['Content-Type'] = 'application/json';
					const response = await this.#fetch(url.href, {
						method: init.method,
						headers,
						body: init.body ? JSON.stringify(init.body) : undefined,
						redirect: 'manual',
						cache: 'no-store',
						signal: controller.signal,
					});
					if (
						response.type === 'opaqueredirect' ||
						(response.status >= 300 && response.status < 400)
					) {
						await response.body?.cancel();
						throw new WhatsAppCloudError('response', response.status);
					}
					let parsed: unknown;
					try {
						parsed = await response.json();
					} catch {
						if (response.ok) throw new WhatsAppCloudError('response', response.status);
					}
					return {
						body: parsed,
						status: response.status,
						ok: response.ok,
						retryAfterMs: retryAfterDelay(response.headers),
					};
				})(),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => {
						controller.abort();
						reject(new WhatsAppCloudError('timeout'));
					}, this.#timeoutMs);
				}),
			]);

			const body = isRecord(result.body) ? result.body : undefined;
			const error = isRecord(body?.error) ? body.error : undefined;
			if (result.ok && body && !error) return body;

			const code = positiveInt(error?.code);
			const subcode = positiveInt(error?.error_subcode);
			const title =
				sanitizeErrorTitle(error?.error_user_title, this.#accessToken) ??
				sanitizeErrorTitle(error?.message, this.#accessToken) ??
				sanitizeErrorTitle(error?.type, this.#accessToken);
			const limited =
				result.status === 429 || (code !== undefined && RATE_LIMIT_CODES.has(code));
			throw new WhatsAppCloudError(
				limited ? 'rate_limit' : 'response',
				result.status,
				code,
				subcode,
				title,
				result.retryAfterMs,
			);
		} catch (error) {
			if (controller.signal.aborted) throw new WhatsAppCloudError('timeout');
			if (error instanceof WhatsAppCloudError) throw error;
			throw new WhatsAppCloudError('network');
		} finally {
			clearTimeout(timer);
		}
	}

	/** Sends one free-form text message. Callers must verify the 24-hour window first. */
	async sendTextMessage(input: SendWhatsAppTextInput): Promise<{ wamid: string }> {
		const to = input.to.trim().replace(/^\+(?=\d+$)/, '');
		const isPhone = PHONE_RE.test(to);
		const trimmedBody = input.body.trim();
		if (
			(!isPhone && !USER_ID_RE.test(to)) ||
			!trimmedBody ||
			trimmedBody.length > WHATSAPP_MAX_TEXT_LENGTH
		) {
			throw new WhatsAppCloudError('request');
		}

		const url = new URL(
			`/${WHATSAPP_GRAPH_API_VERSION}/${this.#phoneNumberId}/messages`,
			GRAPH_ORIGIN,
		);
		const body = await this.#requestJson(url, {
			method: 'POST',
			body: {
				messaging_product: 'whatsapp',
				recipient_type: 'individual',
				...(isPhone ? { to } : { recipient: to }),
				type: 'text',
				text: {
					preview_url: Boolean(input.previewUrl),
					body: trimmedBody,
				},
			},
		});

		const messages = Array.isArray(body.messages) ? body.messages : undefined;
		const first = messages && isRecord(messages[0]) ? messages[0] : undefined;
		const wamid = typeof first?.id === 'string' ? first.id.trim() : '';
		if (!wamid) throw new WhatsAppCloudError('response');
		return { wamid };
	}

	/** Looks up the short-lived download URL and metadata for an inbound WhatsApp media id. */
	async getMediaMetadata(mediaId: string): Promise<WhatsAppMediaMetadata> {
		const id = mediaId.trim();
		if (!MEDIA_ID_RE.test(id)) throw new WhatsAppCloudError('request');
		const url = new URL(`/${WHATSAPP_GRAPH_API_VERSION}/${id}`, GRAPH_ORIGIN);
		url.searchParams.set('phone_number_id', this.#phoneNumberId);
		const body = await this.#requestJson(url, { method: 'GET' });

		const downloadUrl = typeof body.url === 'string' ? body.url.trim() : '';
		const mimeType = normalizeWhatsAppMediaMimeType(
			typeof body.mime_type === 'string' ? body.mime_type : undefined,
		);
		if (!downloadUrl || !mimeType || !isTrustedMediaUrl(downloadUrl, this.#accessToken)) {
			throw new WhatsAppCloudError('response');
		}

		const sha256Raw =
			typeof body.sha256 === 'string' ? body.sha256.trim().toLowerCase() : undefined;
		const sha256 = sha256Raw && SHA256_HEX_RE.test(sha256Raw) ? sha256Raw : undefined;
		const fileSize = positiveInt(body.file_size);
		return { url: downloadUrl, mimeType, sha256, fileSize };
	}

	/** Downloads an inbound photo, audio or video attachment and verifies its size and SHA-256 digest. */
	async downloadMedia(mediaId: string): Promise<DownloadedWhatsAppMedia> {
		const metadata = await this.getMediaMetadata(mediaId);
		if (!(metadata.mimeType in WHATSAPP_ALLOWED_MEDIA_MIMES)) {
			throw new WhatsAppCloudError('unsupported_media');
		}
		if (metadata.fileSize !== undefined && metadata.fileSize > this.#maxMediaBytes) {
			throw new WhatsAppCloudError('media_too_large');
		}

		const controller = new AbortController();
		let timer: ReturnType<typeof setTimeout> | undefined;
		try {
			const bytes = await Promise.race([
				(async () => {
					const response = await this.#fetch(metadata.url, {
						method: 'GET',
						headers: { Authorization: `Bearer ${this.#accessToken}` },
						redirect: 'manual',
						cache: 'no-store',
						signal: controller.signal,
					});
					if (
						response.type === 'opaqueredirect' ||
						(response.status >= 300 && response.status < 400)
					) {
						await response.body?.cancel();
						throw new WhatsAppCloudError('response', response.status);
					}
					if (!response.ok) {
						await response.body?.cancel();
						throw new WhatsAppCloudError(
							response.status === 429 ? 'rate_limit' : 'response',
							response.status,
							undefined,
							undefined,
							undefined,
							retryAfterDelay(response.headers),
						);
					}
					return await readBytesWithLimit(response, this.#maxMediaBytes);
				})(),
				new Promise<never>((_, reject) => {
					timer = setTimeout(() => {
						controller.abort();
						reject(new WhatsAppCloudError('timeout'));
					}, this.#mediaTimeoutMs);
				}),
			]);

			const digest = await sha256Hex(bytes);
			if (metadata.sha256 && metadata.sha256 !== digest) {
				throw new WhatsAppCloudError('response');
			}
			return {
				bytes,
				mimeType: metadata.mimeType,
				size: bytes.byteLength,
				sha256: digest,
			};
		} catch (error) {
			if (controller.signal.aborted) throw new WhatsAppCloudError('timeout');
			if (error instanceof WhatsAppCloudError) throw error;
			throw new WhatsAppCloudError('network');
		} finally {
			clearTimeout(timer);
		}
	}
}

export function createWhatsAppCloudClientFromEnv(fetchImpl?: typeof fetch): WhatsAppCloudClient {
	const { accessToken, phoneNumberId } = readWhatsAppCloudConfig();
	return new WhatsAppCloudClient({ accessToken, phoneNumberId, fetchImpl });
}

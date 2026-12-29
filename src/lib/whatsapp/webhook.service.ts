import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { getEnv } from '@/lib/server/env';
import { isRecord } from '@/lib/shared/data-utils';
import { storeWhatsAppMessage, storeWhatsAppStatus } from '@/lib/whatsapp/inbox.repository';
import type {
	StoreWhatsAppMessageInput,
	StoreWhatsAppStatusInput,
	WhatsAppDeliveryStatus,
} from '@/lib/whatsapp/inbox.types';

/**
 * Meta Cloud API webhook: authentication, payload reading and storage.
 * Never log a payload, a phone or a wamid (it encodes the phone); counts and `safeErr` are enough.
 */

interface WhatsAppWebhookConfig {
	appSecret: string;
	verifyToken: string;
}

export interface WhatsAppWebhookEvents {
	messages: StoreWhatsAppMessageInput[];
	statuses: StoreWhatsAppStatusInput[];
	/** Messages and known statuses without the fields storage needs. */
	discarded: number;
}

type Json = Record<string, unknown>;

/** Workers allow six open connections per request. */
const STORE_CONCURRENCY = 6;
const MAX_INT32 = 2_147_483_647;
const DELIVERY_STATUSES: ReadonlySet<string> = new Set<WhatsAppDeliveryStatus>([
	'sent',
	'delivered',
	'read',
	'failed',
]);

/** Null unless both secrets exist, so a half-configured environment stays closed. */
export function getWhatsAppWebhookConfig(): WhatsAppWebhookConfig | null {
	const appSecret = getEnv('WHATSAPP_APP_SECRET')?.trim();
	const verifyToken = getEnv('WHATSAPP_VERIFY_TOKEN')?.trim();
	return appSecret && verifyToken ? { appSecret, verifyToken } : null;
}

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Compares digests, so neither the content nor the length of the token leaks by timing. */
export function isWhatsAppVerifyToken(received: string | null, expected: string): boolean {
	return received !== null && timingSafeEqual(sha256(received), sha256(expected));
}

/** The digest of a well-formed `X-Hub-Signature-256` header (`sha256=<64 hex>`), or null. */
export function readWhatsAppSignature(header: string | null): Buffer | null {
	const hex = header?.match(/^sha256=([0-9a-f]{64})$/i)?.[1];
	return hex ? Buffer.from(hex, 'hex') : null;
}

/** Checks the signature over the exact bytes Meta sent; a re-serialized JSON would not match. */
export function isWhatsAppSignatureValid(
	body: Uint8Array,
	signature: Buffer,
	appSecret: string,
): boolean {
	return timingSafeEqual(createHmac('sha256', appSecret).update(body).digest(), signature);
}

/** Postgres rejects NUL and lone surrogates, and one of them would make Meta retry for days. */
const storableText = (_key: string, value: unknown): unknown =>
	typeof value === 'string' ? value.replaceAll('\0', '').toWellFormed() : value;

const records = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

function text(value: unknown, maxLength?: number): string | undefined {
	if (typeof value !== 'string' || !value.trim()) return undefined;
	return maxLength !== undefined && value.length > maxLength ? undefined : value;
}

/** Meta sends Unix seconds as a string. */
function instant(value: unknown): string | undefined {
	const seconds = typeof value === 'string' && /^\d{1,11}$/.test(value) ? Number(value) : value;
	if (typeof seconds !== 'number' || !Number.isInteger(seconds) || seconds <= 0) return undefined;
	const date = new Date(seconds * 1000);
	return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** What the person wrote, or the label of the button they tapped. */
function messageBody(message: Json, type: string): string | undefined {
	const part = message[type];
	if (!isRecord(part)) return undefined;
	if (type === 'interactive') {
		const reply = [part.button_reply, part.list_reply].find(isRecord);
		return text(reply?.title);
	}
	return text(type === 'text' || type === 'system' ? part.body : (part.caption ?? part.text));
}

/** The fields of the message type, plus the quoted message, the ad it came from and any error. */
function messageContent(message: Json, type: string): Json {
	const content: Json = {};
	for (const key of [type, 'context', 'referral', 'errors']) {
		if (message[key] !== undefined && key !== 'text') content[key] = message[key];
	}
	return content;
}

/**
 * The contact of an event. A single contact is always the other person: its ids may be missing, and
 * a Mexican phone can come with the retired «1» on one side only (5215512345678, 525512345678).
 */
function contactOf(contacts: Json[], userId: unknown, phone: unknown): Json | undefined {
	return (
		contacts.find(
			(contact) =>
				(userId !== undefined && contact.user_id === userId) ||
				(phone !== undefined && contact.wa_id === phone),
		) ?? (contacts.length === 1 ? contacts[0] : undefined)
	);
}

/**
 * Meta user_id and phone of the other person. An event without a user_id falls back to the phone:
 * a chat under the phone is better than a lost message.
 */
function personOf(contacts: Json[], userId: unknown, phone: unknown) {
	const contact = contactOf(contacts, userId, phone);
	const knownPhone = text(phone) ?? text(contact?.wa_id);
	return {
		userId: text(userId, 256) ?? text(contact?.user_id, 256) ?? text(knownPhone, 256),
		phone: knownPhone,
		profileName: isRecord(contact?.profile) ? text(contact.profile.name) : undefined,
	};
}

function readMessage(message: Json, contacts: Json[]): StoreWhatsAppMessageInput | null {
	const { userId, phone, profileName } = personOf(contacts, message.from_user_id, message.from);
	const wamid = text(message.id, 512);
	const messageType = text(message.type, 64);
	const sentAt = instant(message.timestamp);
	if (!userId || !wamid || !messageType || !sentAt) return null;
	return {
		userId,
		wamid,
		direction: 'inbound',
		messageType,
		sentAt,
		body: messageBody(message, messageType),
		content: messageContent(message, messageType),
		phone,
		profileName,
	};
}

function readStatus(status: Json, contacts: Json[]): StoreWhatsAppStatusInput | null {
	const { userId } = personOf(contacts, status.recipient_user_id, status.recipient_id);
	const wamid = text(status.id, 512);
	const occurredAt = instant(status.timestamp);
	if (!userId || !wamid || !occurredAt) return null;
	const [error] = records(status.errors);
	const code = error?.code;
	return {
		wamid,
		status: status.status as WhatsAppDeliveryStatus,
		userId,
		occurredAt,
		errorCode:
			typeof code === 'number' && Number.isInteger(code) && Math.abs(code) <= MAX_INT32
				? code
				: undefined,
		errorTitle: text(error?.title),
	};
}

/**
 * Reads the messages and delivery statuses of a signed webhook. Other fields and statuses the
 * inbox does not keep are ignored. Throws a SyntaxError when the body is not JSON.
 */
export function parseWhatsAppWebhook(body: Uint8Array): WhatsAppWebhookEvents {
	const payload: unknown = JSON.parse(new TextDecoder().decode(body), storableText);
	const events: WhatsAppWebhookEvents = { messages: [], statuses: [], discarded: 0 };
	if (!isRecord(payload) || payload.object !== 'whatsapp_business_account') return events;

	for (const change of records(payload.entry).flatMap((entry) => records(entry.changes))) {
		if (change.field !== 'messages' || !isRecord(change.value)) continue;
		const contacts = records(change.value.contacts);
		for (const item of records(change.value.messages)) {
			const message = readMessage(item, contacts);
			if (message) events.messages.push(message);
			else events.discarded += 1;
		}
		for (const item of records(change.value.statuses)) {
			if (typeof item.status !== 'string' || !DELIVERY_STATUSES.has(item.status)) continue;
			const status = readStatus(item, contacts);
			if (status) events.statuses.push(status);
			else events.discarded += 1;
		}
	}
	return events;
}

/**
 * Stores every event and rejects with the first failure only after trying them all. Safe to run
 * again with the same events: storage keeps one row per wamid and one per (wamid, status).
 */
export async function storeWhatsAppWebhook(events: WhatsAppWebhookEvents): Promise<void> {
	const tasks: Array<() => Promise<unknown>> = [
		...events.messages.map((message) => () => storeWhatsAppMessage(message)),
		...events.statuses.map((status) => () => storeWhatsAppStatus(status)),
	];
	const failures: unknown[] = [];
	for (let index = 0; index < tasks.length; index += STORE_CONCURRENCY) {
		const batch = tasks.slice(index, index + STORE_CONCURRENCY).map((task) => task());
		for (const result of await Promise.allSettled(batch)) {
			if (result.status === 'rejected') failures.push(result.reason);
		}
	}
	if (failures.length) throw failures[0];
}

/** Server-only: what the WhatsApp inbox screen reads and does. Every route authorizes first. */
import {
	findCommercialCustomerByPhone,
	findCommercialLeadsByPhone,
} from '@/lib/commercial/customer.repository';
import { normalizeCommercialPhone } from '@/lib/commercial/phone';
import { ApiError } from '@/lib/rsvp/core/errors';
import { isRecord } from '@/lib/shared/data-utils';
import { createLeadCode } from '@/lib/tracking/lead-code';
import { deleteUnusedLead, upsertLead } from '@/lib/tracking/lead.repository';
import { WhatsAppCloudError, type WhatsAppCloudFailureKind } from '@/lib/whatsapp/cloud-client';
import {
	isReplyDueSoon,
	SEARCH_MAX_LENGTH,
	type ChatFilter,
	type InboxChat,
	type InboxChatPage,
	type InboxDelivery,
	type InboxMessage,
	type InboxOrigin,
	type InboxQuote,
	type InboxReplyInput,
	type InboxReplyResult,
	type InboxThread,
} from '@/lib/whatsapp/inbox-view';
import {
	countWhatsAppUnreadMessages,
	findWhatsAppMessageAttachment,
	findWhatsAppMessagesByWamid,
	findWhatsAppReferral,
	getWhatsAppConversationById,
	linkWhatsAppConversationToClient,
	listWhatsAppConversations,
	listWhatsAppFailedReplies,
	listWhatsAppReplyClocks,
	markWhatsAppConversationRead,
	readWhatsAppThread,
	WHATSAPP_PAGE_SIZE,
} from '@/lib/whatsapp/inbox.repository';
import type {
	WhatsAppConversation,
	WhatsAppReplyClock,
	WhatsAppConversationSummary,
	WhatsAppLastMessage,
	WhatsAppMessage,
	WhatsAppQuotedMessage,
} from '@/lib/whatsapp/inbox.types';
import { getWhatsAppMediaBucket, readPrivateWhatsAppMedia } from '@/lib/whatsapp/media-storage';
import { archiveWhatsAppMedia } from '@/lib/whatsapp/media.service';
import { readWhatsAppMessageMedia } from '@/lib/whatsapp/message-media';
import {
	evaluateWhatsAppReplyWindow,
	LOCAL_WAMID_PREFIX,
	sendWhatsAppReply,
} from '@/lib/whatsapp/reply.service';

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CURSOR_SEPARATOR = '~';
const PREVIEW_LENGTH = 120;

const chatNotFound = () => new ApiError(404, 'not_found', 'Este chat ya no existe.');

/** An id that is not a UUID would make the database answer with an error instead of no rows. */
function assertId(id: string): void {
	if (!UUID_RE.test(id)) throw chatNotFound();
}

const isInstant = (value: string): boolean =>
	/^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
	!Number.isNaN(Date.parse(value));

function readCursor(
	cursor: string | null,
	isTie: (value: string) => boolean,
): [string, string] | undefined {
	if (!cursor) return undefined;
	const [value = '', tie = '', ...rest] = cursor.split(CURSOR_SEPARATOR);
	if (rest.length || !isInstant(value) || !isTie(tie))
		throw new ApiError(400, 'bad_request', 'No se pudo leer la página siguiente.');
	return [value, tie];
}

/** Only a full page can have another one after it. */
const cursorAfter = <T>(rows: T[], position: (row: T) => [string, string]): string | null =>
	rows.length === WHATSAPP_PAGE_SIZE
		? position(rows[rows.length - 1]).join(CURSOR_SEPARATOR)
		: null;

const textOf = (value: unknown): string | null =>
	typeof value === 'string' && value.trim() ? value.trim() : null;

/** What a message is, when the inbox can neither show its text nor play it. */
const NOTES: Record<string, string> = {
	video: 'Video que no se puede abrir',
	document: 'Documento. El panel solo abre fotos, audios y videos.',
	location: 'Ubicación',
	contacts: 'Contacto',
	order: 'Pedido del catálogo de WhatsApp',
	interactive: 'Respuesta a un botón',
	button: 'Respuesta a un botón',
	system: 'Aviso de WhatsApp',
	image: 'Foto que no se puede abrir',
	sticker: 'Sticker que no se puede abrir',
	audio: 'Audio que no se puede abrir',
};
const UNKNOWN_NOTE = 'Mensaje que WhatsApp no entrega al panel';

function noteOf(type: string, content: Record<string, unknown>): string {
	const part = content[type];
	const note = NOTES[type] ?? UNKNOWN_NOTE;
	if (type === 'reaction') {
		const emoji = isRecord(part) ? textOf(part.emoji) : null;
		return emoji ? `Reaccionó con ${emoji}` : 'Quitó su reacción';
	}
	if (type === 'document' && isRecord(part) && textOf(part.filename))
		return `${textOf(part.filename)}. ${note}`;
	if (type === 'location' && isRecord(part)) {
		const place = [textOf(part.name), textOf(part.address)].filter(Boolean).join(', ');
		return place ? `${note}: ${place}` : note;
	}
	if (type === 'contacts' && Array.isArray(part)) {
		const names = part
			.map((contact) => isRecord(contact) && isRecord(contact.name) && contact.name)
			.map((name) => (name ? textOf(name.formatted_name) : null))
			.filter(Boolean);
		return names.length ? `${note}: ${names.join(', ')}` : note;
	}
	return note;
}

/** A file the inbox cannot open is named even when it came with a text. */
function noteFor(message: WhatsAppMessage, hasMedia: boolean): string | null {
	if (hasMedia) return null;
	const names = message.messageType === 'document' || message.messageType === 'video';
	return message.body && !names ? null : noteOf(message.messageType, message.content);
}

function mapHrefOf(message: WhatsAppMessage): string | null {
	const place = message.content.location;
	if (message.messageType !== 'location' || !isRecord(place)) return null;
	const [latitude, longitude] = [Number(place.latitude), Number(place.longitude)];
	if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
	return `https://www.google.com/maps?q=${latitude},${longitude}`;
}

/** Why a reply was not sent, in words that say what to do. */
function describeFailure(kind: WhatsAppCloudFailureKind | 'unknown', code?: number | null): string {
	if (kind === 'configuration')
		return 'El panel todavía no está conectado al número de WhatsApp: faltan sus claves.';
	if (code === 190) return 'La clave de WhatsApp venció. Hay que renovarla.';
	if (code === 131047) return 'Pasaron más de 24 horas desde el último mensaje de la persona.';
	if (code === 131026) return 'WhatsApp no pudo entregarlo a esta persona.';
	if (kind === 'rate_limit') return 'WhatsApp pide esperar unos minutos antes de enviar más.';
	return `WhatsApp no aceptó el mensaje${code ? ` (código ${code})` : ''}.`;
}

/** WhatsApp never said whether it took this reply: only an accepted one gets its own wamid. */
const isUnconfirmed = ({ wamid }: Pick<WhatsAppMessage, 'wamid'>): boolean =>
	wamid.startsWith(LOCAL_WAMID_PREFIX);

const DELIVERY_ORDER = ['failed', 'read', 'delivered', 'sent'] as const;

function deliveryOf(message: WhatsAppMessage): Pick<InboxMessage, 'delivery' | 'failure'> {
	if (message.direction === 'inbound') return { delivery: null, failure: null };
	const reached = DELIVERY_ORDER.find((status) =>
		message.statuses.some((item) => item.status === status),
	);
	if (reached === 'failed') {
		const status = message.statuses.find((item) => item.status === 'failed');
		const error = message.content.delivery_error;
		const kind = isRecord(error) ? (error.kind as WhatsAppCloudFailureKind) : 'response';
		return { delivery: 'failed', failure: describeFailure(kind, status?.errorCode) };
	}
	// Without a status, only a real wamid says that Meta took the message.
	const accepted: InboxDelivery = isUnconfirmed(message) ? 'unconfirmed' : 'sent';
	return { delivery: reached ?? accepted, failure: null };
}

const PREVIEW_LABELS: Record<string, string> = {
	image: 'Foto',
	sticker: 'Sticker',
	audio: 'Audio',
	video: 'Video',
	document: 'Documento',
	reaction: 'Reacción',
};

/** A message in one line, for the list and for a quote. */
const shortTextOf = (body: string | null, messageType: string): string =>
	body?.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH) ||
	(PREVIEW_LABELS[messageType] ?? NOTES[messageType] ?? UNKNOWN_NOTE);

/** The wamid of the message this one answers in particular. A forwarded message has none. */
function quotedWamidOf(message: WhatsAppMessage): string | null {
	const { context } = message.content;
	return isRecord(context) ? textOf(context.id) : null;
}

type QuotedMessages = ReadonlyMap<string, WhatsAppQuotedMessage>;

/** The quoted messages of a page: the ones on it, and the older ones read from the chat. */
async function readQuoted(chatId: string, messages: WhatsAppMessage[]): Promise<QuotedMessages> {
	const known = new Map<string, WhatsAppQuotedMessage>(
		messages.map((item) => [item.wamid, item]),
	);
	const wanted = new Set(messages.map(quotedWamidOf).filter((wamid) => wamid !== null));
	const missing = [...wanted].filter((wamid) => !known.has(wamid));
	for (const item of await findWhatsAppMessagesByWamid(chatId, missing))
		known.set(item.wamid, item);
	return known;
}

function quoteOf(message: WhatsAppMessage, quoted: QuotedMessages): InboxQuote | null {
	const wamid = quotedWamidOf(message);
	if (!wamid) return null;
	const source = quoted.get(wamid);
	// Meta names the quoted message even when it is older than the inbox.
	if (!source) return { messageId: null, isMine: false, text: 'Un mensaje anterior' };
	return {
		messageId: source.id,
		isMine: source.direction === 'outbound',
		text: shortTextOf(source.body, source.messageType),
	};
}

function toMessage(message: WhatsAppMessage, quoted: QuotedMessages): InboxMessage {
	const media = readWhatsAppMessageMedia(message.messageType, message.content)?.kind ?? null;
	return {
		id: message.id,
		isMine: message.direction === 'outbound',
		sentAt: message.sentAt,
		storedAt: message.createdAt,
		text: message.body,
		media,
		quote: quoteOf(message, quoted),
		note: noteFor(message, media !== null),
		mapHref: mapHrefOf(message),
		...deliveryOf(message),
	};
}

function previewOf(message: WhatsAppLastMessage | null): string | null {
	if (!message) return null;
	const { body, messageType, direction } = message;
	const text = shortTextOf(body, messageType);
	return direction === 'outbound' ? `Usted: ${text}` : text;
}

type ReplyClock = WhatsAppReplyClock;

/** The replies WhatsApp did not deliver, by the id that names each one. */
type FailedReplies = ReadonlySet<string>;
const NO_FAILURES: FailedReplies = new Set();

const readFailedReplies = async (): Promise<FailedReplies> =>
	new Set(await listWhatsAppFailedReplies());

/**
 * The newest message of the chat is the person's, or a reply that may not have arrived: one that
 * failed or was never confirmed is the last message without anyone having read it.
 */
function awaitsReply({ lastInboundAt, lastMessage }: ReplyClock, failures: FailedReplies): boolean {
	if (lastInboundAt === null || !lastMessage) return false;
	return (
		lastMessage.direction === 'inbound' ||
		failures.has(lastMessage.wamid) ||
		isUnconfirmed(lastMessage)
	);
}

const replyUntilOf = (chat: Pick<ReplyClock, 'lastInboundAt'>): string | null =>
	evaluateWhatsAppReplyWindow(chat.lastInboundAt).expiresAt;

const isDueSoon = (chat: ReplyClock, failures: FailedReplies, now: number): boolean =>
	isReplyDueSoon(
		{ awaitsReply: awaitsReply(chat, failures), replyUntil: replyUntilOf(chat) },
		now,
	);

const HTTPS_RE = /^https:\/\//i;

/** The ad or post a referral of Meta names; null for anything else. */
function originOf(referral: Record<string, unknown> | null): InboxOrigin | null {
	if (!referral) return null;
	const href = textOf(referral.source_url);
	return {
		kind: referral.source_type === 'post' ? 'post' : 'ad',
		title: textOf(referral.headline)?.slice(0, PREVIEW_LENGTH) ?? null,
		href: href && HTTPS_RE.test(href) ? href : null,
	};
}

function toChat(
	chat: WhatsAppConversation,
	last: WhatsAppLastMessage | null,
	referral: Record<string, unknown> | null = null,
	failures: FailedReplies = NO_FAILURES,
): InboxChat {
	const phone = normalizeCommercialPhone(chat.phoneE164 ?? undefined);
	return {
		id: chat.id,
		name: chat.profileName ?? chat.phoneE164 ?? 'Sin nombre',
		phone:
			phone?.national.replace(/^(\d{3})(\d{3})(\d{4})$/, `${phone.countryCode} $1 $2 $3`) ??
			chat.phoneE164,
		clientKey: chat.customerId ?? chat.leadId,
		lastMessageAt: chat.lastMessageAt,
		preview: previewOf(last),
		replyUntil: replyUntilOf(chat),
		unreadCount: chat.unreadCount,
		awaitsReply: awaitsReply(
			{ lastInboundAt: chat.lastInboundAt, lastMessage: last },
			failures,
		),
		origin: originOf(referral),
	};
}

/** How many pages a filter reads at most to fill one page of the list. */
const FILTER_SCAN_PAGES = 6;

/** One page of the chats a filter keeps, and where the next one starts. */
async function readChatsPage(
	after: [string, string] | undefined,
	words: string | undefined,
	keeps: ((chat: WhatsAppConversationSummary) => boolean) | null,
): Promise<{ chats: WhatsAppConversationSummary[]; nextCursor: string | null }> {
	const kept: WhatsAppConversationSummary[] = [];
	let from = after;
	for (let scanned = 0; ; scanned++) {
		const page = await listWhatsAppConversations(
			from && { lastMessageAt: from[0], id: from[1] },
			words,
		);
		kept.push(...(keeps ? page.filter(keeps) : page));
		const nextCursor = cursorAfter(page, (chat) => [chat.lastMessageAt, chat.id]);
		const last = page.at(-1);
		const isEnough = !keeps || kept.length >= WHATSAPP_PAGE_SIZE;
		if (!nextCursor || !last || isEnough || scanned + 1 >= FILTER_SCAN_PAGES)
			return { chats: kept, nextCursor };
		from = [last.lastMessageAt, last.id];
	}
}

async function countUrgentChats(
	failed: Promise<FailedReplies>,
	now: number,
): Promise<NonNullable<InboxChatPage['counts']>> {
	const [clocks, failures] = await Promise.all([listWhatsAppReplyClocks(), failed]);
	const waiting = clocks.filter((chat) => awaitsReply(chat, failures));
	return {
		'sin-contestar': waiting.length,
		'por-vencer': waiting.filter((chat) => isDueSoon(chat, failures, now)).length,
	};
}

/** `search` keeps only the chats of a name or a phone, and `filter` the ones that need an answer. */
export async function loadInboxChats(
	cursor: string | null,
	search: string | null = null,
	filter: ChatFilter = 'todos',
): Promise<InboxChatPage> {
	const after = readCursor(cursor, (tie) => UUID_RE.test(tie));
	const words = search?.trim().slice(0, SEARCH_MAX_LENGTH) || undefined;
	const now = Date.now();
	const failed = readFailedReplies();
	const failures = await failed;
	const keeps =
		filter === 'todos'
			? null
			: (chat: ReplyClock) =>
					filter === 'por-vencer'
						? isDueSoon(chat, failures, now)
						: awaitsReply(chat, failures);
	const [{ chats, nextCursor }, counts] = await Promise.all([
		readChatsPage(after, words, keeps),
		after ? null : countUrgentChats(failed, now),
	]);
	return {
		items: chats.map((chat) => toChat(chat, chat.lastMessage, null, failures)),
		nextCursor,
		counts,
	};
}

export async function loadInboxThread(chatId: string, cursor: string | null): Promise<InboxThread> {
	assertId(chatId);
	const after = readCursor(cursor, isInstant);
	const [chat, messages, referral] = await Promise.all([
		getWhatsAppConversationById(chatId),
		readWhatsAppThread(chatId, after && { sentAt: after[0], createdAt: after[1] }),
		findWhatsAppReferral(chatId),
	]);
	if (!chat) throw chatNotFound();
	const quoted = await readQuoted(chatId, messages);
	return {
		chat: toChat(chat, null, referral),
		items: messages.map((message) => toMessage(message, quoted)),
		nextCursor: cursorAfter(messages, (message) => [message.sentAt, message.createdAt]),
	};
}

export const loadInboxUnread = async (): Promise<{ unread: number }> => ({
	unread: await countWhatsAppUnreadMessages(),
});

export async function markInboxChatRead(
	chatId: string,
	through: string,
): Promise<{ unreadCount: number }> {
	const unreadCount = await markWhatsAppConversationRead(chatId, through);
	if (unreadCount === null) throw chatNotFound();
	return { unreadCount };
}

export async function replyToInboxChat(input: InboxReplyInput): Promise<InboxReplyResult> {
	let result;
	try {
		result = await sendWhatsAppReply({
			conversationId: input.chatId,
			body: input.text,
			clientRequestId: input.requestId,
		});
	} catch (error) {
		// Without its keys the panel stops before it stores or sends anything.
		if (error instanceof WhatsAppCloudError && error.kind === 'configuration')
			return { outcome: 'failed', message: describeFailure('configuration') };
		throw error;
	}
	if (result.ok) return { outcome: 'sent' };
	switch (result.code) {
		case 'send_unconfirmed':
			return { outcome: 'unconfirmed' };
		case 'window_closed':
			return { outcome: 'closed', message: 'Ya pasaron las 24 horas para contestar.' };
		case 'meta_send_failed':
			return {
				outcome: 'failed',
				message: describeFailure(result.errorKind, result.errorCode),
			};
		case 'conversation_not_found':
			throw chatNotFound();
		case 'invalid_input':
			throw new ApiError(400, 'bad_request', 'El mensaje no se puede enviar así.');
	}
}

const mediaNotFound = (message: string) => new ApiError(404, 'not_found', message);
const mediaUnavailable = (message: string) => new ApiError(503, 'service_unavailable', message);

function toMediaError(error: unknown): unknown {
	if (!(error instanceof WhatsAppCloudError)) return error;
	if (error.kind === 'configuration')
		return mediaUnavailable('Faltan las claves de WhatsApp para descargar este archivo.');
	if (error.kind === 'media_too_large' || error.kind === 'unsupported_media')
		return mediaNotFound('El panel no puede abrir este tipo de archivo.');
	if (error.kind === 'response' && (error.status === 400 || error.status === 404))
		return mediaNotFound('WhatsApp ya no tiene este archivo: solo lo conserva 7 días.');
	return mediaUnavailable('WhatsApp no respondió. Intente de nuevo en unos minutos.');
}

/** The private file of a message. One that was not archived on arrival is archived now. */
export async function openInboxMedia(messageId: string) {
	const missing = 'Este mensaje no tiene foto, audio ni video.';
	if (!UUID_RE.test(messageId)) throw mediaNotFound(missing);
	const message = await findWhatsAppMessageAttachment({ id: messageId });
	if (!message?.media) throw mediaNotFound(missing);
	const bucket = getWhatsAppMediaBucket();
	if (!bucket)
		throw mediaUnavailable('Falta crear el almacén privado de fotos, audios y videos.');

	let { objectKey } = message.media;
	if (!objectKey) {
		try {
			const stored = await archiveWhatsAppMedia({
				conversationId: message.conversationId,
				wamid: message.wamid,
				mediaId: message.media.mediaId,
			});
			objectKey = stored?.objectKey ?? null;
		} catch (error) {
			throw toMediaError(error);
		}
	}
	const file = objectKey ? await readPrivateWhatsAppMedia(bucket, objectKey) : null;
	if (!file) throw mediaNotFound('Este archivo ya no está guardado.');
	return file;
}

type ClientLink = { customerId: string } | { leadId: string };

const clientKeyOf = (chat: WhatsAppConversation | null): string | null =>
	chat?.customerId ?? chat?.leadId ?? null;

/** Who already has this phone in «Ventas»: a customer before a lead, and the newest lead. */
async function findClientByPhone(phone: string | null): Promise<ClientLink | null> {
	if (!phone) return null;
	const customer = await findCommercialCustomerByPhone(phone);
	if (customer) return { customerId: customer.id };
	const [lead] = await findCommercialLeadsByPhone(phone);
	return lead ? { leadId: lead.id } : null;
}

/**
 * The person of a chat in «Ventas». Without one, it links who already has the same phone there, and
 * otherwise creates a lead. Two clicks at once leave a single lead.
 */
export async function linkInboxChatToClient(chatId: string): Promise<{ clientKey: string }> {
	const chat = await getWhatsAppConversationById(chatId);
	if (!chat) throw chatNotFound();
	const linked = clientKeyOf(chat);
	if (linked) return { clientKey: linked };

	const known = await findClientByPhone(chat.phoneE164);
	if (known && (await linkWhatsAppConversationToClient(chatId, known)))
		return { clientKey: 'customerId' in known ? known.customerId : known.leadId };
	if (!known) {
		const { id: leadId } = await createLeadFromChat(
			chat,
			originOf(await findWhatsAppReferral(chatId)),
		);
		let isLinked = false;
		try {
			isLinked = await linkWhatsAppConversationToClient(chatId, { leadId });
		} finally {
			// A lead that no chat uses would show up in «Ventas» as someone else.
			if (!isLinked) await deleteUnusedLead(leadId);
		}
		if (isLinked) return { clientKey: leadId };
	}
	// Another click linked the chat first, or the chat was deleted.
	const winner = clientKeyOf(await getWhatsAppConversationById(chatId));
	if (!winner) throw chatNotFound();
	return { clientKey: winner };
}

/** Meta as the source, so «Ventas» counts the sale for its ads; a post is not paid. */
const originFields = (origin: InboxOrigin | null) =>
	origin && {
		utmSource: 'meta',
		utmMedium: origin.kind === 'ad' ? 'paid' : 'post',
		utmCampaign: origin.title ?? undefined,
	};

function createLeadFromChat(chat: WhatsAppConversation, origin: InboxOrigin | null) {
	const phone = normalizeCommercialPhone(chat.phoneE164 ?? undefined);
	return upsertLead({
		leadCode: createLeadCode(),
		channel: 'whatsapp',
		route: 'chat',
		name: chat.profileName ?? undefined,
		phone: phone?.national ?? chat.phoneE164 ?? undefined,
		phoneCountryCode: phone?.countryCode,
		phoneNational: phone?.national,
		phoneE164: chat.phoneE164 ?? undefined,
		...originFields(origin),
		// The person opened the chat, which allows answering but not advertising.
		consentContact: true,
		consentMarketing: false,
	});
}

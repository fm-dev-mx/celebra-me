import { supabaseRestRequest } from '@/lib/server/supabase';
import type {
	StoredWhatsAppMessage,
	StoreWhatsAppMessageInput,
	StoreWhatsAppStatusInput,
	WhatsAppChatsDeletion,
	WhatsAppChatsExport,
	WhatsAppConversation,
	WhatsAppReplyClock,
	WhatsAppConversationSummary,
	WhatsAppDeliveryStatus,
	WhatsAppMessage,
	WhatsAppMessageAttachment,
	WhatsAppMessageDirection,
	WhatsAppPerson,
	WhatsAppQuotedMessage,
	WhatsAppStoredMediaRef,
} from '@/lib/whatsapp/inbox.types';
import {
	deleteWhatsAppMediaForConversation,
	getWhatsAppMediaBucket,
} from '@/lib/whatsapp/media-storage';
import { readWhatsAppMessageMedia } from '@/lib/whatsapp/message-media';

/**
 * Server-only storage of the WhatsApp inbox. The tables accept only the service role, so every
 * caller must authorize first: the webhook by its Meta signature, the dashboard by its session.
 */

/** Also bounds the statuses request: 50 wamids stay well under the 8 KB URL limit. */
export const WHATSAPP_PAGE_SIZE = 50;
/** More unanswered chats than these are counted as these. */
const REPLY_CLOCKS_LIMIT = 1000;

interface ConversationRow {
	id: string;
	user_id: string;
	phone_e164: string | null;
	profile_name: string | null;
	customer_id: string | null;
	lead_id: string | null;
	last_message_at: string;
	last_inbound_at: string | null;
	unread_count: number;
}

interface ConversationSummaryRow extends ConversationRow {
	whatsapp_messages: Array<Pick<MessageRow, 'wamid' | 'direction' | 'message_type' | 'body'>>;
}

interface MessageRow {
	id: string;
	wamid: string;
	direction: WhatsAppMessageDirection;
	message_type: string;
	body: string | null;
	content: Record<string, unknown>;
	sent_at: string;
	created_at: string;
}

interface StatusRow {
	wamid: string;
	status: WhatsAppDeliveryStatus;
	occurred_at: string;
	error_code: number | null;
	error_title: string | null;
}

const CONVERSATION_SELECT =
	'id,user_id,phone_e164,profile_name,customer_id,lead_id,last_message_at,last_inbound_at,unread_count';
const MESSAGE_SELECT = 'id,wamid,direction,message_type,body,content,sent_at,created_at';
/** The newest message of each chat of the list, read in the same request. */
const LAST_MESSAGE_SELECT = 'whatsapp_messages(wamid,direction,message_type,body)';
const LAST_MESSAGE_ONLY =
	'whatsapp_messages.order=sent_at.desc,created_at.desc&whatsapp_messages.limit=1';
const STATUS_SELECT = 'wamid,status,occurred_at,error_code,error_title';

const quoted = (value: string): string => `"${value.replace(/["\\]/g, '\\$&')}"`;

/** Rows after `cursor` in a list ordered by both columns, newest first. */
const olderThan = (
	[column, tieBreaker]: [string, string],
	[value, tieValue]: [string, string],
): string =>
	`&or=${encodeURIComponent(
		`(${column}.lt.${quoted(value)},and(${column}.eq.${quoted(value)},${tieBreaker}.lt.${quoted(tieValue)}))`,
	)}`;

const callRpc = <T>(name: string, body: Record<string, unknown>): Promise<T> =>
	supabaseRestRequest<T>({
		pathWithQuery: `rpc/${name}`,
		method: 'POST',
		useServiceRole: true,
		body,
	});

/**
 * E.164 form of a phone or `wa_id`. WhatsApp still reports Mexican mobiles with the retired
 * «1» after the country code (5215512345678), while customers and leads store +525512345678.
 */
export function whatsAppPhoneToE164(phone: string | undefined): string | undefined {
	const digits = phone?.replace(/\D/g, '').replace(/^521(?=\d{10}$)/, '52');
	return digits && /^[1-9]\d{6,14}$/.test(digits) ? `+${digits}` : undefined;
}

/** Stores a message once per wamid and creates or refreshes the conversation it belongs to. */
export async function storeWhatsAppMessage(
	input: StoreWhatsAppMessageInput,
): Promise<StoredWhatsAppMessage> {
	const stored = await callRpc<{
		conversation_id: string;
		message_id: string;
		inserted: boolean;
	}>('store_whatsapp_message', {
		p_user_id: input.userId,
		p_wamid: input.wamid,
		p_direction: input.direction,
		p_message_type: input.messageType,
		p_sent_at: input.sentAt,
		p_body: input.body ?? null,
		p_content: input.content ?? {},
		p_phone_e164: whatsAppPhoneToE164(input.phone) ?? null,
		p_profile_name: input.profileName ?? null,
	});
	return {
		conversationId: stored.conversation_id,
		messageId: stored.message_id,
		inserted: stored.inserted,
	};
}

/** Stores a delivery status once per (wamid, status); it may arrive before its message. */
export async function storeWhatsAppStatus(
	input: StoreWhatsAppStatusInput,
): Promise<{ inserted: boolean }> {
	const rows = await supabaseRestRequest<Array<{ wamid: string }>>({
		pathWithQuery: 'whatsapp_message_statuses?on_conflict=wamid,status&select=wamid',
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=ignore-duplicates,return=representation',
		body: {
			wamid: input.wamid,
			status: input.status,
			user_id: input.userId,
			occurred_at: input.occurredAt,
			error_code: input.errorCode ?? null,
			error_title: input.errorTitle ?? null,
		},
	});
	return { inserted: rows.length > 0 };
}

/**
 * Chats whose name holds the words, or whose phone holds their digits. A phone is stored with its
 * country code, so «614 000 0001» and «+52 614 000 0001» find the same chat.
 */
function matching(search: string): string {
	// `*` is the wildcard of the filter, and the others are the wildcards of ILIKE itself.
	const words = search.replace(/[*%_\\]/g, ' ').trim();
	const digits = search.replace(/\D/g, '');
	const conditions = [
		words && `profile_name.ilike.${quoted(`*${words}*`)}`,
		digits.length >= 3 && `phone_e164.ilike.*${digits}*`,
	].filter(Boolean);
	// Nothing to look for finds nothing, instead of every chat.
	if (!conditions.length) return '&id=is.null';
	return `&and=${encodeURIComponent(`(or(${conditions.join(',')}))`)}`;
}

/**
 * One page of chats, the most recent first. Pass the last chat of a page to read the next one, and
 * `search` to keep only the chats of a name or a phone.
 */
export async function listWhatsAppConversations(
	after?: Pick<WhatsAppConversation, 'lastMessageAt' | 'id'>,
	search?: string,
): Promise<WhatsAppConversationSummary[]> {
	const page =
		(after ? olderThan(['last_message_at', 'id'], [after.lastMessageAt, after.id]) : '') +
		(search ? matching(search) : '');
	const rows = await supabaseRestRequest<ConversationSummaryRow[]>({
		pathWithQuery: `whatsapp_conversations?select=${CONVERSATION_SELECT},${LAST_MESSAGE_SELECT}&${LAST_MESSAGE_ONLY}&order=last_message_at.desc,id.desc&limit=${WHATSAPP_PAGE_SIZE}${page}`,
		useServiceRole: true,
	});
	return rows.map((row) => {
		const [last] = row.whatsapp_messages;
		return {
			...mapConversationRow(row),
			lastMessage: last
				? {
						wamid: last.wamid,
						direction: last.direction,
						messageType: last.message_type,
						body: last.body,
					}
				: null,
		};
	});
}

/** When the person of each chat last wrote and which message is its newest, for the chats someone wrote in. */
export async function listWhatsAppReplyClocks(): Promise<WhatsAppReplyClock[]> {
	const rows = await supabaseRestRequest<
		Array<{
			last_inbound_at: string | null;
			whatsapp_messages: Array<Pick<MessageRow, 'wamid' | 'direction'>>;
		}>
	>({
		pathWithQuery: `whatsapp_conversations?select=last_inbound_at,whatsapp_messages(wamid,direction)&${LAST_MESSAGE_ONLY}&last_inbound_at=not.is.null&order=last_message_at.desc&limit=${REPLY_CLOCKS_LIMIT}`,
		useServiceRole: true,
	});
	return rows.map((row) => ({
		lastInboundAt: row.last_inbound_at,
		lastMessage: row.whatsapp_messages[0] ?? null,
	}));
}

/** The replies WhatsApp did not deliver, by the id that names each one, newest first. */
export async function listWhatsAppFailedReplies(): Promise<string[]> {
	const rows = await supabaseRestRequest<Array<{ wamid: string }>>({
		pathWithQuery: `whatsapp_message_statuses?status=eq.failed&select=wamid&order=occurred_at.desc&limit=${REPLY_CLOCKS_LIMIT}`,
		useServiceRole: true,
	});
	return rows.map((row) => row.wamid);
}

/** How many messages nobody has seen, in all the chats. */
export async function countWhatsAppUnreadMessages(): Promise<number> {
	const rows = await supabaseRestRequest<Array<Pick<ConversationRow, 'unread_count'>>>({
		pathWithQuery: `whatsapp_conversations?select=unread_count&unread_count=gt.0&order=last_message_at.desc&limit=${REPLY_CLOCKS_LIMIT}`,
		useServiceRole: true,
	});
	return rows.reduce((total, row) => total + row.unread_count, 0);
}

/** What Meta said about the ad or post that started a chat: the first message that carries it. */
export async function findWhatsAppReferral(
	conversationId: string,
): Promise<Record<string, unknown> | null> {
	const rows = await supabaseRestRequest<Array<{ referral: unknown }>>({
		pathWithQuery: `whatsapp_messages?conversation_id=eq.${encodeURIComponent(conversationId)}&direction=eq.inbound&content->referral=not.is.null&select=referral:content->referral&order=sent_at.asc,created_at.asc&limit=1`,
		useServiceRole: true,
	});
	const referral = rows[0]?.referral;
	return referral && typeof referral === 'object' && !Array.isArray(referral)
		? (referral as Record<string, unknown>)
		: null;
}

function mapConversationRow(row: ConversationRow): WhatsAppConversation {
	return {
		id: row.id,
		userId: row.user_id,
		phoneE164: row.phone_e164,
		profileName: row.profile_name,
		customerId: row.customer_id,
		leadId: row.lead_id,
		lastMessageAt: row.last_message_at,
		lastInboundAt: row.last_inbound_at,
		unreadCount: row.unread_count,
	};
}

/** Reads a single conversation by id, or null when it does not exist. */
export async function getWhatsAppConversationById(
	conversationId: string,
): Promise<WhatsAppConversation | null> {
	const rows = await supabaseRestRequest<ConversationRow[]>({
		pathWithQuery: `whatsapp_conversations?id=eq.${encodeURIComponent(conversationId)}&select=${CONVERSATION_SELECT}&limit=1`,
		useServiceRole: true,
	});
	return rows[0] ? mapConversationRow(rows[0]) : null;
}

/** Links a chat to a person of «Ventas» only while it has none. False when nothing changed. */
export async function linkWhatsAppConversationToClient(
	conversationId: string,
	client: { customerId?: string; leadId?: string },
): Promise<boolean> {
	const linked = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `whatsapp_conversations?id=eq.${encodeURIComponent(conversationId)}&customer_id=is.null&lead_id=is.null&select=id`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body: client.customerId ? { customer_id: client.customerId } : { lead_id: client.leadId },
	});
	return linked.length > 0;
}

/**
 * Finds the outbound message stored for `clientRequestId`, other than `exceptMessageId`. The order
 * puts a reply that Meta accepted (`wamid.…`) before the placeholder of an attempt (`local:…`).
 */
export async function findOutboundMessageByClientRequestId(
	conversationId: string,
	clientRequestId: string,
	exceptMessageId?: string,
): Promise<WhatsAppMessage | null> {
	const except = exceptMessageId ? `&id=neq.${encodeURIComponent(exceptMessageId)}` : '';
	const rows = await supabaseRestRequest<MessageRow[]>({
		pathWithQuery: `whatsapp_messages?conversation_id=eq.${encodeURIComponent(conversationId)}&direction=eq.outbound&content->>client_request_id=eq.${encodeURIComponent(clientRequestId)}${except}&select=${MESSAGE_SELECT}&order=wamid.desc&limit=1`,
		useServiceRole: true,
	});
	const row = rows[0];
	if (!row) return null;
	const statuses = await readStatuses([row.wamid]);
	return {
		id: row.id,
		wamid: row.wamid,
		direction: row.direction,
		messageType: row.message_type,
		body: row.body,
		content: row.content,
		sentAt: row.sent_at,
		createdAt: row.created_at,
		statuses: statuses
			.filter((status) => status.wamid === row.wamid)
			.map((status) => ({
				status: status.status,
				occurredAt: status.occurred_at,
				errorCode: status.error_code,
				errorTitle: status.error_title,
			})),
	};
}

/** Replaces the wamid or the content of a stored message. False when it no longer exists. */
export async function updateWhatsAppMessage(
	messageId: string,
	changes: Partial<Pick<WhatsAppMessage, 'wamid' | 'content'>>,
): Promise<boolean> {
	const updated = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `whatsapp_messages?id=eq.${encodeURIComponent(messageId)}&select=id`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body: changes,
	});
	return updated.length > 0;
}

/** Deletes one stored message that was never sent. */
export async function deleteWhatsAppMessage(messageId: string): Promise<void> {
	await supabaseRestRequest<unknown>({
		pathWithQuery: `whatsapp_messages?id=eq.${encodeURIComponent(messageId)}`,
		method: 'DELETE',
		useServiceRole: true,
	});
}

/** Deletes a chat only while the person has not written in it. */
export async function deleteWhatsAppConversationWithoutInbound(
	conversationId: string,
): Promise<void> {
	await supabaseRestRequest<unknown>({
		pathWithQuery: `whatsapp_conversations?id=eq.${encodeURIComponent(conversationId)}&last_inbound_at=is.null`,
		method: 'DELETE',
		useServiceRole: true,
	});
}

/** What serving or archiving the attachment of a message needs, or null when it does not exist. */
export async function findWhatsAppMessageAttachment(
	message: { id: string } | { wamid: string },
): Promise<WhatsAppMessageAttachment | null> {
	const filter =
		'id' in message
			? `id=eq.${encodeURIComponent(message.id)}`
			: `wamid=eq.${encodeURIComponent(message.wamid)}`;
	const rows = await supabaseRestRequest<
		Array<{
			conversation_id: string;
			wamid: string;
			message_type: string;
			content: Record<string, unknown>;
		}>
	>({
		pathWithQuery: `whatsapp_messages?${filter}&select=conversation_id,wamid,message_type,content&limit=1`,
		useServiceRole: true,
	});
	const row = rows[0];
	if (!row) return null;
	return {
		conversationId: row.conversation_id,
		wamid: row.wamid,
		media: readWhatsAppMessageMedia(row.message_type, row.content),
	};
}

/** Merges private attachment metadata into an already stored message's `content` JSON object. */
export async function attachWhatsAppMediaReference(
	wamid: string,
	media: WhatsAppStoredMediaRef,
): Promise<boolean> {
	const existingRows = await supabaseRestRequest<Array<{ content: Record<string, unknown> }>>({
		pathWithQuery: `whatsapp_messages?wamid=eq.${encodeURIComponent(wamid)}&select=content&limit=1`,
		useServiceRole: true,
	});
	const current = existingRows[0];
	if (!current) return false;

	const updated = await supabaseRestRequest<Array<{ wamid: string }>>({
		pathWithQuery: `whatsapp_messages?wamid=eq.${encodeURIComponent(wamid)}&select=wamid`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body: {
			content: {
				...current.content,
				stored_media: {
					media_id: media.mediaId,
					object_key: media.objectKey,
					mime_type: media.mimeType,
					size: media.size,
					sha256: media.sha256,
					stored_at: media.storedAt,
					expires_at: media.expiresAt,
				},
			},
		},
	});
	return updated.length > 0;
}

async function readStatuses(wamids: string[]): Promise<StatusRow[]> {
	if (!wamids.length) return [];
	return await supabaseRestRequest<StatusRow[]>({
		pathWithQuery: `whatsapp_message_statuses?wamid=${encodeURIComponent(
			`in.(${wamids.map(quoted).join(',')})`,
		)}&select=${STATUS_SELECT}&order=occurred_at.asc`,
		useServiceRole: true,
	});
}

/**
 * One page of a thread with its delivery statuses, the newest message first by Meta time. Pass the
 * last message of a page to read the older ones.
 */
export async function readWhatsAppThread(
	conversationId: string,
	after?: Pick<WhatsAppMessage, 'sentAt' | 'createdAt'>,
): Promise<WhatsAppMessage[]> {
	const page = after ? olderThan(['sent_at', 'created_at'], [after.sentAt, after.createdAt]) : '';
	const rows = await supabaseRestRequest<MessageRow[]>({
		pathWithQuery: `whatsapp_messages?conversation_id=eq.${encodeURIComponent(conversationId)}&select=${MESSAGE_SELECT}&order=sent_at.desc,created_at.desc&limit=${WHATSAPP_PAGE_SIZE}${page}`,
		useServiceRole: true,
	});
	const statuses = await readStatuses(
		rows.filter((row) => row.direction === 'outbound').map((row) => row.wamid),
	);
	return rows.map((row) => ({
		id: row.id,
		wamid: row.wamid,
		direction: row.direction,
		messageType: row.message_type,
		body: row.body,
		content: row.content,
		sentAt: row.sent_at,
		createdAt: row.created_at,
		statuses: statuses
			.filter((status) => status.wamid === row.wamid)
			.map((status) => ({
				status: status.status,
				occurredAt: status.occurred_at,
				errorCode: status.error_code,
				errorTitle: status.error_title,
			})),
	}));
}

/** The messages of a chat with these wamids: the ones that later messages quote. */
export async function findWhatsAppMessagesByWamid(
	conversationId: string,
	wamids: string[],
): Promise<WhatsAppQuotedMessage[]> {
	if (!wamids.length) return [];
	const rows = await supabaseRestRequest<
		Pick<MessageRow, 'id' | 'wamid' | 'direction' | 'message_type' | 'body'>[]
	>({
		pathWithQuery: `whatsapp_messages?conversation_id=eq.${encodeURIComponent(conversationId)}&wamid=${encodeURIComponent(
			`in.(${wamids.map(quoted).join(',')})`,
		)}&select=id,wamid,direction,message_type,body`,
		useServiceRole: true,
	});
	return rows.map((row) => ({
		id: row.id,
		wamid: row.wamid,
		direction: row.direction,
		messageType: row.message_type,
		body: row.body,
	}));
}

/**
 * Marks as read the messages stored up to `through`, the greatest `createdAt` on screen, so one
 * that arrives meanwhile stays unread. Returns the messages still unread, or null when the
 * conversation does not exist.
 */
export async function markWhatsAppConversationRead(
	conversationId: string,
	through: string,
): Promise<number | null> {
	return await callRpc<number | null>('mark_whatsapp_conversation_read', {
		p_conversation_id: conversationId,
		p_through: through,
	});
}

function personSelector(person: WhatsAppPerson): Record<string, string> {
	if ('userId' in person) return { p_user_id: person.userId };
	// People type ten digits for a Mexican number, and customers and leads default to +52 too. A
	// `wa_id` always carries its country code, so `whatsAppPhoneToE164` must not assume one.
	const typed = person.phone.trim();
	const isLocal = !typed.startsWith('+') && typed.replace(/\D/g, '').length === 10;
	const phone = whatsAppPhoneToE164(isLocal ? `52${typed}` : typed);
	// Deleting or exporting nothing must not look like a completed privacy request.
	if (!phone) throw new Error('The phone is not a valid international number.');
	return { p_phone_e164: phone };
}

/** Everything stored about one person, for an access request. */
export async function exportWhatsAppChats(person: WhatsAppPerson): Promise<WhatsAppChatsExport> {
	return await callRpc<WhatsAppChatsExport>('export_whatsapp_chats', personSelector(person));
}

async function deleteStoredMedia(conversationIds: string[]): Promise<void> {
	if (!conversationIds.length) return;
	const bucket = getWhatsAppMediaBucket();
	if (bucket) {
		for (const id of conversationIds) await deleteWhatsAppMediaForConversation(bucket, id);
		return;
	}
	const withMedia = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `whatsapp_messages?conversation_id=in.(${conversationIds.join(',')})&content->stored_media=not.is.null&select=id&limit=1`,
		useServiceRole: true,
	});
	if (withMedia.length) {
		throw new Error('The private WhatsApp attachments of this person cannot be deleted.');
	}
}

/**
 * Deletes everything stored about one person, private attachments included. Customers, leads and
 * orders are not touched. The files go first, because only the chats know which files are theirs:
 * when a file cannot be deleted this throws with the chats intact, so the request can be repeated.
 */
export async function deleteWhatsAppChats(person: WhatsAppPerson): Promise<WhatsAppChatsDeletion> {
	const selector = personSelector(person);
	const filter = selector.p_user_id
		? `user_id=eq.${encodeURIComponent(selector.p_user_id)}`
		: `phone_e164=eq.${encodeURIComponent(selector.p_phone_e164)}`;
	const chats = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `whatsapp_conversations?${filter}&select=id`,
		useServiceRole: true,
	});
	const ids = chats.map((chat) => chat.id);
	await deleteStoredMedia(ids);
	const deletion = await callRpc<WhatsAppChatsDeletion>('delete_whatsapp_chats', selector);
	// A file archived between both steps lost its chat: nothing else would delete it for 12 months.
	const bucket = getWhatsAppMediaBucket();
	if (bucket) {
		for (const id of ids) {
			// Repeating the request finds no chat to start from, so this sweep gets its own retry.
			await deleteWhatsAppMediaForConversation(bucket, id).catch(() =>
				deleteWhatsAppMediaForConversation(bucket, id),
			);
		}
	}
	return deletion;
}

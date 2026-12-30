import type { WhatsAppMessageMedia } from '@/lib/whatsapp/message-media';

export type WhatsAppMessageDirection = 'inbound' | 'outbound';
export type WhatsAppDeliveryStatus = 'sent' | 'delivered' | 'read' | 'failed';

export interface StoreWhatsAppMessageInput {
	/** Meta user_id of the person, present in every webhook. */
	userId: string;
	wamid: string;
	direction: WhatsAppMessageDirection;
	/** Meta message type: text, image, audio, location… */
	messageType: string;
	/** ISO instant Meta reports for the message, not the moment it was received. */
	sentAt: string;
	body?: string;
	/** Type-specific fields, such as the media id of an image. */
	content?: Record<string, unknown>;
	/** Phone in any format, or the `wa_id`; Meta omits it for people who use a username. */
	phone?: string;
	profileName?: string;
}

export interface StoredWhatsAppMessage {
	conversationId: string;
	messageId: string;
	/** False when Meta delivered the same wamid again and nothing changed. */
	inserted: boolean;
}

export interface StoreWhatsAppStatusInput {
	wamid: string;
	status: WhatsAppDeliveryStatus;
	userId: string;
	occurredAt: string;
	errorCode?: number;
	errorTitle?: string;
}

export interface WhatsAppConversation {
	id: string;
	userId: string;
	phoneE164: string | null;
	profileName: string | null;
	customerId: string | null;
	leadId: string | null;
	lastMessageAt: string;
	/** Opens the 24-hour window for free-form replies; null when the person never wrote. */
	lastInboundAt: string | null;
	unreadCount: number;
}

export interface WhatsAppLastMessage {
	/** Stays on the server: it tells whether this message is one WhatsApp did not deliver. */
	wamid: string;
	direction: WhatsAppMessageDirection;
	messageType: string;
	body: string | null;
}

/** A chat in the list, with its newest message. */
export interface WhatsAppConversationSummary extends WhatsAppConversation {
	lastMessage: WhatsAppLastMessage | null;
}

/** What tells whether a chat waits for an answer, and until when. */
export interface WhatsAppReplyClock {
	lastInboundAt: string | null;
	lastMessage: Pick<WhatsAppLastMessage, 'wamid' | 'direction'> | null;
}

interface WhatsAppMessageStatus {
	status: WhatsAppDeliveryStatus;
	occurredAt: string;
	errorCode: number | null;
	errorTitle: string | null;
}

export interface WhatsAppMessage {
	id: string;
	wamid: string;
	direction: WhatsAppMessageDirection;
	messageType: string;
	body: string | null;
	content: Record<string, unknown>;
	sentAt: string;
	createdAt: string;
	statuses: WhatsAppMessageStatus[];
}

/** What the inbox shows of a message that another one quotes. */
export type WhatsAppQuotedMessage = Pick<
	WhatsAppMessage,
	'id' | 'wamid' | 'direction' | 'messageType' | 'body'
>;

/** One person, by Meta user_id or by phone: a person who changed number has several user ids. */
export type WhatsAppPerson = { userId: string } | { phone: string };

export interface WhatsAppChatsExport {
	conversations: Record<string, unknown>[];
	messages: Record<string, unknown>[];
	statuses: Record<string, unknown>[];
}

export interface WhatsAppMessageAttachment {
	conversationId: string;
	wamid: string;
	/** Null when the message carries no photo, audio or video. */
	media: WhatsAppMessageMedia | null;
}

export interface WhatsAppStoredMediaRef {
	mediaId: string;
	objectKey: string;
	mimeType: string;
	size: number;
	sha256: string;
	storedAt: string;
	expiresAt: string;
}

export interface WhatsAppChatsDeletion {
	conversations: number;
	messages: number;
	statuses: number;
}

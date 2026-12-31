import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';

/** What the WhatsApp inbox screen shows. Safe for the browser: no Meta ids and no storage keys. */

export const INBOX_PAGE = '/dashboard/whatsapp';
/** What the panel asks on its own, on every page, to say that someone wrote. */
export const INBOX_UNREAD_API = '/api/dashboard/whatsapp/unread';
export const REPLY_MAX_LENGTH = 4096;
export const SEARCH_MAX_LENGTH = 60;

export const CHAT_FILTERS = ['todos', 'sin-contestar', 'por-vencer'] as const;
export type ChatFilter = (typeof CHAT_FILTERS)[number];
export type UrgentChatFilter = Exclude<ChatFilter, 'todos'>;

export const CHAT_FILTER_LABELS: Record<ChatFilter, string> = {
	todos: 'Todos',
	'sin-contestar': 'Sin contestar',
	'por-vencer': 'Por vencer',
};

export const parseChatFilter = (value: string | null): ChatFilter =>
	CHAT_FILTERS.find((filter) => filter === value) ?? 'todos';

/** With fewer hours left to reply for free, a chat is about to close. */
export const REPLY_SOON_HOURS = 4;

/** The ad or post of Meta that brought the person to the chat. */
export interface InboxOrigin {
	kind: 'ad' | 'post';
	/** The headline of the ad; null when Meta sent none. */
	title: string | null;
	href: string | null;
}

export const originLabel = ({ kind, title }: InboxOrigin): string => {
	if (title) return `Llegó ${kind === 'ad' ? 'del anuncio' : 'de la publicación'} «${title}»`;
	return kind === 'ad' ? 'Llegó de un anuncio' : 'Llegó de una publicación';
};

/** A text that one tap writes in the reply, to edit or send. */
export interface ReadyReply {
	id: string;
	label: string;
	text: string;
}

export interface InboxChat {
	id: string;
	name: string;
	phone: string | null;
	/** Opens the person in «Ventas»; null while the chat belongs to nobody there. */
	clientKey: string | null;
	lastMessageAt: string;
	/** The last message in a few words. Only the list has it. */
	preview: string | null;
	/** When WhatsApp stops accepting free replies; null when the person never wrote. */
	replyUntil: string | null;
	unreadCount: number;
	/** The person wrote last, so the chat waits for an answer. */
	awaitsReply: boolean;
	/** Only an open chat has it. */
	origin: InboxOrigin | null;
}

export interface InboxPageOf<T> {
	/** The newest first. */
	items: T[];
	nextCursor: string | null;
}

/** A page of the list. The first page also counts the chats of each urgent filter. */
export interface InboxChatPage extends InboxPageOf<InboxChat> {
	counts: Record<UrgentChatFilter, number> | null;
}

export type InboxDelivery = 'sent' | 'delivered' | 'read' | 'failed' | 'unconfirmed';

/** The earlier message a person answered in particular. */
export interface InboxQuote {
	/** Null when the inbox never stored that message. */
	messageId: string | null;
	isMine: boolean;
	text: string;
}

export interface InboxMessage {
	id: string;
	isMine: boolean;
	sentAt: string;
	/** When it was stored, which is what «read up to here» compares. */
	storedAt: string;
	text: string | null;
	media: 'photo' | 'audio' | 'video' | null;
	quote: InboxQuote | null;
	/** Names what the inbox cannot show, such as a document. */
	note: string | null;
	mapHref: string | null;
	/** Only for the messages Celebra-me sent. */
	delivery: InboxDelivery | null;
	failure: string | null;
}

export interface InboxThread extends InboxPageOf<InboxMessage> {
	chat: InboxChat;
}

export type InboxReplyResult =
	{ outcome: 'sent' | 'unconfirmed' } | { outcome: 'failed' | 'closed'; message: string };

/** One reply as the screen sends it; `inbox-requests.ts` validates it on the server. */
export interface InboxReplyInput {
	chatId: string;
	text: string;
	/** Repeats with each retry of the same reply, so it is sent once. */
	requestId: string;
}

export const mediaHref = (messageId: string): string =>
	`/api/dashboard/whatsapp/media?mensaje=${encodeURIComponent(messageId)}`;

export const DELIVERY_LABELS: Record<InboxDelivery, string> = {
	sent: 'Enviado',
	delivered: 'Entregado',
	read: 'Leído',
	failed: 'No se envió',
	unconfirmed: 'Sin confirmar',
};

const MINUTE_MS = 60_000;
/** How long WhatsApp accepts free replies after the last message of a person. */
export const REPLY_WINDOW_HOURS = 24;

export interface ReplyTimeLeft {
	label: string;
	/** Fits beside the last message: the minutes only count when few hours are left. */
	shortLabel: string;
	hours: number;
	isShort: boolean;
}

/** Time left to reply, or null when WhatsApp no longer accepts a free reply. */
export function replyTimeLeft(replyUntil: string | null, now: number): ReplyTimeLeft | null {
	const left = replyUntil ? Date.parse(replyUntil) - now : 0;
	if (!(left > 0)) return null;
	const minutes = Math.floor(left / MINUTE_MS);
	const hours = Math.floor(minutes / 60);
	const parts = [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean);
	const label = parts.join(' ') || 'menos de 1 min';
	const isShort = hours < REPLY_SOON_HOURS;
	return {
		label,
		shortLabel: isShort ? label : `${hours} h`,
		hours: Math.min(minutes / 60, REPLY_WINDOW_HOURS),
		isShort,
	};
}

/** Up to two letters for a person; empty when the name is only a phone number or symbols. */
export const chatInitials = (name: string): string =>
	name
		.split(/\s+/)
		.map((word) => word.match(/\p{L}/u)?.[0] ?? '')
		.filter(Boolean)
		.slice(0, 2)
		.join('')
		.toLocaleUpperCase('es-MX');

/** An unanswered chat that WhatsApp closes within REPLY_SOON_HOURS. */
export function isReplyDueSoon(
	chat: Pick<InboxChat, 'awaitsReply' | 'replyUntil'>,
	now: number,
): boolean {
	return chat.awaitsReply && !!replyTimeLeft(chat.replyUntil, now)?.isShort;
}

const inDashboardZone = (options: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('es-MX', { ...options, timeZone: COMMERCIAL_TIME_ZONE });
const CLOCK = inDashboardZone({ hour: 'numeric', minute: '2-digit' });
const DAY = inDashboardZone({ weekday: 'long', day: 'numeric', month: 'long' });
const SHORT_DAY = inDashboardZone({ day: 'numeric', month: 'short' });
const DAY_KEY = inDashboardZone({ year: 'numeric', month: '2-digit', day: '2-digit' });

export const formatClock = (iso: string): string => CLOCK.format(new Date(iso));

const dayKey = (time: string | number): string => DAY_KEY.format(new Date(time));

export function formatChatDay(iso: string, now: number): string {
	const day = dayKey(iso);
	if (day === dayKey(now)) return 'Hoy';
	if (day === dayKey(now - 24 * 60 * MINUTE_MS)) return 'Ayer';
	return DAY.format(new Date(iso));
}

/** The time of today's messages and the day of the rest. */
export const formatChatMoment = (iso: string, now: number): string =>
	dayKey(iso) === dayKey(now) ? formatClock(iso) : SHORT_DAY.format(new Date(iso));

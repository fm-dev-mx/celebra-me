import { z } from 'zod';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';

/** What the WhatsApp inbox screen shows. Safe for the browser: no Meta ids and no storage keys. */

export const INBOX_PAGE = '/dashboard/whatsapp';
export const REPLY_MAX_LENGTH = 4096;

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
}

export interface InboxChatPage {
	chats: InboxChat[];
	nextCursor: string | null;
}

export type InboxDelivery = 'sent' | 'delivered' | 'read' | 'failed' | 'unconfirmed';

export interface InboxMessage {
	id: string;
	isMine: boolean;
	sentAt: string;
	/** When it was stored, which is what «read up to here» compares. */
	storedAt: string;
	text: string | null;
	media: 'photo' | 'audio' | null;
	/** Names what the inbox cannot show, such as a video. */
	note: string | null;
	mapHref: string | null;
	/** Only for the messages Celebra-me sent. */
	delivery: InboxDelivery | null;
	failure: string | null;
}

export interface InboxThread {
	chat: InboxChat;
	/** The newest first. */
	messages: InboxMessage[];
	nextCursor: string | null;
}

export type InboxReplyResult =
	{ outcome: 'sent' | 'unconfirmed' } | { outcome: 'failed' | 'closed'; message: string };

export const InboxReplySchema = z.object({
	chatId: z.uuid(),
	text: z.string().trim().min(1).max(REPLY_MAX_LENGTH),
	/** The same for every attempt to send one reply, so it is sent once. */
	requestId: z.uuid(),
});
export type InboxReplyInput = z.infer<typeof InboxReplySchema>;

export const InboxReadSchema = z.object({
	chatId: z.uuid(),
	through: z.iso.datetime({ offset: true }),
});
export const InboxClientSchema = z.object({ chatId: z.uuid() });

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

/** Time left to reply, or null when WhatsApp no longer accepts a free reply. */
export function replyTimeLeft(
	replyUntil: string | null,
	now: number,
): { label: string; isShort: boolean } | null {
	const left = replyUntil ? Date.parse(replyUntil) - now : 0;
	if (!(left > 0)) return null;
	const minutes = Math.floor(left / MINUTE_MS);
	const hours = Math.floor(minutes / 60);
	const parts = [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`].filter(Boolean);
	return { label: parts.join(' ') || 'menos de 1 min', isShort: hours < 2 };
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

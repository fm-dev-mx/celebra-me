/** Which chats to answer today, in what order and with what text. Pure and client-safe. */
import { z } from 'zod';
import type {
	ConversationChannel,
	ConversationTopic,
	LeadConversation,
} from '@/lib/commercial/chats/conversation';
import type { DirectoryLead, DirectoryOrder } from '@/lib/commercial/client-directory';
import { daysUntil } from '@/lib/commercial/order-follow-up';
import { formatMxn } from '@/lib/shared/dashboard-format';
import { commercialDate } from '@/lib/tracking/commercial-period';

export const CHAT_FOLLOWUP_ACTION = 'chat_followup_prepared';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const SOON_DAYS = 7;

/** Meta closes the free window of Messenger and Instagram 24 hours after the customer writes. */
const SOCIAL_FOLLOWUP_MS = 20 * HOUR_MS;
const SOCIAL_WINDOW_MS = DAY_MS;

/** The most follow-ups one chat gets, whatever happens later. */
const MAX_FOLLOWUPS: Record<ConversationChannel, number> = {
	whatsapp: 2,
	messenger: 1,
	instagram: 1,
};

export const FOLLOWUP_STEPS = ['first', 'second'] as const;
export type FollowupStep = (typeof FOLLOWUP_STEPS)[number];

/** Why a chat is waiting. */
export type ChatPending = 'handoff' | 'customer_last' | 'followup';

/** A follow-up already prepared, as the audit log tells it. */
export interface PreparedFollowup {
	conversationId: string;
	step: FollowupStep;
	at: string;
}

export interface ChatCandidate {
	conversation: LeadConversation;
	lead: Pick<DirectoryLead, 'id' | 'stage' | 'isPastSale' | 'eventDate'>;
	/** Every order of the same person. */
	orders: Pick<
		DirectoryOrder,
		'leadId' | 'status' | 'eventDate' | 'createdAt' | 'soldAt' | 'isPastSale'
	>[];
	followups: PreparedFollowup[];
}

export interface ChatQueueItem {
	conversationId: string;
	leadId: string;
	leadCode: string;
	name: string | null;
	channel: ConversationChannel;
	pending: ChatPending;
	eventSoon: boolean;
	eventDate: string | null;
	/** Since when it waits: the handoff, or the last message of the customer. */
	waitingSince: string;
	/** Null when it is an answer and not a follow-up. */
	step: FollowupStep | null;
	topics: ConversationTopic[];
	/** Permission to contact and, in WhatsApp, a phone that can be opened. */
	canContact: boolean;
	/** The draft to edit before opening the chat. */
	message: string;
}

export const ChatQueueActionSchema = z.discriminatedUnion('action', [
	z.strictObject({
		action: z.literal('prepare'),
		conversationId: z.uuid(),
		step: z.enum(FOLLOWUP_STEPS).nullable(),
	}),
	z.strictObject({ action: z.literal('answered'), conversationId: z.uuid() }),
	z.strictObject({ action: z.literal('customer_replied'), conversationId: z.uuid() }),
]);
export type ChatQueueAction = z.output<typeof ChatQueueActionSchema>;

const ACTIVE_ORDERS: DirectoryOrder['status'][] = ['confirmed', 'deposit_paid', 'paid'];

/** An order of this lead, or one the same person made after starting this chat. */
function ordersOfChat({ conversation, lead, orders }: ChatCandidate) {
	const start = Date.parse(conversation.firstMessageAt);
	return orders.filter(
		(order) =>
			order.leadId === lead.id ||
			(!order.isPastSale && Date.parse(order.soldAt ?? order.createdAt) >= start),
	);
}

/** Lost, paid, or with an open quote, which «Cotizaciones sin respuesta» already lists. */
function isClosed(candidate: ChatCandidate, today: string): boolean {
	const { lead } = candidate;
	if (lead.stage === 'lost' || lead.stage === 'paid_delivered' || lead.isPastSale) return true;
	const orders = ordersOfChat(candidate);
	return orders.some(
		(order) =>
			order.status === 'paid' ||
			(order.status === 'quoted' &&
				!(order.eventDate && daysUntil(order.eventDate, today) < 0) &&
				// Whoever accepted a later order has already answered the quote.
				!orders.some(
					(other) =>
						ACTIVE_ORDERS.includes(other.status) &&
						Date.parse(other.soldAt ?? other.createdAt) >= Date.parse(order.createdAt),
				)),
	);
}

/**
 * Has the business already written at the time of a step? The first answer to a handoff is an
 * answer, however late, so it does not use up a WhatsApp follow-up.
 */
function isCovered({ conversation }: ChatCandidate, from: number): boolean {
	const { channel, lastMessageAt, handoffReplyAt } = conversation;
	const isLateAnswer =
		channel === 'whatsapp' &&
		handoffReplyAt !== null &&
		Date.parse(handoffReplyAt) === Date.parse(lastMessageAt);
	return !isLateAnswer && Date.parse(lastMessageAt) >= from;
}

/** The follow-up to send now, if any. It only applies while the customer has not answered. */
export function followupDue(candidate: ChatCandidate, now: Date): FollowupStep | null {
	const { conversation, followups, lead } = candidate;
	const { channel, lastCustomerMessageAt, lastSender } = conversation;
	if (lastSender !== 'business' || !lastCustomerMessageAt) return null;
	if (followups.length >= MAX_FOLLOWUPS[channel]) return null;
	const asked = Date.parse(lastCustomerMessageAt);
	// The customer answered a follow-up: the rest are cancelled.
	if (followups.some(({ at }) => Date.parse(at) < asked)) return null;
	if (lead.eventDate && daysUntil(lead.eventDate, commercialDate(now)) < 0) return null;
	if (ordersOfChat(candidate).some(({ status }) => ACTIVE_ORDERS.includes(status))) return null;

	const elapsed = now.getTime() - asked;
	if (channel !== 'whatsapp') {
		const open = elapsed >= SOCIAL_FOLLOWUP_MS && elapsed < SOCIAL_WINDOW_MS;
		return open && !isCovered(candidate, asked + SOCIAL_FOLLOWUP_MS) ? 'first' : null;
	}
	const step = elapsed >= 3 * DAY_MS ? 'second' : elapsed >= DAY_MS ? 'first' : null;
	if (!step || followups.some((done) => done.step === step)) return null;
	if (isCovered(candidate, asked + (step === 'second' ? 3 : 1) * DAY_MS)) return null;
	// Never two messages in a row: a day passes after a late answer or the first follow-up.
	const written = [
		...followups.map(({ at }) => Date.parse(at)),
		...(Date.parse(conversation.lastMessageAt) >= asked + DAY_MS
			? [Date.parse(conversation.lastMessageAt)]
			: []),
	];
	return written.every((at) => now.getTime() - at >= DAY_MS) ? step : null;
}

/** Whoever waits for an answer comes before a follow-up. Null when nothing is pending. */
export function chatPending(
	candidate: ChatCandidate,
	now: Date,
): { pending: ChatPending; step: FollowupStep | null; waitingSince: string } | null {
	const { handoffAt, handoffReplyAt, lastSender, lastMessageAt, lastCustomerMessageAt } =
		candidate.conversation;
	if (isClosed(candidate, commercialDate(now))) return null;
	if (handoffAt && !handoffReplyAt)
		return { pending: 'handoff', step: null, waitingSince: handoffAt };
	if (lastSender === 'customer')
		return { pending: 'customer_last', step: null, waitingSince: lastMessageAt };
	const step = followupDue(candidate, now);
	return step && { pending: 'followup', step, waitingSince: lastCustomerMessageAt! };
}

/** The date in the lead decides; without one, what the chat said counts for its seven days. */
export function hasEventSoon({ conversation, lead }: ChatCandidate, now: Date): boolean {
	if (lead.eventDate) {
		const days = daysUntil(lead.eventDate, commercialDate(now));
		return days >= 0 && days <= SOON_DAYS;
	}
	const said = Date.parse(conversation.lastCustomerMessageAt ?? conversation.lastMessageAt);
	return conversation.topics.includes('event_soon') && now.getTime() - said <= SOON_DAYS * DAY_MS;
}

const FOLLOWUP_TEXTS: Record<FollowupStep, string> = {
	first: 'Hola, ¿pudiste ver la demo? Si me dices qué colores o estilo te gustan, te busco la opción que más se parezca.',
	second: 'Hola, tengo otras demos que te pueden gustar. ¿Buscas algo sencillo, elegante o temático?',
};
const ANSWER_TEXT = 'Hola, gracias por tu mensaje.';

export function chatMessage(
	step: FollowupStep | null,
	topics: ConversationTopic[],
	price: number,
): string {
	const text = step ? FOLLOWUP_TEXTS[step] : ANSWER_TEXT;
	return topics.includes('price')
		? `${text} La Invitación Completa cuesta ${formatMxn(price)} MXN, sin anticipo.`
		: text;
}

const RANK: Record<ChatPending, number> = { handoff: 1, customer_last: 2, followup: 3 };

/** Events within the week, then handoffs, then whoever wrote last, then follow-ups; oldest first. */
export function compareQueue(a: ChatQueueItem, b: ChatQueueItem): number {
	const rank = (item: ChatQueueItem) => (item.eventSoon ? 0 : RANK[item.pending]);
	return rank(a) - rank(b) || Date.parse(a.waitingSince) - Date.parse(b.waitingSince);
}

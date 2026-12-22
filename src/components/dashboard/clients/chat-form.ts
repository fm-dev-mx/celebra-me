/** The form of a chat: what is typed, how a summary fills it in and what can be saved from it. */
import {
	conversationIssues,
	type ConversationChannel,
	type ConversationSender,
	type ConversationSummary,
	type ConversationTopic,
} from '@/lib/commercial/chats/conversation';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

/** Dates are the text of a date and time field, in business time; empty when unknown. */
export interface ChatDraft {
	firstMessageAt: string;
	lastMessageAt: string;
	lastSender: ConversationSender | '';
	lastCustomerMessageAt: string;
	handoffAt: string;
	handoffReplyAt: string;
	topics: ConversationTopic[];
}

export const EMPTY_CHAT_DRAFT: ChatDraft = {
	firstMessageAt: '',
	lastMessageAt: '',
	lastSender: '',
	lastCustomerMessageAt: '',
	handoffAt: '',
	handoffReplyAt: '',
	topics: [],
};

export type ChatErrors = Partial<Record<keyof ChatDraft, string>>;

const toField = (instant: string | null) =>
	instant ? formatInTimeZone(instant, COMMERCIAL_TIME_ZONE, "yyyy-MM-dd'T'HH:mm") : '';
const toInstant = (field: string) =>
	field ? fromZonedTime(field, COMMERCIAL_TIME_ZONE).toISOString() : null;

export function draftFromSummary(summary: ConversationSummary): ChatDraft {
	return {
		firstMessageAt: toField(summary.firstMessageAt),
		lastMessageAt: toField(summary.lastMessageAt),
		lastSender: summary.lastSender,
		lastCustomerMessageAt: toField(summary.lastCustomerMessageAt),
		handoffAt: toField(summary.handoffAt),
		handoffReplyAt: toField(summary.handoffReplyAt),
		topics: summary.topics,
	};
}

export function summaryFromDraft(
	draft: ChatDraft,
	channel: ConversationChannel,
	now: Date = new Date(),
): { summary: ConversationSummary } | { errors: ChatErrors } {
	const firstMessageAt = toInstant(draft.firstMessageAt);
	const lastMessageAt = toInstant(draft.lastMessageAt);
	if (!firstMessageAt || !lastMessageAt || !draft.lastSender) {
		const errors: ChatErrors = {};
		if (!firstMessageAt) errors.firstMessageAt = 'Escriba la fecha y la hora.';
		if (!lastMessageAt) errors.lastMessageAt = 'Escriba la fecha y la hora.';
		if (!draft.lastSender) errors.lastSender = 'Elija quién escribió al último.';
		return { errors };
	}
	const summary: ConversationSummary = {
		channel,
		firstMessageAt,
		lastMessageAt,
		lastSender: draft.lastSender,
		lastCustomerMessageAt:
			draft.lastSender === 'customer'
				? lastMessageAt
				: toInstant(draft.lastCustomerMessageAt),
		handoffAt: toInstant(draft.handoffAt),
		handoffReplyAt: toInstant(draft.handoffReplyAt),
		topics: draft.topics,
	};
	const issues = conversationIssues(summary, now);
	return issues.length > 0 ? { errors: Object.fromEntries(issues) as ChatErrors } : { summary };
}

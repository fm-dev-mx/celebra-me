/** Chat summaries of the leads. Server-only. The table has no room for the text of a message. */
import type {
	ConversationChannel,
	ConversationSender,
	ConversationTopic,
	LeadConversation,
	LeadConversationInput,
} from '@/lib/commercial/chats/conversation';
import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';

export const LEAD_CONVERSATION_COLUMNS =
	'id,lead_id,channel,first_message_at,last_message_at,last_sender,last_customer_message_at,handoff_at,handoff_reply_at,topics,captured_at';

export interface LeadConversationRow {
	id: string;
	lead_id: string;
	channel: ConversationChannel;
	first_message_at: string;
	last_message_at: string;
	last_sender: ConversationSender;
	last_customer_message_at: string | null;
	handoff_at: string | null;
	handoff_reply_at: string | null;
	topics: ConversationTopic[];
	captured_at: string;
}

export function toLeadConversation(row: LeadConversationRow): LeadConversation {
	return {
		id: row.id,
		leadId: row.lead_id,
		channel: row.channel,
		firstMessageAt: row.first_message_at,
		lastMessageAt: row.last_message_at,
		lastSender: row.last_sender,
		lastCustomerMessageAt: row.last_customer_message_at,
		handoffAt: row.handoff_at,
		handoffReplyAt: row.handoff_reply_at,
		topics: row.topics,
		capturedAt: row.captured_at,
	};
}

/** Chats of these leads, the latest first. */
export async function listLeadConversations(leadIds: string[]): Promise<LeadConversation[]> {
	if (leadIds.length === 0) return [];
	const rows = await supabaseRestRequest<LeadConversationRow[]>({
		pathWithQuery: `lead_conversations?lead_id=in.(${leadIds.map(encodeURIComponent).join(',')})&select=${LEAD_CONVERSATION_COLUMNS}&order=last_message_at.desc`,
		method: 'GET',
		useServiceRole: true,
	});
	return rows.map(toLeadConversation);
}

/** One row per lead and channel: importing the same chat again replaces its summary. */
export async function saveLeadConversation(
	input: LeadConversationInput,
	now: Date = new Date(),
): Promise<LeadConversation> {
	const leads = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `leads?id=eq.${encodeURIComponent(input.leadId)}&select=id&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (leads.length === 0) throw new ApiError(404, 'not_found', 'No se encontró la ficha.');
	const rows = await supabaseRestRequest<LeadConversationRow[]>({
		pathWithQuery: `lead_conversations?on_conflict=lead_id,channel&select=${LEAD_CONVERSATION_COLUMNS}`,
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=merge-duplicates,return=representation',
		body: {
			lead_id: input.leadId,
			channel: input.channel,
			first_message_at: input.firstMessageAt,
			last_message_at: input.lastMessageAt,
			last_sender: input.lastSender,
			last_customer_message_at: input.lastCustomerMessageAt,
			handoff_at: input.handoffAt,
			handoff_reply_at: input.handoffReplyAt,
			topics: input.topics,
			captured_at: now.toISOString(),
		},
	});
	if (rows.length === 0) throw new Error('The chat summary was not stored.');
	return toLeadConversation(rows[0]);
}

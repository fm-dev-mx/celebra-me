/** Reads the chats to answer and records what was done with each. Server-only; it sends nothing. */
import { getActiveCampaign, getPackagePrice } from '@/data/promo-campaign.data';
import {
	CHAT_FOLLOWUP_ACTION,
	chatMessage,
	chatPending,
	compareQueue,
	hasEventSoon,
	type ChatCandidate,
	type ChatQueueAction,
	type ChatQueueItem,
	type FollowupStep,
	type PreparedFollowup,
} from '@/lib/commercial/chats/chat-queue';
import {
	LEAD_CONVERSATION_COLUMNS,
	toLeadConversation,
	type LeadConversationRow,
} from '@/lib/commercial/chats/lead-conversations.service';
import type { LeadConversation } from '@/lib/commercial/chats/conversation';
import { loadClientDirectory } from '@/lib/commercial/client-directory.service';
import { getUsableWhatsAppE164 } from '@/lib/commercial/phone';
import { buildQuoteReminderAuditId } from '@/lib/commercial/quote-reminders.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { loadCommercialRows } from '@/lib/tracking/commercial-pagination.server';

type ConversationRow = LeadConversationRow & { leads: { consent_contact: boolean } | null };

interface FollowupRow {
	id: string;
	created_at: string;
	new_data: { conversation_id?: string; step?: FollowupStep | null } | null;
}

interface QueueEntry {
	item: ChatQueueItem;
	conversation: LeadConversation;
	whatsapp: string | null;
}

const STALE = 'Este chat ya cambió. Actualice la lista.';

async function loadFollowups(): Promise<Map<string, PreparedFollowup[]>> {
	const rows = await loadCommercialRows<FollowupRow>(
		`audit_logs?target_table=eq.leads&action=eq.${CHAT_FOLLOWUP_ACTION}&select=id,created_at,new_data`,
	);
	const found = new Map<string, PreparedFollowup[]>();
	for (const { created_at: at, new_data: data } of rows) {
		// An answer is recorded with the same action, and it is not a follow-up.
		if (!data?.conversation_id || !data.step) continue;
		const followup = { conversationId: data.conversation_id, step: data.step, at };
		found.set(data.conversation_id, [...(found.get(data.conversation_id) ?? []), followup]);
	}
	return found;
}

async function loadQueue(now: Date): Promise<QueueEntry[]> {
	const [rows, followups, clients] = await Promise.all([
		loadCommercialRows<ConversationRow>(
			`lead_conversations?select=${LEAD_CONVERSATION_COLUMNS},leads(consent_contact)`,
		),
		loadFollowups(),
		loadClientDirectory(now),
	]);
	const clientOfLead = new Map(
		clients.flatMap((client) => client.leads.map((lead) => [lead.id, { client, lead }])),
	);
	const price = getPackagePrice('completa', getActiveCampaign(now));
	return rows
		.flatMap((row): QueueEntry[] => {
			// A test record is not in the directory.
			const owner = clientOfLead.get(row.lead_id);
			if (!owner) return [];
			const { client, lead } = owner;
			const conversation = toLeadConversation(row);
			const candidate: ChatCandidate = {
				conversation,
				lead,
				orders: client.orders.map(({ order }) => order),
				followups: followups.get(row.id) ?? [],
			};
			const waiting = chatPending(candidate, now);
			if (!waiting) return [];
			const whatsapp =
				conversation.channel === 'whatsapp'
					? getUsableWhatsAppE164(lead.phoneE164, lead.phone)
					: null;
			const item: ChatQueueItem = {
				conversationId: conversation.id,
				leadId: lead.id,
				leadCode: lead.leadCode,
				name: client.summary.name,
				channel: conversation.channel,
				...waiting,
				eventSoon: hasEventSoon(candidate, now),
				eventDate: lead.eventDate,
				topics: conversation.topics,
				canContact:
					row.leads?.consent_contact === true &&
					(conversation.channel !== 'whatsapp' || Boolean(whatsapp)),
				message: chatMessage(waiting.step, conversation.topics, price),
			};
			return [{ item, conversation, whatsapp: whatsapp ?? null }];
		})
		.sort((a, b) => compareQueue(a.item, b.item));
}

export async function loadChatQueue(now: Date = new Date()): Promise<ChatQueueItem[]> {
	return (await loadQueue(now)).map(({ item }) => item);
}

/** False when the same step was already recorded, which happens with two clicks at once. */
async function recordContact(
	{ item, conversation }: QueueEntry,
	actorId: string,
	alreadySent: boolean,
): Promise<boolean> {
	// One record per step, or per message answered, however many times it is opened.
	const key = `chat-followup:${conversation.id}:${item.step ?? `answer:${item.waitingSince}`}`;
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: 'audit_logs?on_conflict=id&select=id',
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=ignore-duplicates,return=representation',
		body: {
			id: await buildQuoteReminderAuditId(key),
			actor_id: actorId,
			action: CHAT_FOLLOWUP_ACTION,
			target_table: 'leads',
			target_id: item.leadId,
			new_data: {
				lead_code: item.leadCode,
				conversation_id: conversation.id,
				channel: conversation.channel,
				step: item.step,
				already_sent: alreadySent,
				idempotency_key: key,
			},
		},
	});
	return rows.length > 0;
}

/** Saves the new last message, unless the chat changed since it was read. */
async function saveLastMessage(
	{ conversation }: QueueEntry,
	sender: LeadConversation['lastSender'],
	now: Date,
): Promise<void> {
	// The clock of the phone may be ahead, and the last message cannot go back.
	const at = new Date(
		Math.max(now.getTime(), Date.parse(conversation.lastMessageAt)),
	).toISOString();
	const isHandoffReply =
		sender === 'business' && conversation.handoffAt && !conversation.handoffReplyAt;
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `lead_conversations?id=eq.${encodeURIComponent(conversation.id)}&last_message_at=eq.${encodeURIComponent(conversation.lastMessageAt)}&select=id`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body: {
			last_message_at: at,
			last_sender: sender,
			...(sender === 'customer' && { last_customer_message_at: at }),
			...(isHandoffReply && { handoff_reply_at: at }),
		},
	});
	if (rows.length === 0) throw new ApiError(409, 'conflict', STALE);
}

/** `whatsappUrl` has no text: the draft is edited in the browser and is never sent here. */
export async function applyChatQueueAction(
	input: ChatQueueAction,
	actorId: string,
	now: Date = new Date(),
): Promise<{ whatsappUrl: string | null }> {
	const entry = (await loadQueue(now)).find(
		({ item }) => item.conversationId === input.conversationId,
	);
	if (!entry) throw new ApiError(409, 'conflict', STALE);

	if (input.action === 'prepare') {
		if (entry.item.step !== input.step) throw new ApiError(409, 'conflict', STALE);
		if (!entry.item.canContact)
			throw new ApiError(
				400,
				'bad_request',
				'Se requiere permiso de contacto y un teléfono con código de país.',
			);
		// A durable record comes before the draft, and never claims that it was sent.
		const isNew = await recordContact(entry, actorId, false);
		if (!isNew && entry.item.step)
			throw new ApiError(409, 'conflict', 'El seguimiento ya fue preparado.');
		return { whatsappUrl: entry.whatsapp && `https://wa.me/${entry.whatsapp}` };
	}

	if (input.action === 'answered') {
		if (entry.item.step) await recordContact(entry, actorId, true);
		await saveLastMessage(entry, 'business', now);
	} else await saveLastMessage(entry, 'customer', now);
	return { whatsappUrl: null };
}

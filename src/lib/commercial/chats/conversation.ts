/** What a chat leaves in the CRM: dates, times and topics. Client-safe; never the messages. */
import { z } from 'zod';

export const CONVERSATION_CHANNELS = ['whatsapp', 'messenger', 'instagram'] as const;
export type ConversationChannel = (typeof CONVERSATION_CHANNELS)[number];

export const CONVERSATION_CHANNEL_LABELS: Record<ConversationChannel, string> = {
	whatsapp: 'WhatsApp',
	messenger: 'Messenger',
	instagram: 'Instagram',
};

export const CONVERSATION_SENDERS = ['customer', 'business'] as const;
export type ConversationSender = (typeof CONVERSATION_SENDERS)[number];

export const CONVERSATION_SENDER_LABELS: Record<ConversationSender, string> = {
	customer: 'El cliente',
	business: 'Celebra-me',
};

export const CONVERSATION_TOPICS = [
	'price',
	'style',
	'demos',
	'demo_not_opening',
	'delivery_time',
	'audio',
	'referral',
	'event_soon',
	'event_without_demo',
] as const;
export type ConversationTopic = (typeof CONVERSATION_TOPICS)[number];

export const CONVERSATION_TOPIC_LABELS: Record<ConversationTopic, string> = {
	price: 'Precio',
	style: 'Estilo o colores',
	demos: 'Demos',
	demo_not_opening: 'Demo que no abre',
	delivery_time: 'Tiempo de entrega',
	audio: 'Mandó audio',
	referral: 'Llegó por recomendación',
	event_soon: 'Evento en 7 días o menos',
	event_without_demo: 'Evento sin demo propia',
};

/** Instants are ISO texts; every one but the first two may be unknown. */
export interface ConversationSummary {
	channel: ConversationChannel;
	firstMessageAt: string;
	lastMessageAt: string;
	lastSender: ConversationSender;
	lastCustomerMessageAt: string | null;
	handoffAt: string | null;
	handoffReplyAt: string | null;
	topics: ConversationTopic[];
}

export interface LeadConversation extends ConversationSummary {
	id: string;
	leadId: string;
	capturedAt: string;
}

/** The clock of the phone and the server may differ by a few minutes. */
const CLOCK_SLACK_MS = 10 * 60_000;

const instant = z.iso.datetime({ offset: true, message: 'Fecha inválida.' });

type SummaryIssue = [path: keyof ConversationSummary, message: string];

/** Why the dates of a summary contradict each other. The database holds the same rules. */
export function conversationIssues(summary: ConversationSummary, now: Date): SummaryIssue[] {
	const issues: SummaryIssue[] = [];
	const at = (value: string | null) => (value === null ? null : Date.parse(value));
	const first = Date.parse(summary.firstMessageAt);
	const last = Date.parse(summary.lastMessageAt);
	const customer = at(summary.lastCustomerMessageAt);
	const handoff = at(summary.handoffAt);
	const reply = at(summary.handoffReplyAt);
	const inside = (value: number, from = first) => value >= from && value <= last;

	if (last < first)
		issues.push(['lastMessageAt', 'El último mensaje no puede ser antes del primero.']);
	if (last > now.getTime() + CLOCK_SLACK_MS)
		issues.push(['lastMessageAt', 'El último mensaje no puede estar en el futuro.']);
	if (summary.lastSender === 'customer' ? customer !== last : customer && !inside(customer))
		issues.push([
			'lastCustomerMessageAt',
			'El último mensaje del cliente debe quedar entre el primero y el último.',
		]);
	if (handoff !== null && !inside(handoff))
		issues.push(['handoffAt', 'El pase a asesor debe quedar entre el primero y el último.']);
	if (reply !== null && (handoff === null || !inside(reply, handoff)))
		issues.push([
			'handoffReplyAt',
			'La respuesta debe quedar entre el pase a asesor y el último mensaje.',
		]);
	return issues;
}

/** Strict: a request that carries anything else, such as the text of a message, is refused. */
export const LeadConversationSchema = z
	.strictObject({
		leadId: z.uuid(),
		channel: z.enum(CONVERSATION_CHANNELS),
		firstMessageAt: instant,
		lastMessageAt: instant,
		lastSender: z.enum(CONVERSATION_SENDERS),
		lastCustomerMessageAt: instant.nullable(),
		handoffAt: instant.nullable(),
		handoffReplyAt: instant.nullable(),
		topics: z
			.array(z.enum(CONVERSATION_TOPICS))
			.max(CONVERSATION_TOPICS.length)
			.transform((topics) => CONVERSATION_TOPICS.filter((topic) => topics.includes(topic))),
	})
	.superRefine((summary, context) => {
		for (const [path, message] of conversationIssues(summary, new Date()))
			context.addIssue({ code: 'custom', path: [path], message });
	});
export type LeadConversationInput = z.output<typeof LeadConversationSchema>;

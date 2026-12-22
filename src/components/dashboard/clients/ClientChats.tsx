import {
	CONVERSATION_CHANNEL_LABELS,
	CONVERSATION_SENDER_LABELS,
	CONVERSATION_TOPIC_LABELS,
	type LeadConversation,
} from '@/lib/commercial/chats/conversation';
import { formatDateTime } from '@/lib/tracking/commercial-period';

function handoffText({ handoffAt, handoffReplyAt }: LeadConversation): string {
	if (!handoffAt) return 'No pasó a asesor';
	const handoff = formatDateTime(handoffAt);
	return handoffReplyAt
		? `${handoff}; se contestó ${formatDateTime(handoffReplyAt)}`
		: `${handoff}; sin respuesta`;
}

/** What is kept of each chat of a client. The messages are only in the app where they were sent. */
export default function ClientChats({
	conversations,
}: {
	conversations: LeadConversation[] | null;
}) {
	if (!conversations)
		return <p className="clients__meta">No se pudieron cargar los chats de este cliente.</p>;
	if (conversations.length === 0)
		return (
			<p className="clients__meta">
				Sin chats registrados. Puede registrarlos en Herramientas.
			</p>
		);
	return conversations.map((chat) => (
		<dl
			key={chat.id}
			className="clients__facts"
			aria-label={`Chat de ${CONVERSATION_CHANNEL_LABELS[chat.channel]}`}
		>
			<div>
				<dt>Canal</dt>
				<dd>{CONVERSATION_CHANNEL_LABELS[chat.channel]}</dd>
			</div>
			<div>
				<dt>Primer mensaje</dt>
				<dd>{formatDateTime(chat.firstMessageAt)}</dd>
			</div>
			<div>
				<dt>Último mensaje</dt>
				<dd>
					{formatDateTime(chat.lastMessageAt)} ·{' '}
					{CONVERSATION_SENDER_LABELS[chat.lastSender]}
				</dd>
			</div>
			<div>
				<dt>Pase a asesor</dt>
				<dd>{handoffText(chat)}</dd>
			</div>
			<div>
				<dt>Temas</dt>
				<dd>
					{chat.topics.map((topic) => CONVERSATION_TOPIC_LABELS[topic]).join(', ') ||
						'Sin temas'}
				</dd>
			</div>
		</dl>
	));
}

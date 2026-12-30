import { AudioMessage, PhotoMessage } from '@/components/dashboard/whatsapp/MessageMedia';
import { DELIVERY_LABELS, formatClock, type InboxMessage } from '@/lib/whatsapp/inbox-view';

export default function ChatMessage({ message, name }: { message: InboxMessage; name: string }) {
	const { id, isMine, media, delivery } = message;
	const author = isMine ? 'Usted' : name;
	const clock = formatClock(message.sentAt);
	return (
		<li className="inbox__message" data-mine={isMine} data-message={id} tabIndex={-1}>
			<span className="sr-only">{author}:</span>
			{media === 'photo' && (
				<PhotoMessage messageId={id} label={`Foto de ${author}, ${clock}`} />
			)}
			{media === 'audio' && (
				<AudioMessage messageId={id} label={`audio de ${author}, ${clock}`} />
			)}
			{message.text && <p className="inbox__text">{message.text}</p>}
			{message.note && <p className="inbox__note">{message.note}</p>}
			{message.mapHref && (
				<a href={message.mapHref} target="_blank" rel="noopener noreferrer">
					Ver en el mapa
				</a>
			)}
			<p className="inbox__foot" data-delivery={delivery ?? undefined}>
				<time dateTime={message.sentAt}>{clock}</time>
				{delivery && ` · ${DELIVERY_LABELS[delivery]}`}
			</p>
			{message.failure && <p className="inbox__failure">{message.failure}</p>}
		</li>
	);
}

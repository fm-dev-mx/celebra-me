import { useState } from 'react';
import {
	AudioMessage,
	PhotoMessage,
	VideoMessage,
} from '@/components/dashboard/whatsapp/MessageMedia';
import {
	DELIVERY_LABELS,
	formatClock,
	type InboxMessage,
	type InboxQuote,
} from '@/lib/whatsapp/inbox-view';

/** The message this one answers. It leads to that message while the chat shows it. */
function MessageQuote({ quote, name }: { quote: InboxQuote; name: string }) {
	const [isAbove, setIsAbove] = useState(false);
	const content = (
		<>
			<span className="inbox__quote-author">
				{quote.messageId
					? `En respuesta a ${quote.isMine ? 'usted' : name}`
					: 'En respuesta a'}
			</span>
			<span className="inbox__quote-text">{quote.text}</span>
		</>
	);
	if (!quote.messageId) return <p className="inbox__quote">{content}</p>;

	function goToQuoted(from: HTMLElement) {
		const quoted = from
			.closest('.inbox__messages')
			?.querySelector<HTMLElement>(`[data-message="${CSS.escape(quote.messageId ?? '')}"]`);
		setIsAbove(!quoted);
		quoted?.scrollIntoView({ block: 'center' });
		quoted?.focus({ preventScroll: true });
	}

	return (
		<>
			<button
				type="button"
				className="inbox__quote"
				onClick={(event) => goToQuoted(event.currentTarget)}
			>
				{content}
			</button>
			<p role="status" className="inbox__hint">
				{isAbove && 'Ese mensaje está más arriba: use «Ver mensajes anteriores».'}
			</p>
		</>
	);
}

export default function ChatMessage({ message, name }: { message: InboxMessage; name: string }) {
	const { id, isMine, media, delivery } = message;
	const author = isMine ? 'Usted' : name;
	const clock = formatClock(message.sentAt);
	return (
		<li className="inbox__message" data-mine={isMine} data-message={id} tabIndex={-1}>
			<span className="sr-only">{author}:</span>
			{message.quote && <MessageQuote quote={message.quote} name={name} />}
			{media === 'photo' && (
				<PhotoMessage messageId={id} label={`Foto de ${author}, ${clock}`} />
			)}
			{media === 'audio' && (
				<AudioMessage messageId={id} label={`audio de ${author}, ${clock}`} />
			)}
			{media === 'video' && (
				<VideoMessage messageId={id} label={`video de ${author}, ${clock}`} />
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

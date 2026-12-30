import { useId, useState, type FormEvent, type KeyboardEvent } from 'react';
import { InboxApiError, messageOf, sendReply } from '@/components/dashboard/whatsapp/inbox-api';
import ReplyTime from '@/components/dashboard/whatsapp/ReplyTime';
import { REPLY_MAX_LENGTH, replyTimeLeft, type InboxChat } from '@/lib/whatsapp/inbox-view';

/** What was written and not sent. The id stays while it is unknown whether the text went out. */
export interface ReplyDraft {
	text: string;
	requestId: string | null;
}

interface Props {
	chat: InboxChat;
	now: number;
	draft: ReplyDraft | undefined;
	/** Kept outside, so a draft survives opening another chat. */
	onDraft: (chatId: string, draft: ReplyDraft) => void;
	onSent: () => void;
}

const EMPTY: ReplyDraft = { text: '', requestId: null };
const MAYBE_SENT =
	'No se supo si el mensaje salió. Puede enviarlo otra vez: la persona no lo recibirá doble.';
const UNCONFIRMED =
	'WhatsApp no confirmó el envío. Pregúntele a la persona si le llegó antes de escribirlo de nuevo.';

/** Only an answer that rejects the request says that this attempt sent nothing; a 408 is no answer. */
const wasRejected = (error: unknown) =>
	error instanceof InboxApiError &&
	error.status >= 400 &&
	error.status < 500 &&
	error.status !== 408;

function lockedReason(chat: InboxChat): string {
	if (!chat.replyUntil)
		return `${chat.name} todavía no ha escrito. WhatsApp solo deja contestar a quien escribe primero.`;
	return `Pasaron más de 24 horas desde el último mensaje de ${chat.name}. Podrá contestar cuando vuelva a escribir.`;
}

export default function ReplyBox({ chat, now, draft = EMPTY, onDraft, onSent }: Props) {
	const id = useId();
	const [{ text, requestId }, setDraft] = useState(draft);
	const [isSending, setIsSending] = useState(false);
	const [result, setResult] = useState<{ text: string; isError: boolean } | null>(null);
	const isLocked = !replyTimeLeft(chat.replyUntil, now);

	function change(next: ReplyDraft) {
		setDraft(next);
		onDraft(chat.id, next);
	}

	async function submit(event?: FormEvent) {
		event?.preventDefault();
		if (isSending || isLocked) return;
		if (!text.trim()) return setResult({ text: 'Escriba un mensaje.', isError: true });

		const attempt = { text, requestId: requestId ?? crypto.randomUUID() };
		change(attempt);
		setIsSending(true);
		setResult(null);
		try {
			const answer = await sendReply({ chatId: chat.id, ...attempt });
			if ('message' in answer) {
				change({ text, requestId: null });
				setResult({ text: `No se envió. ${answer.message}`, isError: true });
			} else {
				const isSent = answer.outcome === 'sent';
				change(EMPTY);
				setResult({ text: isSent ? 'Mensaje enviado.' : UNCONFIRMED, isError: !isSent });
			}
			onSent();
		} catch (error) {
			const notices: string[] = [];
			if (wasRejected(error)) {
				notices.push(messageOf(error, 'No se envió. Intente de nuevo.'));
				// Back to the id it had: the one of an earlier attempt that may have gone out.
				change({ text, requestId });
			}
			if (requestId || !wasRejected(error)) notices.push(MAYBE_SENT);
			setResult({ text: notices.join(' '), isError: true });
		} finally {
			setIsSending(false);
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		void submit();
	}

	return (
		<form className="inbox__reply" onSubmit={(event) => void submit(event)}>
			<div className="inbox__reply-top">
				<label htmlFor={id}>Su respuesta</label>
				<ReplyTime replyUntil={chat.replyUntil} now={now} />
			</div>
			{isLocked && (
				<p className="inbox__locked" id={`${id}-locked`}>
					{lockedReason(chat)}
				</p>
			)}
			<textarea
				id={id}
				rows={2}
				maxLength={REPLY_MAX_LENGTH}
				value={text}
				readOnly={isLocked || isSending}
				aria-describedby={isLocked ? `${id}-locked` : `${id}-result`}
				onChange={(event) => {
					setResult(null);
					change({ text: event.target.value, requestId: null });
				}}
				onKeyDown={onKeyDown}
			/>
			<div className="inbox__reply-bottom">
				<p
					id={`${id}-result`}
					role={result?.isError ? 'alert' : 'status'}
					className={result?.isError ? 'inbox__failure' : 'inbox__hint'}
				>
					{result?.text}
				</p>
				<button
					type="submit"
					className="btn-primary"
					aria-disabled={isSending}
					disabled={isLocked}
				>
					{isSending ? 'Enviando…' : 'Enviar'}
				</button>
			</div>
		</form>
	);
}

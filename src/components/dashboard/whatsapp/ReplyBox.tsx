import {
	useId,
	useLayoutEffect,
	useRef,
	useState,
	type FormEvent,
	type KeyboardEvent,
} from 'react';
import { InboxApiError, messageOf, sendReply } from '@/components/dashboard/whatsapp/inbox-api';
import { SendIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import ReadyReplies from '@/components/dashboard/whatsapp/ReadyReplies';
import {
	REPLY_MAX_LENGTH,
	replyTimeLeft,
	type InboxChat,
	type ReadyReply,
} from '@/lib/whatsapp/inbox-view';

/** What was written and not sent. The id stays while it is unknown whether the text went out. */
export interface ReplyDraft {
	text: string;
	requestId: string | null;
}

/** With `replaces`, a late answer leaves alone whatever was written or sent after that attempt. */
export type SaveDraft = (chatId: string, draft: ReplyDraft, replaces?: ReplyDraft) => void;

interface Props {
	chat: InboxChat;
	now: number;
	draft: ReplyDraft | undefined;
	/** Kept outside, so a draft survives opening another chat. */
	onDraft: SaveDraft;
	onSent: () => void;
	readyReplies: readonly ReadyReply[];
}

const EMPTY: ReplyDraft = { text: '', requestId: null };
const MAYBE_SENT =
	'No se supo si el mensaje salió. Puede enviarlo otra vez: la persona no lo recibirá doble.';
const EARLIER_MAYBE_SENT =
	'Puede que el intento anterior sí haya llegado: compruébelo antes de escribirlo de nuevo.';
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

/** Shows the whole text where the browser cannot grow the field by itself. */
function useGrowingField(text: string) {
	const field = useRef<HTMLTextAreaElement>(null);
	useLayoutEffect(() => {
		const element = field.current;
		if (!element || 'fieldSizing' in document.documentElement.style) return;
		element.style.height = 'auto';
		element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
	}, [text]);
	return field;
}

export default function ReplyBox(props: Props) {
	const { chat, now, draft = EMPTY, onDraft, onSent } = props;
	const id = useId();
	const [{ text, requestId }, setDraft] = useState(draft);
	const field = useGrowingField(text);
	const [isSending, setIsSending] = useState(false);
	const [result, setResult] = useState<{ text: string; isError: boolean } | null>(null);
	const isLocked = !replyTimeLeft(chat.replyUntil, now);

	function change(next: ReplyDraft, replaces?: ReplyDraft) {
		setDraft(next);
		onDraft(chat.id, next, replaces);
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
				change({ text, requestId: null }, attempt);
				setResult({ text: `No se envió. ${answer.message}`, isError: true });
			} else {
				const isSent = answer.outcome === 'sent';
				change(EMPTY, attempt);
				setResult({ text: isSent ? 'Mensaje enviado.' : UNCONFIRMED, isError: !isSent });
			}
			onSent();
		} catch (error) {
			if (!wasRejected(error)) return setResult({ text: MAYBE_SENT, isError: true });
			// Back to the id it had: the one of an earlier attempt that may have gone out.
			change({ text, requestId }, attempt);
			const reason = messageOf(error, 'No se envió. Intente de nuevo.');
			setResult({
				text: requestId ? `${reason} ${EARLIER_MAYBE_SENT}` : reason,
				isError: true,
			});
		} finally {
			setIsSending(false);
		}
	}

	/** After what is already written, so one answer can carry the price and a demo. */
	function writeReady(reply: ReadyReply) {
		const written = text.trimEnd();
		const next = written ? `${written}\n\n${reply.text}` : reply.text;
		if (next.length > REPLY_MAX_LENGTH)
			return setResult({
				text: 'No cabe en un solo mensaje. Envíe primero lo que ya escribió.',
				isError: true,
			});
		setResult({ text: `Se escribió «${reply.label}». Revíselo y envíelo.`, isError: false });
		change({ text: next, requestId: null });
		field.current?.focus();
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
		event.preventDefault();
		void submit();
	}

	return (
		<form className="inbox__reply" onSubmit={(event) => void submit(event)}>
			{isLocked && (
				<p className="inbox__locked" id={`${id}-locked`}>
					{lockedReason(chat)}
				</p>
			)}
			{!isLocked && (
				<ReadyReplies
					replies={props.readyReplies}
					isDisabled={isSending}
					onPick={writeReady}
				/>
			)}
			<p
				id={`${id}-result`}
				role={result?.isError ? 'alert' : 'status'}
				className={result?.isError ? 'inbox__failure' : 'inbox__hint'}
			>
				{result?.text}
			</p>
			<label htmlFor={id} className="sr-only">
				Su respuesta
			</label>
			<div className="inbox__compose">
				<textarea
					ref={field}
					id={id}
					rows={1}
					placeholder={isLocked ? undefined : 'Escriba su respuesta'}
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
				<button
					type="submit"
					className="inbox__send"
					aria-disabled={isSending}
					disabled={isLocked}
				>
					<span className="sr-only">{isSending ? 'Enviando…' : 'Enviar'}</span>
					<SendIcon />
				</button>
			</div>
		</form>
	);
}

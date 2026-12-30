import type { ReadyReply } from '@/lib/whatsapp/inbox-view';

interface Props {
	replies: readonly ReadyReply[];
	isDisabled: boolean;
	onPick: (reply: ReadyReply) => void;
}

/** One tap writes a whole answer in the reply; the person reads it, changes it and sends it. */
export default function ReadyReplies({ replies, isDisabled, onPick }: Props) {
	if (!replies.length) return null;
	return (
		<div role="group" aria-label="Respuestas listas" className="inbox__ready">
			{replies.map((reply) => (
				<button
					key={reply.id}
					type="button"
					className="inbox__ready-reply"
					disabled={isDisabled}
					onClick={() => onPick(reply)}
				>
					{reply.label}
				</button>
			))}
		</div>
	);
}

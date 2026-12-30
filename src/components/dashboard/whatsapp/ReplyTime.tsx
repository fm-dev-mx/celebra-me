import { replyTimeLeft } from '@/lib/whatsapp/inbox-view';

/** The time left to reply for free, or that it ran out. */
export default function ReplyTime({ replyUntil, now }: { replyUntil: string | null; now: number }) {
	const left = replyTimeLeft(replyUntil, now);
	if (!left) return <span className="inbox__tag">Plazo vencido</span>;
	return (
		<span className="inbox__tag" data-tone={left.isShort ? 'warning' : 'success'}>
			Quedan {left.label}
		</span>
	);
}

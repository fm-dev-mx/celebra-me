import { PersonIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import { chatInitials, REPLY_WINDOW_HOURS, replyTimeLeft } from '@/lib/whatsapp/inbox-view';

interface Props {
	replyUntil: string | null;
	now: number;
}

interface TimeProps extends Props {
	/** Shows only the hours; a screen reader still hears the whole sentence. */
	isBrief?: boolean;
	/** An expired chat that waits for nothing does not need to say so on screen. */
	awaitsReply?: boolean;
}

/** The time left to reply for free, or that it ran out. */
export default function ReplyTime({ replyUntil, now, isBrief, awaitsReply }: TimeProps) {
	const left = replyTimeLeft(replyUntil, now);
	const whole = left ? `Quedan ${left.label}` : 'Plazo vencido';
	const tone = left?.isShort ? 'urgent' : left ? 'open' : 'closed';
	if (!isBrief)
		return (
			<span className="inbox__left" data-tone={tone}>
				{whole}
			</span>
		);
	return (
		<span className="inbox__left" data-tone={tone}>
			<span className="sr-only">{whole}</span>
			<span aria-hidden="true">{left?.shortLabel ?? (awaitsReply ? 'Vencido' : '')}</span>
		</span>
	);
}

/** The person inside a clock that empties during the 24 hours. The time is always written beside it. */
export function ReplyRing({ name, replyUntil, now }: Props & { name: string }) {
	const left = replyTimeLeft(replyUntil, now);
	return (
		<span className="inbox__ring" data-urgent={left?.isShort || undefined} aria-hidden="true">
			<svg viewBox="0 0 50 50">
				<circle cx="25" cy="25" r="23" />
				{left && (
					<circle
						className="inbox__ring-left"
						cx="25"
						cy="25"
						r="23"
						pathLength={REPLY_WINDOW_HOURS}
						strokeDasharray={`${left.hours} ${REPLY_WINDOW_HOURS}`}
					/>
				)}
			</svg>
			<span>{chatInitials(name) || <PersonIcon />}</span>
		</span>
	);
}

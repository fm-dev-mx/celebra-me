import { useId, useState } from 'react';
import { MoreIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import type { ReadyReply } from '@/lib/whatsapp/inbox-view';

interface Props {
	replies: readonly ReadyReply[];
	isDisabled: boolean;
	onPick: (reply: ReadyReply) => void;
}

const isDemo = ({ id }: ReadyReply) => id.startsWith('demo-');

const DEMO_PREFIX = 'Demo ';

const DemoLabel = ({ label }: { label: string }) => (
	<>
		<span className="sr-only">{DEMO_PREFIX}</span>
		<span className="inbox__demo-event">{label.replace(DEMO_PREFIX, '')}</span>
	</>
);

/** One tap writes a whole answer in the reply; the person reads it, changes it and sends it. */
export default function ReadyReplies({ replies, isDisabled, onPick }: Props) {
	const id = useId();
	const [showsDemos, setShowsDemos] = useState(false);
	if (!replies.length) return null;

	const demos = replies.filter(isDemo);
	const button = (reply: ReadyReply) => (
		<button
			key={reply.id}
			type="button"
			className="inbox__ready-reply"
			disabled={isDisabled}
			onClick={() => {
				setShowsDemos(false);
				onPick(reply);
			}}
		>
			{isDemo(reply) ? <DemoLabel label={reply.label} /> : reply.label}
		</button>
	);
	return (
		<div role="group" aria-label="Respuestas listas" className="inbox__ready">
			{replies.filter((reply) => !isDemo(reply)).map(button)}
			{demos.length > 0 && (
				<button
					type="button"
					className="inbox__ready-reply"
					aria-expanded={showsDemos}
					aria-controls={`${id}-demos`}
					disabled={isDisabled}
					onClick={() => setShowsDemos((shows) => !shows)}
				>
					Demos
					<MoreIcon />
				</button>
			)}
			<div id={`${id}-demos`} className="inbox__demos" hidden={!showsDemos}>
				{demos.map(button)}
			</div>
		</div>
	);
}

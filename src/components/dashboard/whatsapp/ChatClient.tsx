import { useEffect, useRef, useState } from 'react';
import { linkClient, messageOf } from '@/components/dashboard/whatsapp/inbox-api';
import { clientHref, newOrderHref } from '@/lib/commercial/client-view';
import type { InboxChat } from '@/lib/whatsapp/inbox-view';

interface Props {
	chat: InboxChat;
	onLinked: (clientKey: string) => void;
}

/** Opens the person of the chat in «Ventas», or creates the record when there is none. */
export default function ChatClient({ chat, onLinked }: Props) {
	const [phase, setPhase] = useState<'idle' | 'saving' | 'created'>('idle');
	const [error, setError] = useState<string | null>(null);
	const record = useRef<HTMLAnchorElement>(null);

	// The button that had the focus is gone once the record exists.
	useEffect(() => {
		if (phase === 'created' && chat.clientKey) record.current?.focus();
	}, [phase, chat.clientKey]);

	async function create() {
		if (phase === 'saving') return;
		setPhase('saving');
		setError(null);
		try {
			onLinked((await linkClient(chat.id)).clientKey);
			setPhase('created');
		} catch (reason) {
			setError(messageOf(reason, 'No se pudo crear la ficha. Intente de nuevo.'));
			setPhase('idle');
		}
	}

	return (
		<div className="inbox__client">
			{chat.clientKey ? (
				<>
					<a ref={record} className="btn-secondary" href={clientHref(chat.clientKey)}>
						Abrir la ficha
					</a>
					<a className="btn-secondary" href={newOrderHref(chat.clientKey)}>
						Crear pedido
					</a>
				</>
			) : (
				<button
					type="button"
					className="btn-secondary"
					aria-disabled={phase === 'saving'}
					onClick={() => void create()}
				>
					{phase === 'saving' ? 'Creando la ficha…' : 'Crear la ficha'}
				</button>
			)}
			<p role="status" className="sr-only">
				{phase === 'created' && 'La ficha está lista en Ventas.'}
			</p>
			{error && (
				<p className="inbox__failure" role="alert">
					{error}
				</p>
			)}
		</div>
	);
}

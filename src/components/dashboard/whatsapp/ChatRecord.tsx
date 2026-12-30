import { useEffect, useId, useRef, useState } from 'react';
import ClientTags, { eventLine } from '@/components/dashboard/clients/ClientTags';
import { fetchClient } from '@/components/dashboard/clients/clients-api';
import { linkClient, messageOf } from '@/components/dashboard/whatsapp/inbox-api';
import { clientHref, newOrderHref, type ClientDetail } from '@/lib/commercial/client-view';
import { formatMxn } from '@/lib/shared/dashboard-format';
import type { InboxChat } from '@/lib/whatsapp/inbox-view';

interface Props {
	chat: InboxChat;
	onLinked: (clientKey: string) => void;
}

type Loaded = { key: string; detail: ClientDetail | null };

/** Reads the record of «Ventas» again each time the chat points to another one. */
function useClientDetail(clientKey: string | null) {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		if (!clientKey) return;
		let isCurrent = true;
		fetchClient(clientKey).then(
			(detail) => isCurrent && setLoaded({ key: clientKey, detail }),
			() => isCurrent && setLoaded({ key: clientKey, detail: null }),
		);
		return () => {
			isCurrent = false;
		};
	}, [clientKey, attempt]);

	const current = loaded?.key === clientKey ? loaded : null;
	return {
		detail: current?.detail ?? null,
		hasFailed: current !== null && current.detail === null,
		retry: () => {
			setLoaded(null);
			setAttempt((count) => count + 1);
		},
	};
}

function OrderFacts({ detail }: { detail: ClientDetail }) {
	const order = detail.orders[0];
	if (!order) return <p className="inbox__hint">Aún no tiene pedido.</p>;
	return (
		<dl className="inbox__facts">
			<div>
				<dt>Pedido</dt>
				<dd>
					{order.orderNumber}
					{order.packageName && ` · ${order.packageName}`}
				</dd>
			</div>
			<div>
				<dt>Total</dt>
				<dd>{order.totalAmount > 0 ? formatMxn(order.totalAmount) : 'Desconocido'}</dd>
			</div>
			<div>
				<dt>Pagado</dt>
				<dd>{formatMxn(order.amountPaid)}</dd>
			</div>
			<div>
				<dt>Saldo</dt>
				<dd>{order.totalAmount > 0 ? formatMxn(order.balanceDue) : 'Desconocido'}</dd>
			</div>
		</dl>
	);
}

/** The person of the chat as «Ventas» knows them, beside the chat; or the way to create the record. */
/** No order yet, and the next step does not already lead to a new one. */
const lacksOrderAction = (detail: ClientDetail | null): boolean =>
	detail?.orders.length === 0 && detail.client.action?.kind !== 'register_order';

export default function ChatRecord({ chat, onLinked }: Props) {
	const id = useId();
	const { clientKey } = chat;
	const { detail, hasFailed, retry } = useClientDetail(clientKey);
	const [isOpen, setIsOpen] = useState(false);
	const [phase, setPhase] = useState<'idle' | 'saving' | 'created'>('idle');
	const [error, setError] = useState<string | null>(null);
	const record = useRef<HTMLAnchorElement>(null);

	// The button that had the focus is gone once the record exists.
	useEffect(() => {
		if (phase === 'created' && clientKey) record.current?.focus();
	}, [phase, clientKey]);

	async function create() {
		if (phase === 'saving') return;
		setPhase('saving');
		setError(null);
		try {
			onLinked((await linkClient(chat.id)).clientKey);
			setIsOpen(true);
			setPhase('created');
		} catch (reason) {
			setError(messageOf(reason, 'No se pudo crear la ficha. Intente de nuevo.'));
			setPhase('idle');
		}
	}

	const action = detail?.client.action;
	return (
		<aside className="inbox__record" aria-labelledby={`${id}-title`}>
			<div className="inbox__record-top">
				<h4 id={`${id}-title`}>Ficha en Ventas</h4>
				{detail && <ClientTags client={detail.client} />}
				{!clientKey && <p className="inbox__hint">Aún no está en Ventas.</p>}
				{clientKey ? (
					<button
						type="button"
						className="btn-secondary inbox__record-toggle"
						aria-expanded={isOpen}
						aria-controls={`${id}-body`}
						onClick={() => setIsOpen((open) => !open)}
					>
						{isOpen ? 'Ocultar' : 'Ver ficha'}
					</button>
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
			</div>
			{clientKey && (
				<div id={`${id}-body`} className="inbox__record-body" data-open={isOpen}>
					{!detail && !hasFailed && <p className="inbox__hint">Cargando la ficha…</p>}
					{hasFailed && (
						<div className="inbox__error" role="alert">
							<p>No se pudo cargar la ficha.</p>
							<button type="button" className="btn-secondary" onClick={retry}>
								Reintentar
							</button>
						</div>
					)}
					{detail && (
						<>
							<p className="inbox__record-event">{eventLine(detail.client)}</p>
							<OrderFacts detail={detail} />
							{!chat.origin && detail.source && (
								<p className="inbox__hint">Origen: {detail.source}</p>
							)}
						</>
					)}
					<div className="inbox__record-links">
						{action && (
							<a className="btn-primary" href={action.href}>
								{action.label}
							</a>
						)}
						<a ref={record} className="btn-secondary" href={clientHref(clientKey)}>
							Abrir la ficha
						</a>
						{lacksOrderAction(detail) && (
							<a className="btn-secondary" href={newOrderHref(clientKey)}>
								Crear pedido
							</a>
						)}
					</div>
				</div>
			)}
			<p role="status" className="sr-only">
				{phase === 'created' && 'La ficha está lista en Ventas.'}
			</p>
			{error && (
				<p className="inbox__failure" role="alert">
					{error}
				</p>
			)}
		</aside>
	);
}

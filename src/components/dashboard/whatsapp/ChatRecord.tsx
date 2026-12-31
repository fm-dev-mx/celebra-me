import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import ClientTags, { formatDay } from '@/components/dashboard/clients/ClientTags';
import { fetchClient } from '@/components/dashboard/clients/clients-api';
import { linkClient, messageOf } from '@/components/dashboard/whatsapp/inbox-api';
import { clientHref, newOrderHref, type ClientDetail } from '@/lib/commercial/client-view';
import { formatMxn } from '@/lib/shared/dashboard-format';
import { labelCommercialEventType } from '@/lib/tracking/commercial-presentation';
import type { InboxChat } from '@/lib/whatsapp/inbox-view';

interface Props {
	chat: InboxChat;
	/** With its own column the record is always open; without it, it is a band over the messages. */
	isWide: boolean;
	/** The phone and the origin of the person, when the title of the chat has no room for them. */
	about: ReactNode;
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

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
	<div>
		<dt>{label}</dt>
		<dd>{children}</dd>
	</div>
);

/** What is still owed, or nothing while there is nothing to charge. */
function BalanceDue({ detail }: { detail: ClientDetail }) {
	const balance = detail.orders[0]?.balanceDue ?? 0;
	if (!(balance > 0)) return null;
	return (
		<p className="inbox__due">
			Le falta pagar <strong>{formatMxn(balance)}</strong>
		</p>
	);
}

/** The open record already says the amount in large, so its tag would only repeat it. */
const withoutDebt = ({ client, orders }: ClientDetail): ClientDetail['client'] =>
	(orders[0]?.balanceDue ?? 0) > 0 ? { ...client, payment: null } : client;

/** How far the client has come, and the step that follows. */
function ClientProgress({ detail }: { detail: ClientDetail }) {
	const current = detail.steps.find(({ state }) => state === 'current');
	const done = detail.steps.filter(({ state }) => state === 'done').length;
	return (
		<div className="inbox__progress">
			<div className="inbox__steps" aria-hidden="true">
				{detail.steps.map(({ key, state }) => (
					<span key={key} data-state={state} />
				))}
			</div>
			<p className="inbox__hint">
				{done} de {detail.steps.length} pasos{current && ` · Sigue: ${current.label}`}
			</p>
		</div>
	);
}

function ClientFacts({ detail }: { detail: ClientDetail }) {
	const { eventType, eventDate } = detail.client;
	const order = detail.orders[0];
	return (
		<dl className="inbox__facts">
			<Fact label="Evento">
				{eventType ? labelCommercialEventType(eventType) : 'Por definir'}
			</Fact>
			<Fact label="Fecha">{eventDate ? formatDay(eventDate) : 'Sin fecha'}</Fact>
			{order && (
				<>
					<Fact label="Pedido">
						{order.orderNumber}
						{order.packageName && ` · ${order.packageName}`}
					</Fact>
					<Fact label="Total">
						{order.totalAmount > 0 ? formatMxn(order.totalAmount) : 'Desconocido'}
					</Fact>
					<Fact label="Pagado">{formatMxn(order.amountPaid)}</Fact>
					{!(order.balanceDue > 0) && (
						<Fact label="Saldo">
							{order.totalAmount > 0 ? formatMxn(order.balanceDue) : 'Desconocido'}
						</Fact>
					)}
				</>
			)}
		</dl>
	);
}

function ClientFile({ detail, hasOrigin }: { detail: ClientDetail; hasOrigin: boolean }) {
	const { action } = detail.client;
	return (
		<>
			<BalanceDue detail={detail} />
			{action && (
				<a className="btn-primary" href={action.href}>
					{action.label}
				</a>
			)}
			<ClientProgress detail={detail} />
			<ClientFacts detail={detail} />
			{!detail.orders.length && <p className="inbox__hint">Aún no tiene pedido.</p>}
			{!hasOrigin && detail.source && <p className="inbox__hint">Origen: {detail.source}</p>}
		</>
	);
}

function FileStatus({ hasFailed, onRetry }: { hasFailed: boolean; onRetry: () => void }) {
	if (!hasFailed) return <p className="inbox__hint">Cargando la ficha…</p>;
	return (
		<div className="inbox__error" role="alert">
			<p>No se pudo cargar la ficha.</p>
			<button type="button" className="btn-secondary" onClick={onRetry}>
				Reintentar
			</button>
		</div>
	);
}

/** No order yet, and the next step does not already lead to a new one. */
const lacksOrderAction = (detail: ClientDetail | null): boolean =>
	detail?.orders.length === 0 && detail.client.action?.kind !== 'register_order';

/** The person of the chat as «Ventas» knows them, beside the chat; or the way to create the record. */
export default function ChatRecord({ chat, isWide, about, onLinked }: Props) {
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

	return (
		<aside className="inbox__record" data-client={!!clientKey} aria-labelledby={`${id}-title`}>
			<h3 id={`${id}-title`} className="sr-only">
				Ficha en Ventas
			</h3>
			<div className="inbox__record-top">
				{detail && <ClientTags client={isWide ? withoutDebt(detail) : detail.client} />}
				{!clientKey && (
					<div className="inbox__record-about">
						<p className="inbox__record-none">Aún no está en Ventas.</p>
						{about}
					</div>
				)}
				{!clientKey && (
					<button
						type="button"
						className={isWide ? 'btn-primary' : 'btn-secondary'}
						aria-disabled={phase === 'saving'}
						onClick={() => void create()}
					>
						{phase === 'saving' ? 'Creando la ficha…' : 'Crear la ficha'}
					</button>
				)}
				{clientKey && !isWide && (
					<button
						type="button"
						className="btn-secondary inbox__record-toggle"
						aria-expanded={isOpen}
						aria-controls={`${id}-body`}
						onClick={() => setIsOpen((open) => !open)}
					>
						{isOpen ? 'Ocultar' : 'Ver ficha'}
					</button>
				)}
			</div>
			{clientKey && (
				<div id={`${id}-body`} className="inbox__record-body" hidden={!isWide && !isOpen}>
					{detail ? (
						<ClientFile detail={detail} hasOrigin={!!chat.origin} />
					) : (
						<FileStatus hasFailed={hasFailed} onRetry={retry} />
					)}
					{about}
					<div className="inbox__record-links">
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

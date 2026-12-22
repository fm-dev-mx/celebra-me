import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import ClientPayments from '@/components/dashboard/clients/ClientPayments';
import ClientTags, { clientTitle, eventLine } from '@/components/dashboard/clients/ClientTags';
import { ClientsApiError, fetchClient } from '@/components/dashboard/clients/clients-api';
import LeadDecision from '@/components/dashboard/clients/LeadDecision';
import { useClipboard } from '@/hooks/use-clipboard';
import type { ClientActionKind, ClientStep } from '@/lib/commercial/client-journey';
import type { ClientAction, ClientDetail, ClientOrderView } from '@/lib/commercial/client-view';
import { getUsableWhatsAppE164 } from '@/lib/commercial/phone';
import { formatMxn } from '@/lib/shared/dashboard-format';
import { formatDateTime } from '@/lib/tracking/commercial-period';

const STEP_STATES = { done: 'listo', current: 'paso actual', pending: 'pendiente' };

function ClientSteps({ steps }: { steps: ClientStep[] }) {
	return (
		<ol className="clients__steps" aria-label="Pasos del cliente">
			{steps.map((step) => (
				<li
					key={step.key}
					data-state={step.state}
					aria-current={step.state === 'current' ? 'step' : undefined}
				>
					{step.label}
					<span className="sr-only"> ({STEP_STATES[step.state]})</span>
				</li>
			))}
		</ol>
	);
}

/** What to do on the screen the action opens. */
const ACTION_HINTS: Record<ClientActionKind, string> = {
	register_order: 'En Pedidos, busque este folio para empezar su pedido:',
	confirm_quote: 'En Pedidos, busque esta cotización en la lista y confírmela:',
	request_data: 'En Pedidos, busque este pedido y abra «Ver datos de invitación»:',
	finish_design: 'En Pedidos, busque este pedido en la lista:',
	register_payment: 'En Pedidos, busque este pedido en la lista y registre el pago:',
	deliver: 'En la invitación, use «Marcar como pagada» para entregarla.',
};

function ActionLink({ action, secondary }: { action: ClientAction; secondary?: boolean }) {
	const { copied, copy } = useClipboard();
	const { lookUp } = action;
	return (
		<div className="clients__action">
			<a className={secondary ? 'btn-secondary' : 'btn-primary'} href={action.href}>
				{action.label}
			</a>
			{(lookUp || action.kind === 'deliver') && (
				<p className="clients__meta">
					{ACTION_HINTS[action.kind]} {lookUp && <strong>{lookUp}</strong>}
				</p>
			)}
			{lookUp && (
				<button type="button" className="btn-ghost" onClick={() => void copy(lookUp)}>
					{copied ? 'Copiado' : `Copiar ${lookUp}`}
				</button>
			)}
		</div>
	);
}

function OrderCharge({ order }: { order: ClientOrderView }) {
	return (
		<article className="clients__order" aria-label={`Cobro de ${order.orderNumber}`}>
			<h4>{order.packageName ?? 'Paquete por definir'}</h4>
			<p className="clients__meta">
				{order.orderNumber} · {eventLine(order)}
			</p>
			<ClientTags client={order} />
			<dl className="clients__facts">
				<div>
					<dt>Precio</dt>
					<dd>{order.totalAmount > 0 ? formatMxn(order.totalAmount) : 'Desconocido'}</dd>
				</div>
				<div>
					<dt>Pagado</dt>
					<dd>{formatMxn(order.amountPaid)}</dd>
				</div>
				<div>
					<dt>Falta</dt>
					<dd>{formatMxn(order.balanceDue)}</dd>
				</div>
			</dl>
			{order.amountPaid > 0 && <ClientPayments orderId={order.id} />}
			{order.action && <ActionLink action={order.action} secondary />}
		</article>
	);
}

function ContactFacts({ detail }: { detail: ClientDetail }) {
	const { client, folios, source } = detail;
	const whatsapp = getUsableWhatsAppE164(client.phone, client.phone);
	return (
		<dl className="clients__facts">
			<div>
				<dt>Teléfono</dt>
				<dd>
					{whatsapp ? (
						<a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer">
							{client.phone}
							<span className="sr-only"> (abre WhatsApp)</span>
						</a>
					) : (
						(client.phone ?? 'Sin teléfono')
					)}
				</dd>
			</div>
			<div>
				<dt>Correo</dt>
				<dd>{client.email ?? 'Sin correo'}</dd>
			</div>
			<div>
				<dt>Folios</dt>
				<dd>{folios.length ? folios.join(', ') : 'Sin folio'}</dd>
			</div>
			<div>
				<dt>Origen</dt>
				<dd>{source ?? 'Sin origen'}</dd>
			</div>
		</dl>
	);
}

interface Props {
	/** Customer or lead id, folio or order number, as the address has it. */
	reference: string;
	/** Already known from the list, so the title does not wait. */
	knownTitle: string | null;
	currentPrice: number | null;
	heading: RefObject<HTMLHeadingElement | null>;
	onBack: () => void;
	onChanged: () => void;
}

/** One client: steps, next action, charges, history and data. Mounted once per client. */
export default function ClientPanel(props: Props) {
	const { reference, heading } = props;
	const [detail, setDetail] = useState<ClientDetail | null>(null);
	const [error, setError] = useState<'missing' | 'failed' | null>(null);
	const [notice, setNotice] = useState('');
	const generation = useRef(0);
	const mounted = useRef(false);

	const load = useCallback(async () => {
		const current = ++generation.current;
		setError(null);
		try {
			const next = await fetchClient(reference);
			if (generation.current === current) setDetail(next);
		} catch (failure) {
			if (generation.current !== current) return;
			const missing = failure instanceof ClientsApiError && failure.status === 404;
			setError(missing ? 'missing' : 'failed');
		}
	}, [reference]);
	useEffect(() => {
		void load();
		return () => {
			generation.current++;
		};
	}, [load]);

	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);

	function onSaved(message: string) {
		props.onChanged();
		// Another client may be open by now; its panel keeps its focus.
		if (!mounted.current) return;
		setNotice(message);
		// The button pressed may be gone after this answer, so the focus goes to the client.
		heading.current?.focus();
		void load();
	}

	const title = detail ? clientTitle(detail.client) : (props.knownTitle ?? 'Cliente');
	return (
		<>
			<button type="button" className="btn-ghost clients__back" onClick={props.onBack}>
				← Volver a la lista
			</button>
			<h3 ref={heading} tabIndex={-1} className="clients__title">
				{title}
			</h3>
			<p role="status" className={notice ? 'clients__notice' : 'sr-only'}>
				{notice}
			</p>
			{!detail && !error && <p role="status">Cargando cliente…</p>}
			{error === 'missing' && (
				<p role="alert" className="clients__error">
					No existe «{reference}». Revise el folio o búsquelo en la lista.
				</p>
			)}
			{error === 'failed' && (
				<div role="alert" className="clients__error">
					<p>No se pudo cargar a este cliente.</p>
					<button type="button" className="btn-secondary" onClick={() => void load()}>
						Reintentar
					</button>
				</div>
			)}
			{detail && error !== 'missing' && (
				<>
					<p className="clients__meta">{eventLine(detail.client)}</p>
					<ClientTags client={detail.client} />
					<ClientSteps steps={detail.steps} />
					{detail.client.action ? (
						<ActionLink action={detail.client.action} />
					) : (
						<p>No hay nada pendiente con este cliente.</p>
					)}
					{detail.openLead && (
						<LeadDecision
							key={detail.openLead.id}
							lead={detail.openLead}
							onSaved={onSaved}
						/>
					)}
					<section aria-labelledby="client-charges">
						<h4 id="client-charges">Cobro</h4>
						{detail.orders.length === 0 && (
							<p className="clients__meta">
								Aún no tiene pedido.
								{props.currentPrice !== null &&
									` Precio vigente de Invitación Completa: ${formatMxn(props.currentPrice)}.`}
							</p>
						)}
						{detail.orders.map((order) => (
							<OrderCharge key={order.id} order={order} />
						))}
					</section>
					<section aria-labelledby="client-history">
						<h4 id="client-history">Historia</h4>
						<ul className="clients__history">
							{detail.history.map((entry) => (
								<li key={entry.at + entry.text}>
									{entry.text}
									<time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
								</li>
							))}
						</ul>
					</section>
					<section aria-labelledby="client-contact">
						<h4 id="client-contact">Datos</h4>
						<ContactFacts detail={detail} />
					</section>
				</>
			)}
		</>
	);
}

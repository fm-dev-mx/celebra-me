import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type MouseEvent,
	type ReactNode,
	type RefObject,
} from 'react';
import type { FollowLink } from '@/components/dashboard/clients/ClientCard';
import ClientPayments from '@/components/dashboard/clients/ClientPayments';
import ClientTags, { clientTitle, eventLine } from '@/components/dashboard/clients/ClientTags';
import { ClientsApiError, fetchClient } from '@/components/dashboard/clients/clients-api';
import LeadDecision from '@/components/dashboard/clients/LeadDecision';
import PaymentForm from '@/components/dashboard/clients/PaymentForm';
import type { LeadCardOutcome } from '@/components/dashboard/commercial/LeadCardNotice';
import { useClipboard } from '@/hooks/use-clipboard';
import type { ClientActionKind, ClientStep } from '@/lib/commercial/client-journey';
import {
	paymentHref,
	type ClientAction,
	type ClientDetail,
	type ClientOrderView,
	type ClientSummary,
} from '@/lib/commercial/client-view';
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

/** What to do on the other screen the action opens. */
const ACTION_HINTS: Partial<Record<ClientActionKind, string>> = {
	confirm_quote: 'En Pedidos, busque esta cotización en la lista y confírmela:',
	request_data: 'En Pedidos, busque este pedido y abra «Ver datos de invitación»:',
	finish_design: 'En Pedidos, busque este pedido en la lista:',
	deliver: 'En la invitación, use «Marcar como pagada» para entregarla.',
};

type OnFollow = (event: MouseEvent<HTMLAnchorElement>) => void;

function ActionLink({
	action,
	secondary,
	onFollow,
}: {
	action: ClientAction;
	secondary?: boolean;
	onFollow: OnFollow;
}) {
	const { copied, copy } = useClipboard();
	const { lookUp } = action;
	return (
		<div className="clients__action">
			<a
				className={secondary ? 'btn-secondary' : 'btn-primary'}
				href={action.href}
				onClick={onFollow}
			>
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

/** `payAction`: null when the balance is already the client's main action, or there is none. */
function OrderCharge({
	order,
	payAction,
	onFollow,
	children,
}: {
	order: ClientOrderView;
	payAction: ClientAction | null;
	onFollow: OnFollow;
	/** The payment form while it is open; it takes the place of the actions. */
	children: ReactNode;
}) {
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
			{order.amountPaid > 0 && <ClientPayments key={order.amountPaid} orderId={order.id} />}
			{children || (
				<>
					{order.action && (
						<ActionLink action={order.action} secondary onFollow={onFollow} />
					)}
					{payAction && <ActionLink action={payAction} secondary onFollow={onFollow} />}
				</>
			)}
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

type LoadFailure = 'missing' | 'failed';

function LoadError({
	error,
	reference,
	onRetry,
}: {
	error: LoadFailure;
	reference: string;
	onRetry: () => void;
}) {
	if (error === 'missing')
		return (
			<p role="alert" className="clients__error">
				No existe «{reference}». Revise el folio o búsquelo en la lista.
			</p>
		);
	return (
		<div role="alert" className="clients__error">
			<p>No se pudo cargar a este cliente.</p>
			<button type="button" className="btn-secondary" onClick={onRetry}>
				Reintentar
			</button>
		</div>
	);
}

function NoOrders({ currentPrice }: { currentPrice: number | null }) {
	return (
		<p className="clients__meta">
			Aún no tiene pedido.
			{currentPrice !== null &&
				` Precio vigente de Invitación Completa: ${formatMxn(currentPrice)}.`}
		</p>
	);
}

interface Props {
	/** Customer or lead id, folio or order number, as the address has it. */
	reference: string;
	/** Already known from the list, so the title does not wait. */
	knownTitle: string | null;
	currentPrice: number | null;
	heading: RefObject<HTMLHeadingElement | null>;
	/** The order whose payment form is open, as the address has it. */
	payment: string | null;
	/** What was just saved for this client on the way here. */
	savedNotice: string | null;
	onBack: () => void;
	onFollow: FollowLink;
	onClosePayment: () => void;
	onChanged: (outcome?: LeadCardOutcome) => void;
}

/** The payment of an order that does not have it as its own next step. */
function payActionOf(order: ClientOrderView, client: ClientSummary): ClientAction | null {
	const href = paymentHref(client.key, order.id);
	const isOffered = order.action?.kind === 'register_payment' || client.action?.href === href;
	return order.balanceDue > 0 && !isOffered
		? { kind: 'register_payment', label: 'Registrar pago', href, lookUp: null }
		: null;
}

/** One client: steps, next action, charges, history and data. Mounted once per client. */
export default function ClientPanel(props: Props) {
	const { reference, heading, payment, savedNotice, onClosePayment } = props;
	const [detail, setDetail] = useState<ClientDetail | null>(null);
	const [error, setError] = useState<LoadFailure | null>(null);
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

	// Written after the first render, so the status region announces it.
	useEffect(() => setNotice(savedNotice ?? ''), [savedNotice]);

	/** Also when the browser's own Back closes the form or opens another order's. */
	const openPayment = useRef<string | null>(null);
	const isBalanceUncertain = useRef(false);
	useEffect(() => {
		const previous = openPayment.current;
		openPayment.current = payment;
		if (previous === null || previous === payment) return;
		if (!payment) heading.current?.focus({ preventScroll: true });
		if (!isBalanceUncertain.current) return;
		isBalanceUncertain.current = false;
		setDetail(null);
		void load();
	}, [payment, heading, load]);

	function onPaid(message: string, outcome?: LeadCardOutcome) {
		isBalanceUncertain.current = false;
		if (mounted.current && openPayment.current) onClosePayment();
		onSaved(message, outcome);
	}

	function onSaved(message: string, outcome?: LeadCardOutcome) {
		props.onChanged(outcome);
		// Another client may be open by now; its panel keeps its focus.
		if (!mounted.current) return;
		setNotice(message);
		// The button pressed may be gone after this answer, so the focus goes to the client.
		heading.current?.focus();
		void load();
	}

	const onFollow: OnFollow = (event) => props.onFollow(event, reference);
	const payable = detail?.orders.find((order) => order.id === payment && order.balanceDue > 0);
	const mainAction = detail?.client.action ?? null;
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
			{error && <LoadError error={error} reference={reference} onRetry={() => void load()} />}
			{detail && error !== 'missing' && (
				<>
					<p className="clients__meta">{eventLine(detail.client)}</p>
					<ClientTags client={detail.client} />
					<ClientSteps steps={detail.steps} />
					{!mainAction && <p>No hay nada pendiente con este cliente.</p>}
					{mainAction && !(payable && mainAction.kind === 'register_payment') && (
						<ActionLink action={mainAction} onFollow={onFollow} />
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
							<NoOrders currentPrice={props.currentPrice} />
						)}
						{detail.orders.map((order) => (
							<OrderCharge
								key={order.id}
								order={order}
								payAction={payActionOf(order, detail.client)}
								onFollow={onFollow}
							>
								{order === payable && (
									<PaymentForm
										order={order}
										onSaved={onPaid}
										onUncertain={() => {
											isBalanceUncertain.current = true;
										}}
										onCancel={onClosePayment}
									/>
								)}
							</OrderCharge>
						))}
						{payment && !payable && (
							<p role="status">Ese pedido ya no tiene nada por cobrar.</p>
						)}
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

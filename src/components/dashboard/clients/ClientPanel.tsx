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
import ClientChats from '@/components/dashboard/clients/ClientChats';
import ClientPayments from '@/components/dashboard/clients/ClientPayments';
import ClientTags, { clientTitle, eventLine } from '@/components/dashboard/clients/ClientTags';
import { ClientsApiError, fetchClient } from '@/components/dashboard/clients/clients-api';
import LeadDecision from '@/components/dashboard/clients/LeadDecision';
import ClientRecords from '@/components/dashboard/clients/ClientRecords';
import OrderWork, { allowsWork } from '@/components/dashboard/clients/OrderWork';
import type { LeadCardOutcome } from '@/components/dashboard/commercial/LeadCardNotice';
import type { ClientStep } from '@/lib/commercial/client-journey';
import {
	workHref,
	type ClientAction,
	type ClientDetail,
	type ClientOrderView,
	type ClientSummary,
	type OpenWork,
	type OrderWork as OrderWorkKind,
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
	return (
		<div className="clients__action">
			<a
				className={secondary ? 'btn-secondary' : 'btn-primary'}
				href={action.href}
				onClick={onFollow}
			>
				{action.label}
			</a>
			{action.kind === 'deliver' && (
				<p className="clients__meta">
					En la invitación, use «Marcar como pagada» para entregarla.
				</p>
			)}
		</div>
	);
}

const WORK_LABELS: [OrderWorkKind, string][] = [
	['confirmar', 'Confirmar pedido'],
	['datos', 'Datos de la invitación'],
	['editar', 'Editar'],
	['precio', 'Corregir precio o dar cortesía'],
	['cancelar', 'Cancelar pedido'],
	['prueba', 'Marcar como prueba'],
];

function MoreWorks({
	order,
	clientKey,
	onFollow,
}: {
	order: ClientOrderView;
	clientKey: string;
	onFollow: OnFollow;
}) {
	return (
		<details className="clients__more">
			<summary>
				Más acciones<span className="sr-only"> de {order.orderNumber}</span>
			</summary>
			<ul>
				{WORK_LABELS.filter(([kind]) => allowsWork(order, kind)).map(([kind, label]) => (
					<li key={kind}>
						<a
							className="btn-ghost"
							href={workHref(clientKey, kind, order.id)}
							onClick={onFollow}
						>
							{label}
						</a>
					</li>
				))}
				{order.invitationId && (
					<li>
						<a
							className="btn-ghost"
							href={`/dashboard/invitaciones/${encodeURIComponent(order.invitationId)}`}
						>
							Abrir la invitación
						</a>
					</li>
				)}
			</ul>
		</details>
	);
}

/** `payAction`: null when the balance is already the client's main action, or there is none. */
function OrderCharge({
	order,
	clientKey,
	payAction,
	problem,
	onFollow,
	children,
}: {
	order: ClientOrderView;
	clientKey: string;
	payAction: ClientAction | null;
	/** Why the last change may not be what the person expects. */
	problem: string | null;
	onFollow: OnFollow;
	/** The form open on this order; it takes the place of the actions. */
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
			{problem && (
				<p role="alert" className="clients__error">
					{problem}
				</p>
			)}
			{children || (
				<>
					{order.action && (
						<ActionLink action={order.action} secondary onFollow={onFollow} />
					)}
					{payAction && <ActionLink action={payAction} secondary onFollow={onFollow} />}
					<MoreWorks order={order} clientKey={clientKey} onFollow={onFollow} />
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
	/** The form that is open and its order, as the address has them. */
	work: OpenWork | null;
	/** What was just saved for this client on the way here. */
	savedNotice: string | null;
	onBack: () => void;
	onFollow: FollowLink;
	onCloseWork: () => void;
	onChanged: (outcome?: LeadCardOutcome) => void;
}

/** The payment of an order that does not have it as its own next step. */
function payActionOf(order: ClientOrderView, client: ClientSummary): ClientAction | null {
	const href = workHref(client.key, 'pago', order.id);
	const isOffered = order.action?.kind === 'register_payment' || client.action?.href === href;
	return order.balanceDue > 0 && !isOffered
		? { kind: 'register_payment', label: 'Registrar pago', href }
		: null;
}

/** Why the last change to an order may not be what the person expects. */
interface Problem {
	orderId: string;
	text: string;
}

function ClientBody({
	detail,
	work,
	problem,
	currentPrice,
	onFollow,
	onSaved,
	onCopied,
	renderWork,
}: {
	detail: ClientDetail;
	work: OpenWork | null;
	problem: Problem | null;
	currentPrice: number | null;
	onFollow: OnFollow;
	onSaved: (message: string, outcome?: LeadCardOutcome) => void;
	onCopied: (message: string) => void;
	/** The form open on that order. */
	renderWork: (order: ClientOrderView, kind: OrderWorkKind) => ReactNode;
}) {
	const { client, openLead } = detail;
	const worked =
		work &&
		detail.orders.find((order) => order.id === work.orderId && allowsWork(order, work.kind));
	const isMainOpen = worked && client.action?.href === workHref(client.key, work.kind, worked.id);
	return (
		<>
			<p className="clients__meta">{eventLine(client)}</p>
			<ClientTags client={client} />
			<ClientSteps steps={detail.steps} />
			{!client.action && <p>No hay nada pendiente con este cliente.</p>}
			{client.action && !isMainOpen && (
				<ActionLink action={client.action} onFollow={onFollow} />
			)}
			{openLead && <LeadDecision key={openLead.id} lead={openLead} onSaved={onSaved} />}
			<section aria-labelledby="client-charges">
				<h4 id="client-charges">Cobro</h4>
				{detail.orders.length === 0 && <NoOrders currentPrice={currentPrice} />}
				{detail.orders.map((order) => (
					<OrderCharge
						key={order.id}
						order={order}
						clientKey={client.key}
						payAction={payActionOf(order, client)}
						problem={problem?.orderId === order.id ? problem.text : null}
						onFollow={onFollow}
					>
						{work && order === worked && renderWork(order, work.kind)}
					</OrderCharge>
				))}
				{work && !worked && (
					<p role="status">
						{work.kind === 'pago'
							? 'Ese pedido ya no tiene nada por cobrar.'
							: 'Ese pedido ya no admite ese cambio.'}
					</p>
				)}
			</section>
			<section aria-labelledby="client-chats">
				<h4 id="client-chats">Chats</h4>
				<ClientChats conversations={detail.conversations} />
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
				<ClientRecords
					detail={detail}
					onSaved={(message) => onSaved(message)}
					onCopied={onCopied}
				/>
			</section>
		</>
	);
}

/** One client: steps, next action, charges, history and data. Mounted once per client. */
export default function ClientPanel(props: Props) {
	const { reference, heading, work, savedNotice, onCloseWork } = props;
	const [detail, setDetail] = useState<ClientDetail | null>(null);
	const [error, setError] = useState<LoadFailure | null>(null);
	const [notice, setNotice] = useState('');
	const [problem, setProblem] = useState<Problem | null>(null);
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

	/** Takes what may be wrong off the screen until it is read again. */
	const reload = useCallback(() => {
		if (!mounted.current) return;
		setDetail(null);
		void load();
	}, [load]);

	/** Also when the browser's own Back closes the form or opens another order's. */
	const workKey = work && `${work.kind} ${work.orderId}`;
	const openWork = useRef<string | null>(null);
	const isBalanceUncertain = useRef(false);
	useEffect(() => {
		const previous = openWork.current;
		openWork.current = workKey;
		if (previous === null || previous === workKey) return;
		if (!workKey) heading.current?.focus({ preventScroll: true });
		setProblem(null);
		if (!isBalanceUncertain.current) return;
		isBalanceUncertain.current = false;
		reload();
	}, [workKey, heading, reload]);

	/** A form closed before its answer has nothing left to retry with, so the balance is read again. */
	function onUncertain(isOpen: boolean) {
		if (isOpen) isBalanceUncertain.current = true;
		else reload();
	}

	function onInterrupted(orderId: string, text: string) {
		// The change may have been saved, so the list is not trusted either.
		props.onChanged();
		if (mounted.current) setProblem({ orderId, text });
		reload();
	}

	/** `savedWork`: the form that was saved. Another one may be open by the time it is. */
	function onWorkSaved(savedWork: string | null, message: string, outcome?: LeadCardOutcome) {
		if (openWork.current === savedWork) {
			isBalanceUncertain.current = false;
			setProblem(null);
			if (mounted.current && savedWork) onCloseWork();
		}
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

	const isShown = detail?.orders.some((order) => order.id === problem?.orderId);
	// An order marked as a test takes its client off this screen when it was the only one.
	const isGone = error === 'missing' && notice !== '';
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
			{problem && !isShown && (
				<p role="alert" className="clients__error">
					{problem.text}
				</p>
			)}
			{error && !isGone && (
				<LoadError error={error} reference={reference} onRetry={() => void load()} />
			)}
			{detail && error !== 'missing' && (
				<ClientBody
					detail={detail}
					work={work}
					problem={problem}
					currentPrice={props.currentPrice}
					onFollow={(event) => props.onFollow(event, reference)}
					onSaved={onSaved}
					onCopied={setNotice}
					renderWork={(order, kind) => (
						<OrderWork
							key={`${workKey} ${order.updatedAt}`}
							kind={kind}
							order={order}
							clientName={detail.client.name}
							onSaved={(...saved) => onWorkSaved(workKey, ...saved)}
							onUncertain={onUncertain}
							onInterrupted={(text) => onInterrupted(order.id, text)}
							onReviewed={props.onChanged}
							onCancel={onCloseWork}
						/>
					)}
				/>
			)}
		</>
	);
}

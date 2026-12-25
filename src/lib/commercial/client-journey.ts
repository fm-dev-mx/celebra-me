/**
 * Where a client stands, from first contact to payment, and what comes next. It reads only facts
 * that exist: the order, its data request and its invitation. The editor's «approved» status is not
 * one of them, because nothing records that the client approved. Pure and client-safe.
 */
import type { LeadStage } from '@/lib/commercial/lead-record';
import { daysUntil } from '@/lib/commercial/order-follow-up';
import {
	deriveOrderStages,
	type InvitationDataRequestStatus,
	type LinkedInvitationStatus,
} from '@/lib/commercial/order-stages';
import type { SalesOrderStatus } from '@/lib/commercial/orders.repository';
import { formatMxn } from '@/lib/shared/dashboard-format';

const CLIENT_STEP_LABELS = {
	contacted: 'Contactó',
	ordered: 'Pidió',
	data: 'Datos',
	design: 'Diseño',
	paid: 'Pagada',
} as const;

type ClientStepKey = keyof typeof CLIENT_STEP_LABELS;

export interface ClientStep {
	key: ClientStepKey;
	label: string;
	state: 'done' | 'current' | 'pending';
}

export type ClientActionKind =
	| 'register_order'
	| 'confirm_quote'
	| 'request_data'
	| 'finish_design'
	| 'register_payment'
	| 'deliver';

export interface ClientTag {
	label: string;
	tone: 'neutral' | 'warning' | 'success' | 'danger';
}

export interface ClientJourney {
	steps: ClientStep[];
	status: ClientTag;
	/** The payment has its own label; null while there is nothing to charge. */
	payment: ClientTag | null;
	action: ClientActionKind | null;
	/** What the client owes today; zero for quotes, courtesies and closed orders. */
	balanceDue: number;
	/** Cancelled, lost or finished history: nothing else is expected. */
	closed: boolean;
	/** More collected than the order's price: a person has to review it. */
	overpaid: boolean;
}

export interface JourneyOrder {
	status: SalesOrderStatus;
	totalAmount: number;
	amountPaid: number;
	isCourtesy: boolean;
	isPastSale: boolean;
	eventDate: string | null;
	dataRequestStatus: InvitationDataRequestStatus | null;
	invitationStatus: LinkedInvitationStatus | null;
	/** Null when no invitation is linked. */
	invitationPaid: boolean | null;
}

export interface JourneyLead {
	stage: LeadStage;
	eventDate: string | null;
	isPastSale: boolean;
}

const tag = (label: string, tone: ClientTag['tone'] = 'neutral'): ClientTag => ({ label, tone });

/** The first step not done is the current one; a closed journey has none. */
function buildSteps(done: Record<ClientStepKey, boolean>, closed: boolean): ClientStep[] {
	const keys = Object.keys(CLIENT_STEP_LABELS) as ClientStepKey[];
	const current = closed ? undefined : keys.find((key) => !done[key]);
	return keys.map((key) => ({
		key,
		label: CLIENT_STEP_LABELS[key],
		state: done[key] ? 'done' : key === current ? 'current' : 'pending',
	}));
}

interface OrderFacts {
	closed: boolean;
	quote: boolean;
	settled: boolean;
	dataDone: boolean;
	published: boolean;
	eventPassed: boolean;
	balanceDue: number;
}

function readFacts(order: JourneyOrder, today: string): OrderFacts {
	const closed = order.status === 'cancelled' || order.status === 'lost';
	const quote =
		!closed &&
		order.amountPaid <= 0 &&
		(order.status === 'draft' || order.status === 'quoted') &&
		!order.isCourtesy;
	const balance = Math.max(0, Math.round((order.totalAmount - order.amountPaid) * 100) / 100);
	const settled =
		order.isCourtesy || order.status === 'paid' || (order.totalAmount > 0 && balance === 0);
	const { steps } = deriveOrderStages({ ...order, status: closed ? order.status : 'confirmed' });
	const reached = new Set(steps.filter((step) => step.done).map((step) => step.key));
	const eventPassed = order.eventDate !== null && daysUntil(order.eventDate, today) < 0;
	const owes = !closed && !quote && !settled && !(order.isPastSale && eventPassed);
	return {
		closed,
		quote,
		settled,
		dataDone: reached.has('data_received'),
		published: reached.has('published'),
		eventPassed,
		balanceDue: owes ? balance : 0,
	};
}

function nextAction(order: JourneyOrder, facts: OrderFacts): ClientActionKind | null {
	if (facts.closed) return null;
	if (facts.quote) return facts.eventPassed ? null : 'confirm_quote';
	const charge = facts.balanceDue > 0 ? 'register_payment' : null;
	// Once the event passed, or for a sale made before it was registered, only a debt matters.
	if (order.isPastSale || facts.eventPassed) return charge;
	if (!facts.dataDone) return 'request_data';
	if (!facts.published) return 'finish_design';
	// Being paid does not deliver the invitation: a person has to hand over its access. It comes
	// last because the temporary password expires, and until then there is nothing to see.
	if (facts.settled && order.invitationPaid === false) return 'deliver';
	return charge;
}

function orderStatus(
	order: JourneyOrder,
	facts: OrderFacts,
	action: ClientActionKind | null,
): ClientTag {
	if (facts.closed) return tag(order.status === 'lost' ? 'No compró' : 'Cancelado');
	if (facts.quote) return tag('Cotización');
	if (order.isPastSale) return tag('Venta pasada');
	if (facts.published && facts.balanceDue > 0) return tag('Publicada, falta el pago', 'warning');
	if (facts.eventPassed) return tag('Evento pasado');
	if (action === 'deliver') return tag('Falta entregar', 'warning');
	if (action === 'request_data') return tag('Faltan datos', 'warning');
	if (action === 'finish_design') return tag('En diseño');
	return tag('Entregada', 'success');
}

const excessOf = (order: JourneyOrder): number =>
	Math.max(0, Math.round((order.amountPaid - order.totalAmount) * 100) / 100);

function orderPayment(order: JourneyOrder, facts: OrderFacts): ClientTag | null {
	const excess = excessOf(order);
	if (excess > 0) return tag(`Cobrado de más: ${formatMxn(excess)}`, 'warning');
	if (facts.closed) return null;
	if (order.isCourtesy) return tag('Cortesía');
	if (facts.settled) return tag('Pagado', 'success');
	if (order.totalAmount <= 0) return tag('Precio desconocido');
	if (facts.quote) return tag(`Cotizado en ${formatMxn(order.totalAmount)}`);
	if (facts.balanceDue <= 0) return null;
	const debt = formatMxn(facts.balanceDue);
	return order.amountPaid > 0
		? tag(`Dio anticipo, debe ${debt}`, 'warning')
		: tag(`Debe ${debt}`, 'danger');
}

export function deriveOrderJourney(order: JourneyOrder, today: string): ClientJourney {
	const facts = readFacts(order, today);
	const action = nextAction(order, facts);
	const ordered = !facts.quote;
	return {
		steps: buildSteps(
			{
				contacted: true,
				ordered,
				data: ordered && facts.dataDone,
				design: ordered && facts.published,
				paid: !facts.closed && facts.settled,
			},
			facts.closed || (order.isPastSale && action === null),
		),
		status: orderStatus(order, facts, action),
		payment: orderPayment(order, facts),
		action,
		balanceDue: facts.balanceDue,
		closed: facts.closed,
		overpaid: excessOf(order) > 0,
	};
}

const LEAD_STATUS: Record<LeadStage, ClientTag> = {
	new: tag('Nuevo'),
	qualified: tag('Le interesa', 'success'),
	order_confirmed: tag('Falta registrar su pedido', 'warning'),
	order_cancelled: tag('Cancelado'),
	paid_delivered: tag('Pagado y entregado', 'success'),
	lost: tag('No compró'),
};

const OPEN_LEAD_STAGES: readonly LeadStage[] = ['new', 'qualified', 'order_confirmed'];

/** The journey of someone who wrote and has no order on record yet. */
export function deriveLeadJourney(lead: JourneyLead, today: string): ClientJourney {
	const eventPassed = lead.eventDate !== null && daysUntil(lead.eventDate, today) < 0;
	const closed = lead.isPastSale || eventPassed || !OPEN_LEAD_STAGES.includes(lead.stage);
	return {
		steps: buildSteps(
			{ contacted: true, ordered: false, data: false, design: false, paid: false },
			closed,
		),
		status:
			eventPassed && OPEN_LEAD_STAGES.includes(lead.stage)
				? tag('Evento pasado')
				: LEAD_STATUS[lead.stage],
		payment: null,
		action: closed ? null : 'register_order',
		balanceDue: 0,
		closed,
		overpaid: false,
	};
}

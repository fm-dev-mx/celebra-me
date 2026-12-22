/** What the single sales screen and its API exchange. Client-safe: no server imports. */
import type { ClientActionKind, ClientStep, ClientTag } from '@/lib/commercial/client-journey';
import type { LeadStage } from '@/lib/commercial/lead-record';

const CLIENTS_PAGE = '/dashboard/ventas/nueva';

/** The new order form, filled in from a client when one is given. */
export function newOrderHref(clientKey: string | null): string {
	const client = clientKey ? `cliente=${encodeURIComponent(clientKey)}&` : '';
	return `${CLIENTS_PAGE}?${client}pedido=nuevo`;
}

/** The payment form of one order, open on its client. */
export const paymentHref = (clientKey: string, orderId: string): string =>
	`${CLIENTS_PAGE}?cliente=${encodeURIComponent(clientKey)}&pago=${encodeURIComponent(orderId)}`;

export const CLIENT_PAGE_SIZE = 20;

export const CLIENT_FILTERS = [
	'por-atender',
	'prospectos',
	'por-cobrar',
	'todas',
	'sin-identificar',
] as const;
export type ClientFilter = (typeof CLIENT_FILTERS)[number];
export const DEFAULT_CLIENT_FILTER: ClientFilter = 'por-atender';

export const CLIENT_FILTER_LABELS: Record<ClientFilter, string> = {
	'por-atender': 'Por atender',
	prospectos: 'Prospectos',
	'por-cobrar': 'Por cobrar',
	todas: 'Todas',
	'sin-identificar': 'Sin identificar',
};

export function parseClientFilter(value: string | null): ClientFilter {
	return CLIENT_FILTERS.find((filter) => filter === value) ?? DEFAULT_CLIENT_FILTER;
}

export interface ClientAction {
	kind: ClientActionKind;
	label: string;
	href: string;
	/** Folio or order number to find on that screen when the link cannot open it directly. */
	lookUp: string | null;
}

export interface ClientSummary {
	key: string;
	name: string | null;
	folio: string | null;
	orderNumber: string | null;
	phone: string | null;
	email: string | null;
	eventType: string | null;
	eventDate: string | null;
	lastActivityAt: string;
	status: ClientTag;
	payment: ClientTag | null;
	action: ClientAction | null;
	balanceDue: number;
}

export type ClientSearchIssue = 'unknown_folio' | 'incomplete_phone' | 'no_match';

export interface ClientList {
	items: ClientSummary[];
	total: number;
	nextOffset: number | null;
	counts: Record<ClientFilter, number>;
	nextEvent: { key: string; name: string; eventDate: string } | null;
	searchIssue: ClientSearchIssue | null;
	/** Today's price of Invitación Completa, in MXN. */
	currentPrice: number;
}

export interface ClientOrderView {
	id: string;
	orderNumber: string;
	packageName: string | null;
	eventType: string | null;
	eventDate: string | null;
	totalAmount: number;
	amountPaid: number;
	balanceDue: number;
	status: ClientTag;
	payment: ClientTag | null;
	/** Only for orders other than the one behind the client's main action. */
	action: ClientAction | null;
}

export interface ClientHistoryEntry {
	at: string;
	text: string;
}

export interface ClientDetail {
	client: ClientSummary;
	steps: ClientStep[];
	orders: ClientOrderView[];
	folios: string[];
	source: string | null;
	/** The lead that «Le interesa» and «No compró» change; null once it became an order. */
	openLead: { id: string; leadCode: string; stage: LeadStage } | null;
	history: ClientHistoryEntry[];
}

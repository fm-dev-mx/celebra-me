/** What the single sales screen and its API exchange. Client-safe: no server imports. */
import type { LeadConversation } from '@/lib/commercial/chats/conversation';
import type { ClientActionKind, ClientStep, ClientTag } from '@/lib/commercial/client-journey';
import type { LeadStage } from '@/lib/commercial/lead-record';
import type { SalesOrderStatus } from '@/lib/commercial/orders.repository';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';

export const CLIENTS_PAGE = '/dashboard/ventas/nueva';

/** One client, by customer or lead id, folio or order number. */
export const clientHref = (reference: string): string =>
	`${CLIENTS_PAGE}?cliente=${encodeURIComponent(reference)}`;

/** The new order form, filled in from a client when one is given. */
export function newOrderHref(clientKey: string | null): string {
	return clientKey ? `${clientHref(clientKey)}&pedido=nuevo` : `${CLIENTS_PAGE}?pedido=nuevo`;
}

/** The new order form for an invitation that already exists. */
export const invitationOrderHref = (invitationId: string): string =>
	`${newOrderHref(null)}&invitacion=${encodeURIComponent(invitationId)}`;

/** What can be done to an order in place. Each one is also the address parameter that opens it. */
export const ORDER_WORKS = [
	'pago',
	'confirmar',
	'datos',
	'editar',
	'precio',
	'cancelar',
	'prueba',
] as const;
export type OrderWork = (typeof ORDER_WORKS)[number];

export interface OpenWork {
	kind: OrderWork;
	orderId: string;
}

/** The form that does one thing to one order, open on its client. */
export const workHref = (clientKey: string, kind: OrderWork, orderId: string): string =>
	`${clientHref(clientKey)}&${kind}=${encodeURIComponent(orderId)}`;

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
	orderStatus: SalesOrderStatus;
	packageId: string | null;
	saleSource: SaleSource | null;
	soldAt: string | null;
	isPastSale: boolean;
	invitationId: string | null;
	/** Referral credit this order gave to whoever recommended it; cancelling takes it back. */
	referrerCreditAwarded?: number;
	/** Sent back with a change, so one made in another tab is not overwritten. */
	updatedAt: string;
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
	/** Null while the client is only a prospect. */
	customerId: string | null;
	steps: ClientStep[];
	orders: ClientOrderView[];
	folios: string[];
	source: string | null;
	/** The lead that «Le interesa» and «No compró» change; null once it became an order. */
	openLead: { id: string; leadCode: string; stage: LeadStage } | null;
	history: ClientHistoryEntry[];
	/** Summaries of the chats, the latest first; null when they could not be read. */
	conversations: LeadConversation[] | null;
}

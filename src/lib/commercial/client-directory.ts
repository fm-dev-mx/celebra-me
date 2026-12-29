/**
 * Joins leads, customers and orders into one entry per person and answers the list of the single
 * sales screen: filters, counts, search and order. Pure: the rows come from
 * `client-directory.service.ts`.
 */
import {
	deriveLeadJourney,
	deriveOrderJourney,
	type ClientActionKind,
	type ClientJourney,
} from '@/lib/commercial/client-journey';
import {
	CLIENT_PAGE_SIZE,
	type ClientAction,
	type ClientDetail,
	type ClientFilter,
	type ClientHistoryEntry,
	type ClientList,
	type ClientOrderView,
	type ClientSearchIssue,
	type ClientSummary,
	newOrderHref,
	type OrderWork,
	workHref,
} from '@/lib/commercial/client-view';
import {
	LEAD_LOST_REASON_LABELS,
	type LeadLostReason,
	type LeadStage,
} from '@/lib/commercial/lead-record';
import { daysUntil } from '@/lib/commercial/order-follow-up';
import type {
	InvitationDataRequestStatus,
	LinkedInvitationStatus,
} from '@/lib/commercial/order-stages';
import type { SalesOrderStatus } from '@/lib/commercial/orders.repository';
import { normalizeCommercialEmail, normalizeCommercialPhone } from '@/lib/commercial/phone';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
import { formatMxn } from '@/lib/shared/dashboard-format';
import { labelLeadChannel } from '@/lib/tracking/commercial-presentation';
import { commercialDate } from '@/lib/tracking/commercial-period';

export interface DirectoryLead {
	id: string;
	leadCode: string;
	customerId: string | null;
	name: string | null;
	email: string | null;
	phone: string | null;
	phoneE164: string | null;
	eventType: string | null;
	eventDate: string | null;
	channel: string | null;
	source: string | null;
	stage: LeadStage;
	lostReason: LeadLostReason | null;
	isPastSale: boolean;
	createdAt: string;
	stageChangedAt: string | null;
	qualifiedAt: string | null;
	lostAt: string | null;
}

export interface DirectoryCustomer {
	id: string;
	name: string | null;
	email: string | null;
	phoneE164: string | null;
	createdFromLeadId: string | null;
	/** MXN in favor for recommending someone. */
	referralCredit: number;
	createdAt: string;
}

export interface DirectoryOrder {
	id: string;
	orderNumber: string;
	customerId: string;
	leadId: string | null;
	status: SalesOrderStatus;
	eventType: string | null;
	eventDate: string | null;
	packageName: string | null;
	totalAmount: number;
	amountPaid: number;
	isCourtesy: boolean;
	isPastSale: boolean;
	createdAt: string;
	soldAt: string | null;
	cancelledAt: string | null;
	dataRequestStatus: InvitationDataRequestStatus | null;
	dataSubmittedAt: string | null;
	invitationId: string | null;
	invitationStatus: LinkedInvitationStatus | null;
	invitationPaid: boolean | null;
	packageId: string | null;
	saleSource: SaleSource | null;
	cancelReason: string | null;
	refundedAmount: number;
	/** Referral credit this order gave to whoever recommended it; cancelling takes it back. */
	referrerCreditAwarded?: number;
	updatedAt: string;
}

export interface DirectoryRows {
	leads: DirectoryLead[];
	customers: DirectoryCustomer[];
	orders: DirectoryOrder[];
}

/** Days a prospect stays in «Por atender» after writing or changing stage. */
const PROSPECT_ATTENTION_DAYS = 7;
const URGENT_EVENT_DAYS = 7;

interface OrderEntry {
	order: DirectoryOrder;
	journey: ClientJourney;
}

interface LeadEntry {
	lead: DirectoryLead;
	journey: ClientJourney;
}

export interface ClientEntry {
	summary: ClientSummary;
	referralCredit: number;
	journey: ClientJourney;
	orders: OrderEntry[];
	openLead: DirectoryLead | null;
	leads: DirectoryLead[];
	isUnidentified: boolean;
	isProspect: boolean;
	needsAttention: boolean;
	urgency: number;
	search: { text: string; phones: string[] };
}

interface Group {
	customer: DirectoryCustomer | null;
	leads: DirectoryLead[];
	orders: DirectoryOrder[];
}

const leadPhone = (lead: DirectoryLead) =>
	normalizeCommercialPhone(lead.phoneE164 ?? undefined)?.e164 ??
	normalizeCommercialPhone(lead.phone ?? undefined)?.e164;
const leadEmail = (lead: DirectoryLead) => normalizeCommercialEmail(lead.email ?? undefined);
const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) =>
	b.createdAt.localeCompare(a.createdAt);

interface Contact {
	phone?: string;
	email?: string;
}

interface LeadContact extends Contact {
	lead: DirectoryLead;
}

/** Who holds each exact phone and email. */
class ContactOwners {
	private readonly phones = new Map<string, Set<Group>>();
	private readonly emails = new Map<string, Set<Group>>();

	add({ phone, email }: Contact, group: Group): void {
		if (phone) this.phones.set(phone, (this.phones.get(phone) ?? new Set()).add(group));
		if (email) this.emails.set(email, (this.emails.get(email) ?? new Set()).add(group));
	}

	find({ phone, email }: Contact): Set<Group> {
		return new Set([
			...((phone && this.phones.get(phone)) || []),
			...((email && this.emails.get(email)) || []),
		]);
	}
}

/** The different values of `other` seen with each value of `key`; a missing one counts too. */
function collect(contacts: Contact[], key: keyof Contact, other: keyof Contact) {
	const values = new Map<string, Set<string | undefined>>();
	for (const contact of contacts) {
		const value = contact[key];
		if (value) values.set(value, (values.get(value) ?? new Set()).add(contact[other]));
	}
	return values;
}

/**
 * One group per person. Explicit links decide first, then an exact phone or email; a phone and an
 * email of two different people join nothing. Names are never compared.
 */
function groupByPerson(rows: DirectoryRows): Group[] {
	const groups: Group[] = [];
	const byCustomer = new Map<string, Group>();
	const owners = new ContactOwners();
	const customerOfLead = new Map<string, string>();

	const groupOfCustomer = (id: string): Group => {
		const existing = byCustomer.get(id);
		if (existing) return existing;
		const group: Group = { customer: null, leads: [], orders: [] };
		byCustomer.set(id, group);
		groups.push(group);
		return group;
	};

	for (const customer of rows.customers) {
		const group = groupOfCustomer(customer.id);
		group.customer = customer;
		const phone = normalizeCommercialPhone(customer.phoneE164 ?? undefined)?.e164;
		const email = normalizeCommercialEmail(customer.email ?? undefined);
		owners.add({ phone, email }, group);
		if (customer.createdFromLeadId) customerOfLead.set(customer.createdFromLeadId, customer.id);
	}
	for (const order of rows.orders) {
		groupOfCustomer(order.customerId).orders.push(order);
		if (order.leadId) customerOfLead.set(order.leadId, order.customerId);
	}

	const loose: DirectoryLead[] = [];
	for (const lead of rows.leads) {
		const customerId = lead.customerId ?? customerOfLead.get(lead.id);
		if (customerId) {
			const group = groupOfCustomer(customerId);
			group.leads.push(lead);
			owners.add({ phone: leadPhone(lead), email: leadEmail(lead) }, group);
		} else loose.push(lead);
	}
	joinLooseLeads(loose, groups, owners);
	return groups;
}

/**
 * Leads without a link. The exact phone or email of one client, or of its linked leads, decides;
 * the rest are compared among themselves. A lead whose phone and email lead to different people
 * joins neither. The order of the rows never changes the result.
 */
function joinLooseLeads(leads: DirectoryLead[], groups: Group[], owners: ContactOwners): void {
	const contacts = leads.map((lead) => ({
		lead,
		phone: leadPhone(lead),
		email: leadEmail(lead),
	}));
	const unmatched: LeadContact[] = [];
	const apart: LeadContact[] = [];
	for (const contact of contacts) {
		const matches = owners.find(contact);
		if (matches.size === 1) [...matches][0].leads.push(contact.lead);
		else (matches.size ? apart : unmatched).push(contact);
	}

	const emailsOfPhone = collect(unmatched, 'phone', 'email');
	const phonesOfEmail = collect(unmatched, 'email', 'phone');
	const isBridge = ({ phone, email }: LeadContact) =>
		Boolean(phone && email) &&
		emailsOfPhone.get(phone!)!.size > 1 &&
		phonesOfEmail.get(email!)!.size > 1;

	const people = new ContactOwners();
	const pairs = new Map<string, Group>();
	const addGroup = (): Group => {
		const group: Group = { customer: null, leads: [], orders: [] };
		groups.push(group);
		return group;
	};
	for (const contact of unmatched) {
		if (isBridge(contact)) {
			apart.push(contact);
			continue;
		}
		const group = [...people.find(contact)][0] ?? addGroup();
		group.leads.push(contact.lead);
		people.add(contact, group);
	}
	for (const { lead, phone, email } of apart) {
		const pair = JSON.stringify([phone, email]);
		const group = pairs.get(pair) ?? addGroup();
		pairs.set(pair, group);
		group.leads.push(lead);
	}
}

const ACTION_LABELS: Record<ClientActionKind, string> = {
	register_order: 'Registrar pedido',
	confirm_quote: 'Confirmar pedido',
	request_data: 'Pedir datos',
	finish_design: 'Terminar diseño',
	register_payment: 'Registrar pago',
	deliver: 'Marcar como pagada y entregar',
};

/** An order without its invitation is finished from its data, which opens the draft. */
const ACTION_WORKS: Record<Exclude<ClientActionKind, 'register_order'>, OrderWork> = {
	confirm_quote: 'confirmar',
	request_data: 'datos',
	finish_design: 'datos',
	register_payment: 'pago',
	deliver: 'datos',
};

/** Where it is done: on this same screen, or in the editor once the order has its invitation. */
function buildAction(
	kind: ClientActionKind,
	clientKey: string,
	order: DirectoryOrder | null,
): ClientAction {
	const label = ACTION_LABELS[kind];
	if (kind === 'register_order' || !order) return { kind, label, href: newOrderHref(clientKey) };
	if ((kind === 'deliver' || kind === 'finish_design') && order.invitationId)
		return {
			kind,
			label,
			href: `/dashboard/invitaciones/${encodeURIComponent(order.invitationId)}`,
		};
	return { kind, label, href: workHref(clientKey, ACTION_WORKS[kind], order.id) };
}

const byEventDate = (a: string | null, b: string | null) =>
	(a ?? '9999-12-31').localeCompare(b ?? '9999-12-31');

/** The order that asks for something comes first, by its event; then the open and newest one. */
function compareOrders(a: OrderEntry, b: OrderEntry): number {
	const rank = ({ journey }: OrderEntry) =>
		journey.action ? 0 : journey.overpaid ? 1 : journey.closed ? 3 : 2;
	return (
		rank(a) - rank(b) ||
		(a.journey.action ? byEventDate(a.order.eventDate, b.order.eventDate) : 0) ||
		newestFirst(a.order, b.order)
	);
}

/** A lead still waiting for an order: neither its own nor one made after it wrote. */
function findOpenLead(leads: LeadEntry[], orders: OrderEntry[]): LeadEntry | null {
	const live = orders.filter(({ journey }) => !journey.closed).map(({ order }) => order);
	return (
		leads.find(
			({ lead, journey }) =>
				journey.action !== null &&
				!live.some(
					(order) =>
						order.leadId === lead.id ||
						(!order.isPastSale && order.createdAt >= lead.createdAt),
				),
		) ?? null
	);
}

const DAY_MS = 86_400_000;

function isRecentLead(lead: DirectoryLead, now: Date): boolean {
	const last = Date.parse(lead.stageChangedAt ?? lead.createdAt);
	return now.getTime() - last <= PROSPECT_ATTENTION_DAYS * DAY_MS;
}

/** Lower comes first: events within the week, people who just wrote, then the rest. */
function urgencyOf(order: DirectoryOrder | null, today: string): number {
	if (!order) return 1;
	const near = order.eventDate && daysUntil(order.eventDate, today) <= URGENT_EVENT_DAYS;
	return near ? 0 : 2;
}

function searchIndex(group: Group): ClientEntry['search'] {
	const { customer, leads, orders } = group;
	const texts = [
		customer?.name,
		customer?.email,
		...leads.flatMap((lead) => [lead.name, lead.email, lead.leadCode]),
		...orders.map((order) => order.orderNumber),
	];
	const phones = [customer?.phoneE164, ...leads.map((lead) => lead.phoneE164 ?? lead.phone)];
	return {
		text: foldText(texts.filter(Boolean).join(' ')),
		phones: phones.map((phone) => (phone ?? '').replace(/\D/g, '')).filter(Boolean),
	};
}

const EMPTY_JOURNEY_LEAD = { stage: 'new', eventDate: null, isPastSale: false } as const;

/** The order or lead the card talks about: an order that asks for something, else the open lead. */
interface Focus {
	order: DirectoryOrder | null;
	lead: DirectoryLead | null;
	journey: ClientJourney;
}

function pickFocus(
	orders: OrderEntry[],
	leads: LeadEntry[],
	open: LeadEntry | null,
	today: string,
): Focus {
	const [first] = orders;
	if (first && (first.journey.action !== null || first.journey.overpaid || !open))
		return { order: first.order, lead: null, journey: first.journey };
	const entry = open ?? leads[0];
	if (entry) return { order: null, ...entry };
	const journey: ClientJourney = {
		...deriveLeadJourney(EMPTY_JOURNEY_LEAD, today),
		status: { label: 'Sin pedido', tone: 'neutral' },
	};
	return { order: null, lead: null, journey };
}

/** What the customer record says, completed with the newest lead that knows it. */
function contactOf(
	customer: DirectoryCustomer | null,
	leads: DirectoryLead[],
): Pick<ClientSummary, 'name' | 'phone' | 'email'> {
	const phones = leads.map((lead) => leadPhone(lead) ?? lead.phone);
	return {
		name: customer?.name || leads.find((lead) => lead.name)?.name || null,
		phone: customer?.phoneE164 || phones.find(Boolean) || null,
		email: customer?.email || leads.find((lead) => lead.email)?.email || null,
	};
}

const eventOf = (
	source: DirectoryOrder | DirectoryLead | null,
): Pick<ClientSummary, 'eventType' | 'eventDate'> => ({
	eventType: source?.eventType ?? null,
	eventDate: source?.eventDate ?? null,
});

function lastActivityOf({ customer, leads, orders }: Group): string {
	return [
		customer?.createdAt ?? '',
		...leads.map((lead) => lead.stageChangedAt ?? lead.createdAt),
		...orders.map((order) => order.createdAt),
	].reduce((last, at) => (at > last ? at : last));
}

const hasNoIdentity = (lead: DirectoryLead) => !lead.name?.trim() && !lead.phone && !lead.phoneE164;

function needsAttention(focus: Focus, open: LeadEntry | null, now: Date): boolean {
	if (focus.order) return focus.journey.action !== null || focus.journey.overpaid;
	return open !== null && isRecentLead(open.lead, now);
}

function toEntry(group: Group, now: Date): ClientEntry {
	const today = commercialDate(now);
	const leads = [...group.leads].sort(newestFirst);
	const orders = group.orders
		.map((order) => ({ order, journey: deriveOrderJourney(order, today) }))
		.sort(compareOrders);
	const leadEntries = leads.map((lead) => ({ lead, journey: deriveLeadJourney(lead, today) }));
	const open = findOpenLead(leadEntries, orders);
	const focus = pickFocus(orders, leadEntries, open, today);
	const { journey, order, lead } = focus;

	const customerId = group.customer?.id ?? orders[0]?.order.customerId ?? null;
	const isUnidentified = !customerId && leads.every(hasNoIdentity);
	const key = customerId ?? leads[leads.length - 1].id;
	return {
		summary: {
			key,
			...contactOf(group.customer, leads),
			folio: (lead ?? leads[0])?.leadCode ?? null,
			orderNumber: order?.orderNumber ?? null,
			...eventOf(order ?? lead),
			lastActivityAt: lastActivityOf(group),
			status: journey.status,
			payment: journey.payment,
			action: journey.action && buildAction(journey.action, key, order),
			balanceDue: orders.reduce((sum, entry) => sum + entry.journey.balanceDue, 0),
		},
		referralCredit: group.customer?.referralCredit ?? 0,
		journey,
		orders,
		openLead: open?.lead ?? null,
		leads,
		isUnidentified,
		isProspect:
			open !== null || orders.some((entry) => entry.journey.action === 'confirm_quote'),
		needsAttention: !isUnidentified && needsAttention(focus, open, now),
		urgency: urgencyOf(order, today),
		search: searchIndex(group),
	};
}

export function buildClientDirectory(rows: DirectoryRows, now: Date): ClientEntry[] {
	return groupByPerson(rows)
		.filter((group) => group.customer || group.leads.length || group.orders.length)
		.map((group) => toEntry(group, now));
}

function foldText(value: string): string {
	return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const PHONE_SHAPE = /^[\d\s()+.-]+$/;
/** Fewer digits would match by accident. */
const MIN_PHONE_DIGITS = 4;

function matchesSearch(entry: ClientEntry, query: string): boolean {
	if (PHONE_SHAPE.test(query)) {
		const digits = query.replace(/\D/g, '').slice(-10);
		if (
			digits.length >= MIN_PHONE_DIGITS &&
			entry.search.phones.some((p) => p.includes(digits))
		)
			return true;
	}
	const words = foldText(query).split(/\s+/).filter(Boolean);
	return words.length > 0 && words.every((word) => entry.search.text.includes(word));
}

/** Why a search found nobody, when the text itself explains it. */
function searchIssueOf(query: string): ClientSearchIssue {
	if (/^CM-/i.test(query)) return 'unknown_folio';
	const digits = query.replace(/\D/g, '');
	if (PHONE_SHAPE.test(query) && digits.length > 0 && digits.length < 10)
		return 'incomplete_phone';
	return 'no_match';
}

const FILTERS: Record<ClientFilter, (entry: ClientEntry) => boolean> = {
	'por-atender': (entry) => entry.needsAttention,
	prospectos: (entry) => !entry.isUnidentified && entry.isProspect,
	'por-cobrar': (entry) => entry.summary.balanceDue > 0,
	todas: (entry) => !entry.isUnidentified,
};

const recentFirst = (a: ClientEntry, b: ClientEntry) =>
	b.summary.lastActivityAt.localeCompare(a.summary.lastActivityAt) ||
	a.summary.key.localeCompare(b.summary.key);

const SORTS: Partial<Record<ClientFilter, (a: ClientEntry, b: ClientEntry) => number>> = {
	'por-atender': (a, b) =>
		a.urgency - b.urgency ||
		(a.urgency === 1 ? 0 : byEventDate(a.summary.eventDate, b.summary.eventDate)) ||
		recentFirst(a, b),
	'por-cobrar': (a, b) =>
		byEventDate(a.summary.eventDate, b.summary.eventDate) || recentFirst(a, b),
};

function findNextEvent(entries: ClientEntry[], today: string): ClientList['nextEvent'] {
	const upcoming = entries
		.flatMap((entry) =>
			entry.orders
				.filter(({ journey }) => !journey.closed && journey.action !== 'confirm_quote')
				.map(({ order }) => ({
					key: entry.summary.key,
					name: entry.summary.name ?? order.orderNumber,
					eventDate: order.eventDate ?? '',
				})),
		)
		.filter(({ eventDate }) => eventDate !== '' && daysUntil(eventDate, today) >= 0)
		.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
	return upcoming[0] ?? null;
}

/**
 * One page of the list. Every filter runs over all the clients before the page is cut, so a debt
 * is never hidden behind it. A search covers everyone, unidentified folios included.
 */
export function listClients(
	entries: ClientEntry[],
	input: { filter: ClientFilter; query: string; offset: number; now: Date },
): Omit<ClientList, 'currentPrice'> {
	const query = input.query.trim();
	const found = query
		? entries.filter((entry) => matchesSearch(entry, query))
		: entries.filter(FILTERS[input.filter]);
	found.sort(query ? recentFirst : (SORTS[input.filter] ?? recentFirst));
	const end = input.offset + CLIENT_PAGE_SIZE;
	const count = (filter: ClientFilter) => entries.filter(FILTERS[filter]).length;
	return {
		items: found.slice(input.offset, end).map((entry) => entry.summary),
		total: found.length,
		nextOffset: end < found.length ? end : null,
		counts: {
			'por-atender': count('por-atender'),
			prospectos: count('prospectos'),
			'por-cobrar': count('por-cobrar'),
			todas: count('todas'),
		},
		nextEvent: findNextEvent(entries, commercialDate(input.now)),
		searchIssue: query && found.length === 0 ? searchIssueOf(query) : null,
	};
}

/** Finds a client by customer, lead or order id, or by folio or order number. */
export function findClient(entries: ClientEntry[], reference: string): ClientEntry | null {
	const code = reference.toUpperCase();
	return (
		entries.find(
			(entry) =>
				entry.summary.key === reference ||
				entry.leads.some((lead) => lead.id === reference || lead.leadCode === code) ||
				entry.orders.some(
					({ order }) => order.id === reference || order.orderNumber === code,
				),
		) ?? null
	);
}

function toOrderView(
	{ order, journey }: OrderEntry,
	clientKey: string,
	primaryId: string | null,
): ClientOrderView {
	return {
		id: order.id,
		orderNumber: order.orderNumber,
		packageName: order.packageName,
		eventType: order.eventType,
		eventDate: order.eventDate,
		totalAmount: order.totalAmount,
		amountPaid: order.amountPaid,
		balanceDue: journey.balanceDue,
		orderStatus: order.status,
		packageId: order.packageId,
		saleSource: order.saleSource,
		soldAt: order.soldAt,
		isPastSale: order.isPastSale,
		invitationId: order.invitationId,
		referrerCreditAwarded: order.referrerCreditAwarded,
		updatedAt: order.updatedAt,
		status: journey.status,
		payment: journey.payment,
		action:
			journey.action && order.id !== primaryId
				? buildAction(journey.action, clientKey, order)
				: null,
	};
}

function buildHistory(entry: ClientEntry): ClientHistoryEntry[] {
	const history: ClientHistoryEntry[] = [];
	const add = (at: string | null, text: string) => {
		if (at) history.push({ at, text });
	};
	for (const lead of entry.leads) {
		add(lead.createdAt, `Escribió por ${labelLeadChannel(lead.channel)} (${lead.leadCode})`);
		add(lead.qualifiedAt, `Le interesa (${lead.leadCode})`);
		if (lead.stage === 'lost') {
			const reason = lead.lostReason ? `: ${LEAD_LOST_REASON_LABELS[lead.lostReason]}` : '';
			add(lead.lostAt, `No compró${reason}`);
		}
	}
	for (const { order } of entry.orders) {
		add(
			order.isPastSale ? (order.soldAt ?? order.createdAt) : order.createdAt,
			`Hizo su pedido ${order.orderNumber}`,
		);
		add(order.dataSubmittedAt, `Envió los datos de ${order.orderNumber}`);
		add(
			order.cancelledAt,
			[
				`Se canceló ${order.orderNumber}`,
				order.cancelReason && `: ${order.cancelReason}`,
				order.refundedAmount > 0 && ` · se devolvieron ${formatMxn(order.refundedAmount)}`,
			]
				.filter(Boolean)
				.join(''),
		);
	}
	return history.sort((a, b) => b.at.localeCompare(a.at));
}

export function toClientDetail(entry: ClientEntry): ClientDetail {
	const primaryId =
		entry.orders.find(({ order }) => order.orderNumber === entry.summary.orderNumber)?.order
			.id ?? null;
	return {
		client: entry.summary,
		customerId: entry.leads.some(({ id }) => id === entry.summary.key)
			? null
			: entry.summary.key,
		referralCredit: entry.referralCredit,
		steps: entry.journey.steps,
		orders: entry.orders.map((item) => toOrderView(item, entry.summary.key, primaryId)),
		folios: entry.leads.map((lead) => lead.leadCode),
		source: entry.leads.find((lead) => lead.source)?.source ?? null,
		openLead: entry.openLead
			? {
					id: entry.openLead.id,
					leadCode: entry.openLead.leadCode,
					stage: entry.openLead.stage,
				}
			: null,
		history: buildHistory(entry),
	};
}

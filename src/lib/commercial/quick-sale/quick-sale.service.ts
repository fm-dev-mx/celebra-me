/**
 * Quick sale registry: one form records a sale (customer, order and first payment) in one step,
 * optionally linked to an invitation. Server-only.
 */
import { ApiError } from '@/lib/rsvp/core/errors';
import { safeErr } from '@/lib/server/safe-error';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { findCommercialCustomerById } from '@/lib/commercial/customer.repository';
import { createCommercialCustomer, findContactConflict } from '@/lib/commercial/customer.service';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import {
	skipLeadEventsOfTestSale,
	syncLeadCardFromOrder,
} from '@/lib/commercial/lead-card-sync.service';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';
import {
	createCommercialSalesOrder,
	markCommercialOrderDepositPaid,
	registerCommercialOrderPayment,
	type CommercialOrderServiceOptions,
} from '@/lib/commercial/orders.service';
import {
	findSalesOrderByIdempotencyKey,
	type SalesOrder,
} from '@/lib/commercial/orders.repository';
import type { CommercialCustomer, CommercialLeadCandidate } from '@/lib/commercial/customer.types';
import { findInvitationById } from '@/lib/intake/repositories/invitation.repository';
import {
	CUSTOM_PACKAGE_NAME,
	SALE_SOURCES,
	findQuickSalePackage,
	priceQuickSale,
	type CustomerChoice,
	type SaleSource,
} from './sale-sources';
import { findLeadCustomer, findLeadForSale, isSameCustomer } from './sale-lead.service';
import { rpcError } from './sale-rpc-error';
import { buildSalesSummary, type QuickSaleRecord, type SalesSummary } from './sales-summary';

export interface RegisterQuickSaleInput {
	invitationId?: string;
	customerName: string;
	customerPhone?: string;
	customerEmail?: string;
	/** Whose sale it is when the email and the phone belong to different customers. */
	customerId?: string;
	/** Folio (CM-XXXXXX) of the client's card; the sale moves that card. */
	leadCode?: string;
	eventType: string;
	packageId: string;
	chargedAmount: number;
	amountPaid: number;
	/** `YYYY-MM-DD`. */
	soldAt: string;
	saleSource?: SaleSource;
	isRetroactive: boolean;
	idempotencyKey: string;
	/**
	 * Records a past sale that was cancelled (the client dropped out or never paid). Only a past
	 * sale with nothing paid can be registered this way.
	 */
	cancelReason?: string;
}

export interface RegisteredQuickSale {
	orderId: string;
	orderNumber: string;
	/** An earlier request with the same key had already saved this sale. */
	replayed?: boolean;
	/** What the sale did to the client's card; the sale is saved whatever it says. */
	leadCard: LeadCardSync;
}

type SavedQuickSale = Omit<RegisteredQuickSale, 'leadCard'>;

export interface QuickSaleContext {
	actorId: string;
	options?: CommercialOrderServiceOptions;
}

const COMMERCIAL_DAY = new Intl.DateTimeFormat('en-CA', {
	timeZone: COMMERCIAL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});

/** Today's calendar day (`YYYY-MM-DD`) in business time. */
export function todayInCommercialZone(now: Date = new Date()): string {
	return COMMERCIAL_DAY.format(now);
}

/**
 * Noon UTC keeps the calendar day in business time whatever the server time zone is. A day after
 * today is refused, and today never lands later than now.
 */
export function saleDateToTimestamp(date: string, now: Date = new Date()): string {
	if (date > todayInCommercialZone(now)) {
		throw new ApiError(400, 'bad_request', 'La fecha no puede ser posterior a hoy.');
	}
	const noon = new Date(`${date}T12:00:00.000Z`);
	return (noon > now ? now : noon).toISOString();
}

function money(value: number): number {
	return Math.round(value * 100) / 100;
}

interface OrderKeyRow {
	id: string;
	order_number: string;
	idempotency_key: string | null;
}

async function findOrderForInvitation(invitationId: string): Promise<OrderKeyRow | null> {
	const rows = await supabaseRestRequest<OrderKeyRow[]>({
		pathWithQuery: `sales_orders?invitation_id=eq.${encodeURIComponent(invitationId)}&select=id,order_number,idempotency_key&limit=1`,
		useServiceRole: true,
	});
	return rows[0] ?? null;
}

async function assertInvitationAvailable(
	invitationId: string,
	allowed: { orderId?: string; idempotencyKey?: string },
): Promise<void> {
	const invitation = await findInvitationById(invitationId, true);
	if (!invitation) throw new ApiError(404, 'not_found', 'No se encontró la invitación.');
	const existing = await findOrderForInvitation(invitationId);
	if (!existing) return;
	if (allowed.orderId && existing.id === allowed.orderId) return;
	if (allowed.idempotencyKey && existing.idempotency_key === allowed.idempotencyKey) return;
	throw new ApiError(
		409,
		'invitation_already_sold',
		`Esta invitación ya tiene la venta ${existing.order_number}.`,
	);
}

/**
 * A past sale may be registered as already cancelled (the client dropped out or never paid).
 * Returns the trimmed reason, or undefined for an ordinary sale.
 */
function cancelledSaleReason(input: RegisterQuickSaleInput): string | undefined {
	if (input.cancelReason === undefined) return undefined;
	if (!input.isRetroactive) {
		throw new ApiError(400, 'bad_request', 'Solo una venta pasada se registra como cancelada.');
	}
	if (input.amountPaid > 0) {
		throw new ApiError(
			400,
			'bad_request',
			'Una venta cancelada se registra sin pagos. Si hubo reembolso, regístrela pagada y luego cancélela.',
		);
	}
	const reason = input.cancelReason.trim();
	if (reason.length < 3) {
		throw new ApiError(400, 'bad_request', 'Escriba el motivo de la cancelación.');
	}
	return reason;
}

/** Saves the sale and then moves the client's card, also when a retry finds the sale saved. */
export async function registerQuickSale(
	input: RegisterQuickSaleInput,
	context: QuickSaleContext,
): Promise<RegisteredQuickSale> {
	const saved = await saveQuickSale(input, context);
	return { ...saved, leadCard: await syncLeadCardFromOrder(saved.orderId, { reopen: true }) };
}

async function saveQuickSale(
	input: RegisterQuickSaleInput,
	context: QuickSaleContext,
): Promise<SavedQuickSale> {
	const pkg = findQuickSalePackage(input.packageId);
	if (!pkg) throw new ApiError(400, 'bad_request', 'Elija un paquete.');
	if (!input.isRetroactive && input.chargedAmount <= 0) {
		throw new ApiError(400, 'bad_request', 'Escriba el precio cobrado.');
	}
	if (input.amountPaid < 0 || input.chargedAmount < 0) {
		throw new ApiError(400, 'bad_request', 'Los montos no pueden ser negativos.');
	}
	if (input.amountPaid > input.chargedAmount) {
		throw new ApiError(400, 'bad_request', 'Lo pagado no puede ser mayor al precio cobrado.');
	}
	const saleSource = input.saleSource ?? 'unknown';
	if (!SALE_SOURCES.includes(saleSource)) {
		throw new ApiError(400, 'bad_request', 'Elija el origen de la venta.');
	}
	const cancelReason = cancelledSaleReason(input);
	const soldAt = saleDateToTimestamp(input.soldAt);

	// Looked up before anything is written: without a phone or email every attempt would create
	// another customer, and the order would then clash with its own key.
	const replayed = await findSalesOrderByIdempotencyKey(input.idempotencyKey);
	if (replayed) return resumeSavedSale(replayed, input, cancelReason, context);

	if (input.invitationId) {
		await assertInvitationAvailable(input.invitationId, {
			idempotencyKey: input.idempotencyKey,
		});
	}

	// Checked before anything is written, so a wrong folio never leaves a sale behind.
	const lead = input.leadCode ? await findLeadForSale(input.leadCode) : null;
	const customer = await resolveSaleCustomer(
		input,
		lead,
		input.isRetroactive || saleSource === 'past_client',
	);

	const pricing = priceQuickSale(pkg.id, input.chargedAmount);
	const order = await createCommercialSalesOrder(
		{
			customerId: customer.id,
			leadId: lead?.id,
			status: 'confirmed',
			eventType: input.eventType,
			packageId: pkg.id === 'custom' ? undefined : pkg.id,
			packageName: pkg.id === 'custom' ? CUSTOM_PACKAGE_NAME : pkg.name,
			totalAmount: pricing.listAmount,
			// An explicit discount (even 0) prices the order exactly as charged: no referral
			// discount or credit is applied on top. A retroactive sale with no known price passes
			// none, because an explicit discount floors the net total at 1.
			discountAmount: pricing.listAmount > 0 ? pricing.discountAmount : undefined,
			createdBy: context.actorId,
			idempotencyKey: input.idempotencyKey,
			isPastSale: input.isRetroactive,
			allowUnknownPrice: input.isRetroactive,
			soldAt,
			saleSource,
			invitationId: input.invitationId,
		},
		context.options,
	).catch(async (error: unknown) => {
		// The same attempt sent twice at once: the other request saved the sale first.
		const winner = await findSalesOrderByIdempotencyKey(input.idempotencyKey);
		if (winner) return { ...winner, wasCreated: false };
		// Two requests raced for the same invitation; the unique index let only one through.
		const message = error instanceof Error ? error.message : '';
		if (/23505|duplicate key/i.test(message) && message.includes('invitation_id')) {
			throw new ApiError(
				409,
				'invitation_already_sold',
				'Esta invitación ya tiene una venta.',
			);
		}
		throw error;
	});

	if (order.wasCreated === false) return resumeSavedSale(order, input, cancelReason, context);
	return completeSale(order, input, cancelReason, context);
}

/** The card's own customer when it has one; otherwise the one found or created by contact. */
async function resolveSaleCustomer(
	input: RegisterQuickSaleInput,
	lead: CommercialLeadCandidate | null,
	isPastClient: boolean,
): Promise<CommercialCustomer> {
	if (lead?.customerId && !input.customerId && input.customerEmail && input.customerPhone) {
		// The card's owner has only one of the two contacts, and the other is someone else's.
		const matches = await findContactConflict({
			email: input.customerEmail,
			phone: input.customerPhone,
		});
		if (matches?.some(({ id }) => id === lead.customerId)) chosenCustomer(matches, undefined);
	}
	const leadCustomer = lead && (await findLeadCustomer(lead, input, isPastClient));
	if (leadCustomer) return leadCustomer;
	const result = await createCommercialCustomer({
		displayName: input.customerName,
		email: input.customerEmail,
		phone: input.customerPhone,
		isPastClient,
		createdFromLeadId: lead?.id,
	});
	return result.outcome === 'conflict'
		? chosenCustomer(result.matches, input.customerId)
		: result.customer;
}

/** Records the first payment, or the cancellation, that follows a saved order. */
async function completeSale(
	order: SalesOrder,
	input: RegisterQuickSaleInput,
	cancelReason: string | undefined,
	context: QuickSaleContext,
): Promise<SavedQuickSale> {
	if (input.amountPaid > 0 && order.amountPaid === 0) {
		await markCommercialOrderDepositPaid(
			{
				orderId: order.id,
				amountPaid: input.amountPaid,
				paidAt: saleDateToTimestamp(input.soldAt),
				actorId: context.actorId,
				idempotencyKey: `${input.idempotencyKey}:payment`,
			},
			context.options,
		);
	}
	if (cancelReason) {
		await cancelOrder(order.id, { reason: cancelReason, refundedAmount: 0 }, context);
	}
	return { orderId: order.id, orderNumber: order.orderNumber };
}

async function belongsToAnotherCustomer(
	order: SalesOrder,
	input: RegisterQuickSaleInput,
): Promise<boolean> {
	if (input.customerId) return order.customerId !== input.customerId;
	const customer = await findCommercialCustomerById(order.customerId);
	return !customer || !isSameCustomer(customer, input);
}

/**
 * The same attempt arrived again. The saved sale is returned as it is, finishing only the payment
 * or the cancellation an interrupted attempt left out. Both are refused when the price changed
 * since then: they would land on a sale the person is no longer looking at. A sale of another
 * customer is never returned, because the one just written would be lost.
 */
async function resumeSavedSale(
	order: SalesOrder,
	input: RegisterQuickSaleInput,
	cancelReason: string | undefined,
	context: QuickSaleContext,
): Promise<SavedQuickSale> {
	const saved = { orderId: order.id, orderNumber: order.orderNumber, replayed: true };
	const isCancelled = order.status === 'cancelled';
	const isUnfinished =
		!isCancelled && (cancelReason || (input.amountPaid > 0 && order.amountPaid === 0));
	if (
		(isUnfinished && money(order.totalAmount) !== money(input.chargedAmount)) ||
		(await belongsToAnotherCustomer(order, input))
	) {
		throw new ApiError(
			409,
			'sale_already_saved',
			`La venta ${order.orderNumber} ya quedó guardada con otros datos. Búsquela por ese número en la lista para corregirla, cancelarla o registrar su pago.`,
		);
	}
	if (!isCancelled) await completeSale(order, input, cancelReason, context);
	return saved;
}

/**
 * The email and the phone belong to two customers. Only the person recording the sale knows whose
 * it is, so nothing is saved until the request names one of them.
 */
function chosenCustomer(
	[byEmail, byPhone]: CommercialCustomer[],
	customerId: string | undefined,
): CommercialCustomer {
	const chosen = [byEmail, byPhone].find((customer) => customer.id === customerId);
	if (chosen) return chosen;
	throw new ApiError(
		409,
		'customer_conflict',
		`El correo es de ${byEmail.displayName} y el WhatsApp es de ${byPhone.displayName}. Elija de quién es la venta o corrija el contacto.`,
		{
			customers: [
				{ id: byEmail.id, name: byEmail.displayName, matchedBy: 'email' },
				{ id: byPhone.id, name: byPhone.displayName, matchedBy: 'phone' },
			] satisfies CustomerChoice[],
		},
	);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

type Embedded<T> = T | T[] | null;

function firstEmbedded<T>(value: Embedded<T> | undefined): T | null {
	if (Array.isArray(value)) return value[0] ?? null;
	return value ?? null;
}

interface QuickSaleRow {
	id: string;
	order_number: string;
	status: string;
	event_type: string;
	package_id: string | null;
	package_name: string | null;
	total_amount: number | string;
	discount_amount: number | string | null;
	amount_paid: number | string | null;
	refunded_amount: number | string | null;
	sale_source: SaleSource | null;
	is_past_sale: boolean | null;
	is_courtesy: boolean | null;
	sold_at: string | null;
	confirmed_at: string | null;
	created_at: string;
	cancelled_at: string | null;
	cancel_reason: string | null;
	invitation_id: string | null;
	customer_id: string | null;
	customers?: Embedded<{ display_name: string | null }>;
	invitations?: Embedded<{ title: string | null }>;
}

const QUICK_SALE_SELECT = [
	'id',
	'order_number',
	'status',
	'event_type',
	'package_id',
	'package_name',
	'total_amount',
	'discount_amount',
	'amount_paid',
	'refunded_amount',
	'sale_source',
	'is_past_sale',
	'is_courtesy',
	'sold_at',
	'confirmed_at',
	'created_at',
	'cancelled_at',
	'cancel_reason',
	'invitation_id',
	'customer_id',
	'customers!sales_orders_customer_id_fkey(display_name)',
	'invitations(title)',
].join(',');

/** Ids of orders, and of customers, marked as QA tests. */
interface TestQaIds {
	orders: Set<string>;
	customers: Set<string>;
}

async function listTestQaIds(): Promise<TestQaIds> {
	const rows = await readAllPages<{ record_type: string; record_id: string }>(
		'commercial_record_classifications?record_type=in.(sales_order,customer)&classification=eq.test_qa&revoked_at=is.null&select=record_type,record_id&order=id.asc',
	);
	const ids: TestQaIds = { orders: new Set(), customers: new Set() };
	for (const row of rows) {
		(row.record_type === 'customer' ? ids.customers : ids.orders).add(row.record_id);
	}
	return ids;
}

function toQuickSaleRecord(row: QuickSaleRow, testIds: TestQaIds): QuickSaleRecord {
	const discount = Number(row.discount_amount ?? 0);
	return {
		id: row.id,
		orderNumber: row.order_number,
		status: row.status,
		customerName: firstEmbedded(row.customers)?.display_name ?? null,
		eventType: row.event_type,
		packageId: row.package_id,
		packageName: row.package_name,
		totalAmount: money(Number(row.total_amount)),
		discountAmount: money(discount),
		amountPaid: money(Number(row.amount_paid ?? 0)),
		refundedAmount: money(Number(row.refunded_amount ?? 0)),
		saleSource: row.sale_source,
		isPastSale: Boolean(row.is_past_sale),
		isCourtesy: Boolean(row.is_courtesy),
		isTestQa:
			testIds.orders.has(row.id) ||
			(row.customer_id !== null && testIds.customers.has(row.customer_id)),
		soldAt: row.sold_at,
		confirmedAt: row.confirmed_at,
		createdAt: row.created_at,
		cancelledAt: row.cancelled_at,
		cancelReason: row.cancel_reason,
		invitationId: row.invitation_id,
		invitationTitle: firstEmbedded(row.invitations)?.title ?? null,
	};
}

/** Same date as `saleDate`: sold, else confirmed, else created. `end` is exclusive. */
function saleDateFilter({ start, end }: { start: string; end: string }): string {
	const within = (column: string) =>
		`${column}.gte.${encodeURIComponent(start)},${column}.lt.${encodeURIComponent(end)}`;
	return `&or=(and(${within('sold_at')}),and(sold_at.is.null,${within('confirmed_at')}),and(sold_at.is.null,confirmed_at.is.null,${within('created_at')}))`;
}

/** Sales that count or were cancelled; drafts, quotes and lost deals are not sales. */
export async function listQuickSales(range?: {
	start: string;
	end: string;
}): Promise<QuickSaleRecord[]> {
	const [rows, testIds] = await Promise.all([
		readAllPages<QuickSaleRow>(
			`sales_orders?select=${QUICK_SALE_SELECT}&status=in.(confirmed,deposit_paid,paid,cancelled)${range ? saleDateFilter(range) : ''}&order=created_at.desc,id.desc`,
		),
		listTestQaIds(),
	]);
	return rows.map((row) => toQuickSaleRecord(row, testIds));
}

export async function getSalesSummary(): Promise<SalesSummary> {
	return buildSalesSummary(await listQuickSales());
}

export interface InvitationForSale {
	id: string;
	title: string;
	slug: string | null;
	eventType: string;
	clientName: string | null;
	clientEmail: string | null;
	clientWhatsapp: string | null;
	order: { id: string; orderNumber: string } | null;
}

interface InvitationForSaleRow {
	id: string;
	title: string;
	slug: string | null;
	event_type: string;
	client_name: string | null;
	client_email: string | null;
	client_whatsapp: string | null;
	sales_orders?: Embedded<{ id: string; order_number: string }>;
}

export async function listInvitationsForSale(): Promise<InvitationForSale[]> {
	const rows = await supabaseRestRequest<InvitationForSaleRow[]>({
		pathWithQuery:
			'invitations?select=id,title,slug,event_type,client_name,client_email,client_whatsapp,sales_orders(id,order_number)&kind=eq.client&archived_at=is.null&order=created_at.desc&limit=500',
		useServiceRole: true,
	});
	return rows.map((row) => {
		const order = firstEmbedded(row.sales_orders);
		return {
			id: row.id,
			title: row.title,
			slug: row.slug,
			eventType: row.event_type,
			clientName: row.client_name,
			clientEmail: row.client_email,
			clientWhatsapp: row.client_whatsapp,
			order: order ? { id: order.id, orderNumber: order.order_number } : null,
		};
	});
}

// ---------------------------------------------------------------------------
// Changes after the sale
// ---------------------------------------------------------------------------

interface EditableOrderRow {
	id: string;
	status: string;
	total_amount: number | string;
	discount_amount: number | string | null;
	amount_paid: number | string | null;
	is_past_sale: boolean | null;
	package_id: string | null;
}

async function findEditableOrder(orderId: string): Promise<EditableOrderRow> {
	const rows = await supabaseRestRequest<EditableOrderRow[]>({
		pathWithQuery: `sales_orders?id=eq.${encodeURIComponent(orderId)}&select=id,status,total_amount,discount_amount,amount_paid,is_past_sale,package_id&limit=1`,
		useServiceRole: true,
	});
	if (!rows[0]) throw new ApiError(404, 'not_found', 'No se encontró la venta.');
	return rows[0];
}

export interface UpdateQuickSaleInput {
	saleSource?: SaleSource;
	soldAt?: string;
	eventType?: string;
	invitationId?: string | null;
	packageId?: string;
	chargedAmount?: number;
	customerName?: string;
}

/**
 * Columns for a package or price change. A partly paid sale can go up here; going down needs the
 * audited correction, unless it is a past sale.
 */
function priceChangeColumns(
	order: EditableOrderRow,
	input: Pick<UpdateQuickSaleInput, 'packageId' | 'chargedAmount'>,
): Record<string, unknown> {
	const pkg = findQuickSalePackage(input.packageId ?? order.package_id ?? 'custom');
	if (!pkg) throw new ApiError(400, 'bad_request', 'Elija un paquete.');
	const currentNet = Number(order.total_amount);
	const charged = input.chargedAmount ?? currentNet;
	const paid = Number(order.amount_paid ?? 0);
	if (charged < currentNet && paid > 0 && !order.is_past_sale) {
		throw new ApiError(
			409,
			'conflict',
			'Para bajar el precio de una venta ya pagada, use «Corregir precio».',
		);
	}
	if (charged < paid) {
		throw new ApiError(400, 'bad_request', 'El precio no puede ser menor a lo ya pagado.');
	}
	// A settled sale already has its settlement payment; reopening it would need a second one.
	if (order.status === 'paid' && charged > paid) {
		throw new ApiError(
			409,
			'conflict',
			'Esta venta ya está liquidada. Para subir su precio, cancélela y regístrela de nuevo.',
		);
	}
	if (charged <= 0 && !order.is_past_sale) {
		throw new ApiError(400, 'bad_request', 'Escriba el precio cobrado.');
	}
	const pricing = priceQuickSale(pkg.id, charged);
	const columns: Record<string, unknown> = {
		package_id: pkg.id === 'custom' ? null : pkg.id,
		package_name: pkg.name,
		total_amount: pricing.chargedAmount,
		discount_amount: pricing.discountAmount,
	};
	// A partly paid past sale whose price drops to what was paid becomes settled.
	if (order.status === 'deposit_paid' && paid >= pricing.chargedAmount) {
		columns.status = 'paid';
		columns.paid_at = new Date().toISOString();
	}
	return columns;
}

/** `leadCard` is absent when the change says nothing about the client's card. */
export async function updateQuickSale(
	orderId: string,
	input: UpdateQuickSaleInput,
	context?: QuickSaleContext,
): Promise<{ leadCard?: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	const { customerName: _customerName, ...changes } = input;
	const onlyName = Object.values(changes).every((value) => value === undefined);
	// The name says who the client is, so a cancelled sale can still have it fixed.
	if (order.status === 'cancelled' && !onlyName) {
		throw new ApiError(409, 'conflict', 'Una venta cancelada ya no se puede editar.');
	}
	if (!onlyName) await saveSaleChanges(order, changes);
	const changesPrice = input.chargedAmount !== undefined || input.packageId !== undefined;
	const leadCard =
		changesPrice || input.invitationId
			? await syncLeadCardFromOrder(orderId, { refreshValue: changesPrice })
			: undefined;
	if (input.customerName === undefined) return { leadCard };
	// Renamed last, so a refused change never leaves the new name behind.
	try {
		await renameQuickSaleCustomer(orderId, input.customerName, context);
		return { leadCard };
	} catch (error) {
		if (onlyName) throw error;
		console.error('[quick-sale] Sale saved but the client was not renamed:', safeErr(error));
		throw new ApiError(
			409,
			'conflict',
			'Los demás cambios de la venta sí se guardaron, pero no se pudo confirmar el nombre del cliente. Actualice la página y, si sigue el nombre anterior, corríjalo de nuevo.',
		);
	}
}

/** Checks and writes every change that lives on the order itself. */
async function saveSaleChanges(
	order: EditableOrderRow,
	input: Omit<UpdateQuickSaleInput, 'customerName'>,
): Promise<void> {
	const body: Record<string, unknown> = {};
	if (input.saleSource !== undefined) body.sale_source = input.saleSource;
	if (input.soldAt !== undefined) body.sold_at = saleDateToTimestamp(input.soldAt);
	if (input.eventType !== undefined) body.event_type = input.eventType;
	if (input.invitationId !== undefined) {
		if (input.invitationId) {
			await assertInvitationAvailable(input.invitationId, { orderId: order.id });
		}
		body.invitation_id = input.invitationId;
	}
	const changesPrice = input.chargedAmount !== undefined || input.packageId !== undefined;
	if (changesPrice) Object.assign(body, priceChangeColumns(order, input));
	body.updated_at = new Date().toISOString();
	// The new price was checked against the payments read above, so it is written only while they
	// still hold: a payment that settles the sale in between would leave a balance nobody can charge.
	const unchanged = changesPrice
		? `&status=eq.${order.status}&amount_paid=eq.${Number(order.amount_paid ?? 0)}`
		: '';
	const updated = await supabaseRestRequest<{ id: string }[]>({
		pathWithQuery: `sales_orders?id=eq.${encodeURIComponent(order.id)}${unchanged}&select=id`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body,
	});
	if (updated.length === 0) {
		throw new ApiError(
			409,
			'conflict',
			'La venta cambió mientras la editaba y no se guardó el cambio. Actualice la página e intente de nuevo.',
		);
	}
}

export async function addQuickSalePayment(
	orderId: string,
	input: { amount: number; paidAt: string; idempotencyKey: string },
	context: QuickSaleContext,
): Promise<{ leadCard: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	await savePayment(order, input, context);
	// Only the first payment brings back a card marked as lost; later ones respect it.
	const reopen = order.status === 'confirmed';
	return { leadCard: await syncLeadCardFromOrder(orderId, { reopen }) };
}

async function savePayment(
	order: EditableOrderRow,
	input: { amount: number; paidAt: string; idempotencyKey: string },
	context: QuickSaleContext,
): Promise<void> {
	const orderId = order.id;
	if (order.status === 'cancelled') {
		throw new ApiError(409, 'conflict', 'Una venta cancelada no recibe pagos.');
	}
	if (input.amount <= 0) throw new ApiError(400, 'bad_request', 'Escriba el monto del pago.');
	const paidAt = saleDateToTimestamp(input.paidAt);
	// A retry of a payment already recorded is a no-op; checking the balance first would refuse
	// it, because the first attempt already counts in amount_paid. The ledger stores the first
	// payment of a sale under `deposit:<key>`, and by the retry the sale is no longer unpaid.
	const keys = `("${input.idempotencyKey}","deposit:${input.idempotencyKey}")`;
	const [recorded] = await supabaseRestRequest<{ order_id: string; amount: number | string }[]>({
		pathWithQuery: `sales_order_payments?idempotency_key=in.${encodeURIComponent(keys)}&select=order_id,amount&limit=1`,
		useServiceRole: true,
	});
	if (recorded) {
		if (recorded.order_id !== orderId) {
			throw new ApiError(409, 'conflict', 'Esta clave de pago ya se usó en otra venta.');
		}
		if (money(Number(recorded.amount)) === money(input.amount)) return;
		throw new ApiError(
			409,
			'payment_already_saved',
			`Ya había quedado guardado un pago de $${Number(recorded.amount)}. Actualice la página y revise el saldo antes de registrar otro.`,
		);
	}
	const net = Number(order.total_amount);
	const paid = Number(order.amount_paid ?? 0);
	// The database enforces the balance atomically; this only answers early with a clear message.
	if (money(paid + input.amount) > money(net)) {
		throw new ApiError(400, 'bad_request', 'El pago rebasa lo que falta por cobrar.');
	}
	if (order.status === 'confirmed') {
		await markCommercialOrderDepositPaid(
			{
				orderId,
				amountPaid: input.amount,
				paidAt,
				actorId: context.actorId,
				idempotencyKey: input.idempotencyKey,
			},
			context.options,
		);
		return;
	}
	await registerCommercialOrderPayment(
		{
			orderId,
			amount: input.amount,
			paidAt,
			actorId: context.actorId,
			idempotencyKey: input.idempotencyKey,
		},
		context.options,
	);
}

/**
 * Lowers the price of a sale (also one already paid) or makes it a courtesy at no cost. The
 * database keeps the payment ledger in step and writes an audit row with the reason.
 */
export async function correctQuickSalePrice(
	orderId: string,
	input: { newTotal: number; reason: string; courtesy: boolean },
	context: QuickSaleContext,
): Promise<{ updatedEvents: number; leadCard: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	if (order.status === 'cancelled') {
		throw new ApiError(409, 'conflict', 'Una venta cancelada no se corrige.');
	}
	const newTotal = input.courtesy ? 0 : money(input.newTotal);
	if (!input.courtesy && newTotal <= 0) {
		throw new ApiError(400, 'bad_request', 'Escriba el precio correcto.');
	}
	const pricing = priceQuickSale(order.package_id ?? 'custom', newTotal);
	try {
		const result = await supabaseRestRequest<{ updatedEvents?: number }>({
			pathWithQuery: 'rpc/correct_commercial_sales_order_price',
			method: 'POST',
			useServiceRole: true,
			body: {
				p_order_id: orderId,
				p_actor_id: context.actorId,
				p_new_total: newTotal,
				p_new_discount: input.courtesy ? 0 : pricing.discountAmount,
				p_reason: input.reason,
				p_courtesy: input.courtesy,
			},
		});
		return {
			updatedEvents: result?.updatedEvents ?? 0,
			leadCard: await syncLeadCardFromOrder(orderId, { refreshValue: true }),
		};
	} catch (error) {
		throw rpcError(error, 'Revise el precio y el motivo.');
	}
}

/** Fixes the client's name on a sale; the old name stays in the audit table. */
async function renameQuickSaleCustomer(
	orderId: string,
	displayName: string,
	context?: QuickSaleContext,
): Promise<void> {
	try {
		await supabaseRestRequest<unknown>({
			pathWithQuery: 'rpc/rename_commercial_sales_order_customer',
			method: 'POST',
			useServiceRole: true,
			body: {
				p_order_id: orderId,
				p_actor_id: context?.actorId ?? null,
				p_display_name: displayName,
			},
		});
	} catch (error) {
		throw rpcError(error, 'Escriba el nombre del cliente.');
	}
}

export async function cancelQuickSale(
	orderId: string,
	input: { reason: string; refundedAmount: number },
	context: QuickSaleContext,
): Promise<{ skippedEvents: number; leadCard: LeadCardSync }> {
	const result = await cancelOrder(orderId, input, context);
	return { ...result, leadCard: await syncLeadCardFromOrder(orderId) };
}

async function cancelOrder(
	orderId: string,
	input: { reason: string; refundedAmount: number },
	context: QuickSaleContext,
): Promise<{ skippedEvents: number }> {
	try {
		const result = await supabaseRestRequest<{ skippedEvents: number }>({
			pathWithQuery: 'rpc/cancel_commercial_sales_order',
			method: 'POST',
			useServiceRole: true,
			body: {
				p_order_id: orderId,
				p_actor_id: context.actorId,
				p_reason: input.reason,
				p_refunded_amount: input.refundedAmount,
			},
		});
		return { skippedEvents: result?.skippedEvents ?? 0 };
	} catch (error) {
		throw rpcError(error, 'Revise el motivo y el reembolso.');
	}
}

/**
 * Marks an order as a QA test: it leaves the sales summary and its Meta events still in the
 * outbox are skipped. The CAPI sender also refuses test orders, so a later retry cannot send them.
 */
export async function markQuickSaleAsTest(
	orderId: string,
	input: { reason: string },
	context: QuickSaleContext,
): Promise<{ alreadyMarked: boolean }> {
	await findEditableOrder(orderId);
	const existing = await supabaseRestRequest<{ id: string }[]>({
		pathWithQuery: `commercial_record_classifications?record_type=eq.sales_order&record_id=eq.${encodeURIComponent(orderId)}&classification=eq.test_qa&revoked_at=is.null&select=id&limit=1`,
		useServiceRole: true,
	});
	const alreadyMarked = existing.length > 0;
	if (!alreadyMarked) {
		try {
			await supabaseRestRequest<unknown>({
				pathWithQuery: 'commercial_record_classifications',
				method: 'POST',
				useServiceRole: true,
				prefer: 'return=minimal',
				body: {
					record_type: 'sales_order',
					record_id: orderId,
					classification: 'test_qa',
					reason: input.reason,
					classified_by: context.actorId,
				},
			});
		} catch (error) {
			// A concurrent mark already holds the unique slot; the order is marked either way.
			if (
				!/duplicate key|unique constraint/i.test(
					error instanceof Error ? error.message : '',
				)
			) {
				throw error;
			}
		}
	}
	await supabaseRestRequest<unknown>({
		pathWithQuery: `meta_conversion_events?order_id=eq.${encodeURIComponent(orderId)}&status=in.(pending,failed)`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=minimal',
		body: {
			status: 'skipped',
			last_error_code: 'TEST_QA',
			last_error_message: 'The order is a QA test and is never sent to Meta.',
			next_attempt_at: null,
			updated_at: new Date().toISOString(),
		},
	});
	// The sale is marked already; the events of its client's card are a separate, best-effort step.
	await skipLeadEventsOfTestSale(orderId).catch((error: unknown) => {
		console.error('[quick-sale] Test sale left lead events in the outbox:', safeErr(error));
	});
	return { alreadyMarked };
}

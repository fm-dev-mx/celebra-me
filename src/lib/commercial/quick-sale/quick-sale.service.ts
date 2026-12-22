/**
 * Quick sale registry: one form records a sale (customer, order and first payment) in one step,
 * optionally linked to an invitation. Server-only.
 */
import { ApiError } from '@/lib/rsvp/core/errors';
import { safeErr } from '@/lib/server/safe-error';
import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	findCommercialCustomerById,
	findCommercialCustomerByReferralCode,
} from '@/lib/commercial/customer.repository';
import { createCommercialCustomer, findContactConflict } from '@/lib/commercial/customer.service';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import {
	skipLeadEventsOfTestSale,
	syncLeadCardFromOrder,
} from '@/lib/commercial/lead-card-sync.service';
import { normalizeReferralCode } from '@/lib/commercial/referrals';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';
import {
	confirmCommercialOrder,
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
import { money } from './sale-reads.service';

export { getSalesSummary, listInvitationsForSale, listQuickSales } from './sale-reads.service';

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
	/** The client has not said yes yet: it is saved as a quote, with nothing paid. */
	isQuote?: boolean;
	/** `YYYY-MM-DD`, when the client already has a day. */
	eventDate?: string;
	/** Who recommended the client: the friend discount comes off the price charged. */
	referralCode?: string;
	/** Spends the client's own referral credit on this order. */
	applyReferrerCredit?: boolean;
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

const hasReferralReward = (input: RegisterQuickSaleInput) =>
	Boolean(input.referralCode || input.applyReferrerCredit);

/**
 * A quote has nothing to pay yet, and the price of an order with a referral reward is worked out
 * here, so its payment is recorded once the person has seen what is left to charge.
 */
async function assertQuoteOrReward(
	input: RegisterQuickSaleInput,
): Promise<CommercialCustomer | null> {
	if (!input.isQuote && !hasReferralReward(input)) return null;
	if (input.isRetroactive)
		throw new ApiError(
			400,
			'bad_request',
			'Una venta pasada no puede ser cotización ni llevar descuento por recomendación.',
		);
	if (input.amountPaid > 0)
		throw new ApiError(
			400,
			'bad_request',
			'Guarde primero el pedido sin pago y después registre el pago.',
		);
	// The credit is spent when the order is saved, and a quote may never become a sale.
	if (input.isQuote && input.applyReferrerCredit)
		throw new ApiError(
			400,
			'bad_request',
			'Una cotización no usa el saldo a favor. Úselo cuando el cliente confirme.',
		);
	if (!input.referralCode) return null;
	const code = normalizeReferralCode(input.referralCode);
	const referrer = code ? await findCommercialCustomerByReferralCode(code) : null;
	if (!referrer)
		throw new ApiError(
			400,
			'referral_code_not_found',
			'Ningún cliente tiene ese código de recomendación.',
		);
	return referrer;
}

/** Saves the sale and then moves the client's card, also when a retry finds the sale saved. */
export async function registerQuickSale(
	input: RegisterQuickSaleInput,
	context: QuickSaleContext,
): Promise<RegisteredQuickSale> {
	const saved = await saveQuickSale(input, context);
	return { ...saved, leadCard: await syncLeadCardFromOrder(saved.orderId, { reopen: true }) };
}

function assertAmounts(input: RegisterQuickSaleInput): void {
	if (!input.isRetroactive && input.chargedAmount <= 0) {
		throw new ApiError(400, 'bad_request', 'Escriba el precio cobrado.');
	}
	if (input.amountPaid < 0 || input.chargedAmount < 0) {
		throw new ApiError(400, 'bad_request', 'Los montos no pueden ser negativos.');
	}
	if (input.amountPaid > input.chargedAmount) {
		throw new ApiError(400, 'bad_request', 'Lo pagado no puede ser mayor al precio cobrado.');
	}
}

async function saveQuickSale(
	input: RegisterQuickSaleInput,
	context: QuickSaleContext,
): Promise<SavedQuickSale> {
	const pkg = findQuickSalePackage(input.packageId);
	if (!pkg) throw new ApiError(400, 'bad_request', 'Elija un paquete.');
	assertAmounts(input);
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

	// Checked before anything is written, so a wrong code or folio never leaves a sale behind.
	const referrer = await assertQuoteOrReward(input);
	const lead = input.leadCode ? await findLeadForSale(input.leadCode) : null;
	const customer = await resolveSaleCustomer(
		input,
		lead,
		input.isRetroactive || saleSource === 'past_client',
	);
	// The order service would save it without the discount the person was promised.
	if (referrer?.id === customer.id)
		throw new ApiError(
			400,
			'referral_code_not_found',
			'Ese código es del mismo cliente. Escriba el de quien lo recomendó.',
		);

	// With a reward the order service takes the discount off the price charged.
	const pricing = hasReferralReward(input)
		? { listAmount: input.chargedAmount, discountAmount: undefined }
		: priceQuickSale(pkg.id, input.chargedAmount);
	const order = await createCommercialSalesOrder(
		{
			customerId: customer.id,
			leadId: lead?.id,
			status: input.isQuote ? 'quoted' : 'confirmed',
			eventType: input.eventType,
			eventDate: input.eventDate,
			packageId: pkg.id === 'custom' ? undefined : pkg.id,
			packageName: pkg.id === 'custom' ? CUSTOM_PACKAGE_NAME : pkg.name,
			totalAmount: pricing.listAmount,
			// An explicit discount (even 0) prices the order exactly as charged: no referral
			// discount or credit is applied on top. A retroactive sale with no known price passes
			// none, because an explicit discount floors the net total at 1.
			discountAmount: pricing.listAmount > 0 ? pricing.discountAmount : undefined,
			...(hasReferralReward(input) && {
				referralCodeUsed: input.referralCode,
				// A lead that came recommended would add the friend discount nobody asked for.
				applyReferralDiscount: Boolean(input.referralCode),
				applyReferrerCredit: input.applyReferrerCredit ?? false,
			}),
			createdBy: context.actorId,
			idempotencyKey: input.idempotencyKey,
			isPastSale: input.isRetroactive,
			allowUnknownPrice: input.isRetroactive,
			// The sale happens on the day the quote is confirmed, which is when it counts.
			soldAt: input.isQuote ? undefined : soldAt,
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
			`La venta ${order.orderNumber} ya quedó guardada con otros datos. Búsquela por ese número en la lista para corregirla, cancelarla o registrar su pago: si vuelve a guardar aquí, se crea otro pedido.`,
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
	updated_at?: string;
}

/** The sale as the person saw it. A change made since then, in another tab, is not overwritten. */
export interface SeenVersion {
	expectedUpdatedAt?: string;
}

const saleChanged = () =>
	new ApiError(
		409,
		'sale_changed',
		'La venta cambió mientras la editaba y no se guardó el cambio. Actualice la página e intente de nuevo.',
	);

function assertUnchanged(order: EditableOrderRow, { expectedUpdatedAt }: SeenVersion): void {
	if (expectedUpdatedAt && order.updated_at !== expectedUpdatedAt) throw saleChanged();
}

async function findEditableOrder(orderId: string): Promise<EditableOrderRow> {
	const rows = await supabaseRestRequest<EditableOrderRow[]>({
		pathWithQuery: `sales_orders?id=eq.${encodeURIComponent(orderId)}&select=id,status,total_amount,discount_amount,amount_paid,is_past_sale,package_id,updated_at&limit=1`,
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
	/** `YYYY-MM-DD`, or null when the client no longer has a day. */
	eventDate?: string | null;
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
	seen: SeenVersion = {},
): Promise<{ leadCard?: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	assertUnchanged(order, seen);
	const { customerName: _customerName, ...changes } = input;
	const onlyName = Object.values(changes).every((value) => value === undefined);
	// The name says who the client is, so a cancelled sale can still have it fixed.
	if (order.status === 'cancelled' && !onlyName) {
		throw new ApiError(409, 'conflict', 'Una venta cancelada ya no se puede editar.');
	}
	// The name lives on the customer, so the order is marked too: another tab must notice it.
	if (!onlyName || seen.expectedUpdatedAt) await saveSaleChanges(order, changes, seen);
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
	{ expectedUpdatedAt }: SeenVersion,
): Promise<void> {
	const body: Record<string, unknown> = {};
	if (input.saleSource !== undefined) body.sale_source = input.saleSource;
	if (input.soldAt !== undefined) body.sold_at = saleDateToTimestamp(input.soldAt);
	if (input.eventType !== undefined) body.event_type = input.eventType;
	if (input.eventDate !== undefined) body.event_date = input.eventDate;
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
	const seen = expectedUpdatedAt ? `&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}` : '';
	const updated = await supabaseRestRequest<{ id: string }[]>({
		pathWithQuery: `sales_orders?id=eq.${encodeURIComponent(order.id)}${unchanged}${seen}&select=id`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body,
	});
	if (updated.length === 0) throw saleChanged();
}

type PaymentInput = { amount: number; paidAt: string; idempotencyKey: string } & SeenVersion;

/** The client accepted the quote on screen. An order already confirmed stays as it is. */
export async function confirmQuickSale(
	orderId: string,
	seen: SeenVersion,
): Promise<{ leadCard: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	if (order.status === 'quoted') assertUnchanged(order, seen);
	await confirmCommercialOrder(orderId);
	return { leadCard: await syncLeadCardFromOrder(orderId, { reopen: true }) };
}

export async function addQuickSalePayment(
	orderId: string,
	input: PaymentInput,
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
	input: PaymentInput,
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
	// Checked after the key: a retry comes from the version before its own payment.
	assertUnchanged(order, input);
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
	input: { newTotal: number; reason: string; courtesy: boolean } & SeenVersion,
	context: QuickSaleContext,
): Promise<{ updatedEvents: number; leadCard: LeadCardSync }> {
	const order = await findEditableOrder(orderId);
	assertUnchanged(order, input);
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
	input: { reason: string; refundedAmount: number } & SeenVersion,
	context: QuickSaleContext,
): Promise<{ skippedEvents: number; leadCard: LeadCardSync }> {
	if (input.expectedUpdatedAt) assertUnchanged(await findEditableOrder(orderId), input);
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

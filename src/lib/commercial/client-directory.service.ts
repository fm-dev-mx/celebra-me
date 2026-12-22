/**
 * Reads the rows behind the single sales screen. Server-only. PostgREST cannot compare two columns,
 * so a balance is worked out here over every order, before any page is cut.
 */
import { getActiveCampaign, getPackagePrice } from '@/data/promo-campaign.data';
import { listLeadConversations } from '@/lib/commercial/chats/lead-conversations.service';
import {
	buildClientDirectory,
	findClient,
	listClients,
	toClientDetail,
	type ClientEntry,
	type DirectoryCustomer,
	type DirectoryLead,
	type DirectoryOrder,
} from '@/lib/commercial/client-directory';
import type { ClientDetail, ClientFilter, ClientList } from '@/lib/commercial/client-view';
import type { LeadLostReason, LeadStage } from '@/lib/commercial/lead-record';
import type {
	InvitationDataRequestStatus,
	LinkedInvitationStatus,
} from '@/lib/commercial/order-stages';
import type { SalesOrderStatus } from '@/lib/commercial/orders.repository';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
import { parseInvitationAccessRow } from '@/lib/invitation/access/invitation-access';
import { ApiError } from '@/lib/rsvp/core/errors';
import { safeErr } from '@/lib/server/safe-error';
import { excludeClassifiedTestRecords } from '@/lib/tracking/commercial-classification';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';

interface LeadRow {
	id: string;
	lead_code: string;
	customer_id: string | null;
	name: string | null;
	email: string | null;
	phone: string | null;
	phone_e164: string | null;
	event_type: string | null;
	event_date: string | null;
	channel: string | null;
	utm_source: string | null;
	stage: LeadStage;
	lost_reason: LeadLostReason | null;
	is_past_sale: boolean | null;
	created_at: string;
	stage_changed_at: string | null;
	qualified_at: string | null;
	lost_at: string | null;
}

interface CustomerRow {
	id: string;
	display_name: string | null;
	email: string | null;
	phone_e164: string | null;
	created_from_lead_id: string | null;
	created_at: string;
}

interface InvitationEmbed {
	status: LinkedInvitationStatus | null;
	access?: unknown;
}

interface OrderRow {
	id: string;
	order_number: string;
	customer_id: string;
	lead_id: string | null;
	status: SalesOrderStatus;
	event_type: string | null;
	event_date: string | null;
	package_name: string | null;
	total_amount: number | string;
	amount_paid: number | string | null;
	is_courtesy: boolean | null;
	is_past_sale: boolean | null;
	created_at: string;
	sold_at: string | null;
	cancelled_at: string | null;
	invitation_id: string | null;
	package_id: string | null;
	sale_source: SaleSource | null;
	cancel_reason: string | null;
	refunded_amount: number | string | null;
	referrer_credit_awarded?: number | string | null;
	updated_at: string;
	invitations?: InvitationEmbed | InvitationEmbed[] | null;
}

interface DataRequestRow {
	order_id: string;
	status: InvitationDataRequestStatus;
	submitted_at: string | null;
}

const LEADS =
	'leads?select=id,lead_code,customer_id,name,email,phone,phone_e164,event_type,event_date,channel,utm_source,stage,lost_reason,is_past_sale,created_at,stage_changed_at,qualified_at,lost_at&order=id.asc';
const CUSTOMERS =
	'customers?select=id,display_name,email,phone_e164,created_from_lead_id,created_at&order=id.asc';
const ORDERS =
	'sales_orders?select=id,order_number,customer_id,lead_id,status,event_type,event_date,package_name,total_amount,amount_paid,is_courtesy,is_past_sale,created_at,sold_at,cancelled_at,invitation_id,package_id,sale_source,cancel_reason,refunded_amount,referrer_credit_awarded,updated_at,invitations(status,access:invitation_access_controls(payment_status,public_access))&order=id.asc';
const DATA_REQUESTS =
	'invitation_data_requests?select=order_id,status,submitted_at&order=order_id.asc';

function toLead(row: LeadRow): DirectoryLead {
	return {
		id: row.id,
		leadCode: row.lead_code,
		customerId: row.customer_id,
		name: row.name,
		email: row.email,
		phone: row.phone,
		phoneE164: row.phone_e164,
		eventType: row.event_type,
		eventDate: row.event_date,
		channel: row.channel,
		source: row.utm_source,
		stage: row.stage,
		lostReason: row.lost_reason,
		isPastSale: row.is_past_sale === true,
		createdAt: row.created_at,
		stageChangedAt: row.stage_changed_at,
		qualifiedAt: row.qualified_at,
		lostAt: row.lost_at,
	};
}

function toCustomer(row: CustomerRow): DirectoryCustomer {
	return {
		id: row.id,
		name: row.display_name,
		email: row.email,
		phoneE164: row.phone_e164,
		createdFromLeadId: row.created_from_lead_id,
		createdAt: row.created_at,
	};
}

function toOrder(row: OrderRow, request: DataRequestRow | undefined): DirectoryOrder {
	const invitation = Array.isArray(row.invitations) ? row.invitations[0] : row.invitations;
	return {
		id: row.id,
		orderNumber: row.order_number,
		customerId: row.customer_id,
		leadId: row.lead_id,
		status: row.status,
		eventType: row.event_type,
		eventDate: row.event_date,
		packageName: row.package_name,
		totalAmount: Number(row.total_amount),
		amountPaid: Number(row.amount_paid ?? 0),
		isCourtesy: row.is_courtesy === true,
		isPastSale: row.is_past_sale === true,
		createdAt: row.created_at,
		soldAt: row.sold_at,
		cancelledAt: row.cancelled_at,
		dataRequestStatus: request?.status ?? null,
		dataSubmittedAt: request?.submitted_at ?? null,
		invitationId: row.invitation_id,
		invitationStatus: invitation?.status ?? null,
		// A missing access row is served as an unpaid preview, so it still has to be delivered.
		invitationPaid: row.invitation_id
			? parseInvitationAccessRow(invitation?.access)?.paymentStatus === 'paid'
			: null,
		packageId: row.package_id,
		saleSource: row.sale_source,
		cancelReason: row.cancel_reason,
		refundedAmount: Number(row.refunded_amount ?? 0),
		referrerCreditAwarded: Number(row.referrer_credit_awarded ?? 0),
		updatedAt: row.updated_at,
	};
}

/** One entry per person, without the records marked as tests. */
export async function loadClientDirectory(now: Date): Promise<ClientEntry[]> {
	const [allLeads, allCustomers, allOrders, requests, tests] = await Promise.all([
		readAllPages<LeadRow>(LEADS),
		readAllPages<CustomerRow>(CUSTOMERS),
		readAllPages<OrderRow>(ORDERS),
		readAllPages<DataRequestRow>(DATA_REQUESTS),
		loadTestRecords(),
	]);
	const { leads, orders } = excludeClassifiedTestRecords(
		{ leads: allLeads, orders: allOrders, conversions: [] },
		tests,
	);

	// A customer known only through test records is a test too.
	const testCustomers = new Set(
		tests.filter((test) => test.record_type === 'customer').map((test) => test.record_id),
	);
	const real = new Set([...leads, ...orders].map((row) => row.customer_id));
	for (const row of [...allLeads, ...allOrders])
		if (row.customer_id && !real.has(row.customer_id)) testCustomers.add(row.customer_id);

	const requestOf = new Map(requests.map((request) => [request.order_id, request]));
	return buildClientDirectory(
		{
			leads: leads.map(toLead),
			customers: allCustomers.filter((row) => !testCustomers.has(row.id)).map(toCustomer),
			orders: orders.map((row) => toOrder(row, requestOf.get(row.id))),
		},
		now,
	);
}

export async function loadClientList(
	input: { filter: ClientFilter; query: string; offset: number },
	now: Date = new Date(),
): Promise<ClientList> {
	return {
		...listClients(await loadClientDirectory(now), { ...input, now }),
		currentPrice: getPackagePrice('completa', getActiveCampaign(now)),
	};
}

export async function loadClientDetail(
	reference: string,
	now: Date = new Date(),
): Promise<ClientDetail> {
	const entry = findClient(await loadClientDirectory(now), reference);
	if (!entry) throw new ApiError(404, 'not_found', 'No se encontró a este cliente.');
	// The rest of the client is still useful when the chats cannot be read.
	const conversations = await listLeadConversations(entry.leads.map(({ id }) => id)).catch(
		(error: unknown) => {
			console.error('[client-directory] Could not read the chats:', safeErr(error));
			return null;
		},
	);
	return toClientDetail(entry, conversations);
}

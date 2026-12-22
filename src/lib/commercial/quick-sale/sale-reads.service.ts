/** Reads of the quick sale registry: the sales, their summary and what can be sold. Server-only. */
import { supabaseRestRequest } from '@/lib/server/supabase';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import type { SaleSource } from './sale-sources';
import { buildSalesSummary, type QuickSaleRecord, type SalesSummary } from './sales-summary';

export function money(value: number): number {
	return Math.round(value * 100) / 100;
}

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
	referrer_credit_awarded?: number | string | null;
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
	'referrer_credit_awarded',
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
		referrerCreditAwarded: money(Number(row.referrer_credit_awarded ?? 0)),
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

interface InvitationForSale {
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

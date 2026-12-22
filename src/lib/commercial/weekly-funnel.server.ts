/** Server-only: reads service-role tables. Never import from a client island. */
import { listQuickSales } from '@/lib/commercial/quick-sale/quick-sale.service';
import {
	buildWeeklyFunnel,
	QUALIFIED_DATE_COLUMNS,
	weeklyFunnelPeriod,
	type FunnelAdsRow,
	type FunnelLeadRow,
	type WeeklyFunnel,
} from '@/lib/commercial/weekly-funnel';
import type { CommercialNumbers, OpenBalances } from '@/lib/commercial/numbers-attention';
import { META_ADS_ATTRIBUTION_WINDOW } from '@/lib/meta/insights-keys';
import { safeErr } from '@/lib/server/safe-error';
import {
	excludeClassifiedTestRecords,
	type CommercialRecordClassification,
} from '@/lib/tracking/commercial-classification';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';
import { DELIVERY_STATUS_WINDOW_DAYS } from '@/lib/tracking/meta-delivery';

type Period = ReturnType<typeof weeklyFunnelPeriod>;

/**
 * The attribution window leaves out the internal snapshots stored in the same table. Open-ended, so
 * the newest stored day is known even when the week in progress is the only one with it.
 */
function loadAds(period: Period): Promise<FunnelAdsRow[]> {
	return readAllPages<FunnelAdsRow>(
		`meta_ads_insights_daily?select=object_id,insight_date,raw&level=eq.campaign&attribution_window=eq.${META_ADS_ATTRIBUTION_WINDOW}&insight_date=gte.${period.startDate}&order=insight_date.asc,account_id.asc,object_id.asc`,
	);
}

async function loadLeads(
	{ start, end }: Period,
	classifications: Promise<CommercialRecordClassification[]>,
): Promise<FunnelLeadRow[]> {
	const within = [...QUALIFIED_DATE_COLUMNS, 'lost_at', 'created_at']
		.map(
			(column) =>
				`and(${column}.gte.${encodeURIComponent(start)},${column}.lt.${encodeURIComponent(end)})`,
		)
		.join(',');
	const [leads, testRecords] = await Promise.all([
		readAllPages<FunnelLeadRow>(
			`leads?select=id,customer_id,is_past_sale,stage,created_at,${QUALIFIED_DATE_COLUMNS.join(',')},lost_at,lost_reason&or=(${within})&order=id.asc`,
		),
		classifications,
	]);
	return excludeClassifiedTestRecords({ leads, orders: [], conversions: [] }, testRecords).leads;
}

/** A source that cannot be read becomes unknown, and the rest still show. */
async function optional<T>(source: string, read: Promise<T>): Promise<T | null> {
	try {
		return await read;
	} catch (error) {
		console.error(`[commercial-numbers] Unable to load ${source}.`, safeErr(error));
		return null;
	}
}

export async function loadWeeklyFunnel(
	now = new Date(),
	testRecords = loadTestRecords(),
): Promise<WeeklyFunnel> {
	const period = weeklyFunnelPeriod(now);
	const [ads, leads, sales] = await Promise.all([
		optional('ads', loadAds(period)),
		optional('leads', loadLeads(period, testRecords)),
		optional('sales', listQuickSales(period)),
	]);
	return buildWeeklyFunnel({ ads, leads, sales }, now);
}

interface OpenOrderRow {
	id: string;
	customer_id: string | null;
	lead_id: string | null;
	is_past_sale: boolean | null;
	total_amount: number | string;
	amount_paid: number | string | null;
}

/** Real orders in progress; past sales and QA orders have nothing left to collect. */
async function loadOpenBalances(
	testRecords: Promise<CommercialRecordClassification[]>,
): Promise<OpenBalances> {
	const [orders, tests] = await Promise.all([
		readAllPages<OpenOrderRow>(
			'sales_orders?select=id,customer_id,lead_id,is_past_sale,total_amount,amount_paid&status=in.(confirmed,deposit_paid)&order=id.asc',
		),
		testRecords,
	]);
	const real = excludeClassifiedTestRecords({ leads: [], orders, conversions: [] }, tests).orders;
	const pending = real
		.filter((order) => order.is_past_sale !== true)
		.map((order) => Number(order.total_amount) - Number(order.amount_paid ?? 0))
		.filter((balance) => balance > 0);
	return { count: pending.length, amount: pending.reduce((sum, balance) => sum + balance, 0) };
}

interface FailedDeliveryRow {
	id: string;
	customer_id: string | null;
	lead_id: string | null;
	order_id: string | null;
}

/** Same window as the delivery status: an older failure does not ask for anything today. */
async function loadFailedDeliveries(
	now: Date,
	testRecords: Promise<CommercialRecordClassification[]>,
): Promise<number> {
	const since = new Date(now.getTime() - DELIVERY_STATUS_WINDOW_DAYS * 86_400_000).toISOString();
	const [conversions, tests] = await Promise.all([
		readAllPages<FailedDeliveryRow>(
			`meta_conversion_events?select=id,customer_id,lead_id,order_id&status=in.(failed,ambiguous)&updated_at=gte.${encodeURIComponent(since)}&order=id.asc`,
		),
		testRecords,
	]);
	return excludeClassifiedTestRecords({ leads: [], orders: [], conversions }, tests).conversions
		.length;
}

/** Everything the «Números» view shows. */
export async function loadCommercialNumbers(now = new Date()): Promise<CommercialNumbers> {
	const testRecords = loadTestRecords();
	const [funnel, openBalances, failedDeliveries] = await Promise.all([
		loadWeeklyFunnel(now, testRecords),
		optional('open balances', loadOpenBalances(testRecords)),
		optional('failed deliveries', loadFailedDeliveries(now, testRecords)),
	]);
	return { funnel, openBalances, failedDeliveries };
}

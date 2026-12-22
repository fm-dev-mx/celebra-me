/** Server-only: reads service-role tables. Never import from a client island. */
import { listQuickSales } from '@/lib/commercial/quick-sale/quick-sale.service';
import {
	buildWeeklyFunnel,
	QUALIFIED_DATE_COLUMNS,
	weeklyFunnelPeriod,
	type FunnelAdsRow,
	type FunnelLeadRow,
	type FunnelWebRow,
	type WeeklyFunnel,
} from '@/lib/commercial/weekly-funnel';
import { META_ADS_ATTRIBUTION_WINDOW } from '@/lib/meta/insights-dashboard';
import { safeErr } from '@/lib/server/safe-error';
import {
	excludeClassifiedTestRecords,
	type CommercialRecordClassification,
} from '@/lib/tracking/commercial-classification';
import { loadCommercialRows, readAllPages } from '@/lib/tracking/commercial-pagination.server';

type Period = ReturnType<typeof weeklyFunnelPeriod>;

/** The attribution window leaves out the internal snapshots stored in the same table. */
function loadAds(period: Period): Promise<FunnelAdsRow[]> {
	return readAllPages<FunnelAdsRow>(
		`meta_ads_insights_daily?select=insight_date,raw&level=eq.campaign&attribution_window=eq.${META_ADS_ATTRIBUTION_WINDOW}&insight_date=gte.${period.startDate}&insight_date=lte.${period.endDate}&order=insight_date.asc,account_id.asc,object_id.asc`,
	);
}

async function loadLeads({ start, end }: Period): Promise<FunnelLeadRow[]> {
	const within = [...QUALIFIED_DATE_COLUMNS, 'lost_at', 'created_at']
		.map(
			(column) =>
				`and(${column}.gte.${encodeURIComponent(start)},${column}.lt.${encodeURIComponent(end)})`,
		)
		.join(',');
	const [leads, classifications] = await Promise.all([
		loadCommercialRows<FunnelLeadRow>(
			`leads?select=id,customer_id,is_past_sale,stage,created_at,${QUALIFIED_DATE_COLUMNS.join(',')},lost_at,lost_reason&or=(${within})`,
		),
		loadCommercialRows<CommercialRecordClassification & { id: string }>(
			'commercial_record_classifications?classification=eq.test_qa&revoked_at=is.null&select=id,record_type,record_id',
		),
	]);
	return excludeClassifiedTestRecords({ leads, orders: [], conversions: [] }, classifications)
		.leads;
}

function loadWeb({ start, end }: Period): Promise<FunnelWebRow[]> {
	return loadCommercialRows<FunnelWebRow & { id: string }>(
		`tracking_events?select=id,session_id,event_name,occurred_at&event_name=in.(page_viewed,demo_viewed,whatsapp_contact_clicked)&is_internal=eq.false&occurred_at=gte.${encodeURIComponent(start)}&occurred_at=lt.${encodeURIComponent(end)}`,
	);
}

/** Each source fails on its own: its figures become unknown and the rest still show. */
export async function loadWeeklyFunnel(now = new Date()): Promise<WeeklyFunnel> {
	const period = weeklyFunnelPeriod(now);
	const optional = async <T>(source: string, read: Promise<T>): Promise<T | null> => {
		try {
			return await read;
		} catch (error) {
			console.error(`[weekly-funnel] Unable to load ${source}.`, safeErr(error));
			return null;
		}
	};
	const [ads, leads, sales, web] = await Promise.all([
		optional('ads', loadAds(period)),
		optional('leads', loadLeads(period)),
		optional('sales', listQuickSales(period)),
		optional('web sessions', loadWeb(period)),
	]);
	return buildWeeklyFunnel({ ads, leads, sales, web }, now);
}

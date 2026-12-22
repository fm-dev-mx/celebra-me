/**
 * Weekly business funnel: ad spend, conversations, qualified leads, orders and money, plus what
 * each campaign brought in the last four weeks.
 * Pure and client-safe. `null` always means the figure is unknown, never zero.
 */
import {
	buildSalesSummary,
	saleDate,
	type QuickSaleRecord,
	type SalesSummary,
} from '@/lib/commercial/quick-sale/sales-summary';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
import { LEAD_LOST_REASONS, type LeadLostReason } from '@/lib/commercial/lead-record';
import { metaReviewWeek } from '@/lib/meta/weekly-review';
import {
	commercialDate,
	commercialMidnight,
	commercialPeriod,
} from '@/lib/tracking/commercial-period';

const WEEKS = 8;
const STAGE_GRACE_DAYS = 7;
/** A lead that reached any order stage was qualified, even if nobody marked it so. */
export const QUALIFIED_DATE_COLUMNS = [
	'qualified_at',
	'order_confirmed_at',
	'order_cancelled_at',
	'paid_delivered_at',
] as const;
const META_SOURCES: readonly SaleSource[] = ['meta_whatsapp', 'meta_messenger', 'meta_instagram'];

/** One campaign on one day. */
export interface FunnelAdsRow {
	object_id: string;
	insight_date: string;
	raw: Record<string, unknown>;
}

export interface FunnelLeadRow extends Record<
	(typeof QUALIFIED_DATE_COLUMNS)[number],
	string | null
> {
	id: string;
	customer_id?: string | null;
	is_past_sale?: boolean | null;
	stage: string | null;
	created_at: string;
	lost_at: string | null;
	lost_reason: LeadLostReason | null;
}

/** Each source is `null` when it could not be read. */
export interface FunnelSources {
	ads: FunnelAdsRow[] | null;
	leads: FunnelLeadRow[] | null;
	sales: QuickSaleRecord[] | null;
}

interface FunnelRange {
	startDate: string;
	endDate: string;
}

interface AdsFigures {
	spend: number | null;
	/** Days with spend stored; fewer than the range means partial data or no active campaign. */
	spendDays: number;
	conversations: number | null;
	conversationDays: number;
	/** False when a day with spend was stored before conversations were collected. */
	conversationsComplete: boolean;
	costPerConversation: number | null;
}

interface LeadFigures {
	qualified: number;
	lost: number;
	lostByReason: { reason: LeadLostReason; count: number }[];
}

interface OrderFigures {
	confirmed: number;
	fromMeta: number;
	unknownSource: number;
	/** Only the origins that brought an order. */
	sources: SalesSummary['totals']['sources'];
	revenue: number;
	/** Paid so far on the orders of the range, not the cash received in it. */
	collected: number;
}

export interface CampaignFigures extends AdsFigures {
	id: string;
	/** Newest stored name: a campaign can be renamed in Meta. */
	name: string | null;
}

export interface FunnelFigures extends FunnelRange {
	ads: AdsFigures | null;
	leads: LeadFigures | null;
	orders: OrderFigures | null;
	costPerOrder: number | null;
}

export interface WeeklyFunnel {
	/** Newest first. */
	weeks: FunnelFigures[];
	last4: FunnelFigures;
	previous4: FunnelFigures;
	/** Campaigns with something stored in the last four weeks, highest spend first. */
	campaigns: CampaignFigures[] | null;
	/** Newest day with spend stored, week in progress included; null when there is none. */
	lastSpendDate: string | null;
	/** Leads of these weeks still «Nuevo» seven days after they arrived, out of all that old. */
	leadsWithoutStage: { count: number; total: number } | null;
}

function addDays(date: string, days: number): string {
	const day = new Date(`${date}T00:00:00Z`);
	day.setUTCDate(day.getUTCDate() + days);
	return day.toISOString().slice(0, 10);
}

/** Last eight completed Monday to Sunday weeks in business time; `end` is exclusive. */
export function weeklyFunnelPeriod(now: Date) {
	const last = metaReviewWeek(commercialPeriod(30, now).endDate);
	const weeks: FunnelRange[] = Array.from({ length: WEEKS }, (_, index) => ({
		startDate: addDays(last.startDate, -7 * index),
		endDate: addDays(last.endDate, -7 * index),
	}));
	const startDate = weeks[WEEKS - 1].startDate;
	return {
		weeks,
		startDate,
		endDate: last.endDate,
		start: commercialMidnight(startDate),
		end: commercialMidnight(addDays(last.endDate, 1)),
	};
}

function inRange(range: FunnelRange, instant: string | null): boolean {
	if (!instant) return false;
	const date = commercialDate(new Date(instant));
	return date >= range.startDate && date <= range.endDate;
}

function ratio(amount: number | null | undefined, count: number | null | undefined) {
	return amount != null && count ? amount / count : null;
}

function counter(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

const sum = (values: number[]) =>
	values.length
		? Math.round(values.reduce((total, value) => total + value, 0) * 100) / 100
		: null;

function adsFigures(rows: FunnelAdsRow[], range: FunnelRange): AdsFigures {
	const inside = rows
		.filter((row) => row.insight_date >= range.startDate && row.insight_date <= range.endDate)
		.map((row) => ({
			date: row.insight_date,
			spend: counter(row.raw.spend),
			conversations: counter(row.raw.conversations_started),
			asked: 'conversations_started' in row.raw,
		}));
	const spent = inside.filter((row) => row.spend !== null);
	const counted = inside.filter((row) => row.conversations !== null);
	const spend = sum(spent.map((row) => row.spend!));
	const conversations = sum(counted.map((row) => row.conversations!));
	const conversationsComplete = spent.every((row) => row.asked || row.spend === 0);
	return {
		spend,
		spendDays: new Set(spent.map((row) => row.date)).size,
		conversations,
		conversationDays: new Set(counted.map((row) => row.date)).size,
		conversationsComplete,
		// Spend from days without a stored count would inflate the cost.
		costPerConversation: conversationsComplete ? ratio(spend, conversations) : null,
	};
}

/** When the lead first got at least as far as qualified; null when it never did. */
function qualifiedAt(row: FunnelLeadRow): string | null {
	const dates = QUALIFIED_DATE_COLUMNS.flatMap((column) => row[column] ?? []);
	return dates.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

function leadFigures(rows: FunnelLeadRow[], range: FunnelRange): LeadFigures {
	// A stage date survives a later change, so the current stage says whether it still holds.
	const lost = rows.filter((row) => row.stage === 'lost' && inRange(range, row.lost_at));
	return {
		qualified: rows.filter((row) => row.stage !== 'new' && inRange(range, qualifiedAt(row)))
			.length,
		lost: lost.length,
		lostByReason: LEAD_LOST_REASONS.map((reason) => ({
			reason,
			count: lost.filter((row) => row.lost_reason === reason).length,
		})).filter((entry) => entry.count > 0),
	};
}

function orderFigures(records: QuickSaleRecord[], range: FunnelRange): OrderFigures {
	const { totals } = buildSalesSummary(
		records.filter((record) => inRange(range, saleDate(record))),
	);
	const countOf = (sources: readonly SaleSource[]) =>
		totals.sources
			.filter((entry) => sources.includes(entry.source))
			.reduce((count, entry) => count + entry.count, 0);
	return {
		confirmed: totals.count,
		fromMeta: countOf(META_SOURCES),
		unknownSource: countOf(['unknown']),
		sources: totals.sources,
		revenue: totals.revenue,
		collected: totals.collected,
	};
}

function campaignFigures(rows: FunnelAdsRow[], range: FunnelRange): CampaignFigures[] {
	const inside = rows.filter(
		(row) => row.insight_date >= range.startDate && row.insight_date <= range.endDate,
	);
	const byId = new Map<string, FunnelAdsRow[]>();
	for (const row of inside) byId.set(row.object_id, [...(byId.get(row.object_id) ?? []), row]);
	return [...byId.entries()]
		.map(([id, days]) => {
			const named = days
				.filter((row) => typeof row.raw.campaign_name === 'string' && row.raw.campaign_name)
				.sort((a, b) => b.insight_date.localeCompare(a.insight_date))[0];
			return {
				id,
				name: (named?.raw.campaign_name as string | undefined) ?? null,
				...adsFigures(days, range),
			};
		})
		.sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0));
}

function lastSpendDate(rows: FunnelAdsRow[]): string | null {
	const dates = rows
		.filter((row) => counter(row.raw.spend) !== null)
		.map((row) => row.insight_date);
	return dates.sort().at(-1) ?? null;
}

function figures(sources: FunnelSources, range: FunnelRange): FunnelFigures {
	const ads = sources.ads && adsFigures(sources.ads, range);
	const orders = sources.sales && orderFigures(sources.sales, range);
	return {
		...range,
		ads,
		leads: sources.leads && leadFigures(sources.leads, range),
		orders,
		costPerOrder: ratio(ads?.spend, orders?.fromMeta),
	};
}

export function buildWeeklyFunnel(sources: FunnelSources, now: Date): WeeklyFunnel {
	const period = weeklyFunnelPeriod(now);
	const leads = sources.leads?.filter((lead) => lead.is_past_sale !== true) ?? null;
	const known = { ...sources, leads };
	const settled = new Date(now);
	settled.setUTCDate(settled.getUTCDate() - STAGE_GRACE_DAYS);
	const oldEnough = leads?.filter(
		(lead) => inRange(period, lead.created_at) && new Date(lead.created_at) <= settled,
	);
	const last4 = { startDate: period.weeks[3].startDate, endDate: period.weeks[0].endDate };
	return {
		weeks: period.weeks.map((week) => figures(known, week)),
		last4: figures(known, last4),
		previous4: figures(known, {
			startDate: period.weeks[7].startDate,
			endDate: period.weeks[4].endDate,
		}),
		campaigns: sources.ads && campaignFigures(sources.ads, last4),
		lastSpendDate: sources.ads && lastSpendDate(sources.ads),
		leadsWithoutStage: oldEnough
			? {
					count: oldEnough.filter((lead) => !lead.stage || lead.stage === 'new').length,
					total: oldEnough.length,
				}
			: null,
	};
}

/**
 * Sales summary for the dashboard: sales per month, revenue, origin and average ticket.
 * Pure and client-safe, so the server and the tests compute the same numbers.
 */
import { SALE_SOURCES, type SaleSource } from './sale-sources';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';

export interface QuickSaleRecord {
	id: string;
	orderNumber: string;
	status: string;
	customerName: string | null;
	eventType: string;
	packageId: string | null;
	packageName: string | null;
	/** Net total the customer agreed to pay (after the discount). */
	totalAmount: number;
	discountAmount: number;
	amountPaid: number;
	refundedAmount: number;
	/** Referral credit this order gave to whoever recommended it; cancelling takes it back. */
	referrerCreditAwarded?: number;
	saleSource: SaleSource | null;
	isPastSale: boolean;
	/** Given at no cost: it counts as a sale but adds nothing to revenue or the average ticket. */
	isCourtesy?: boolean;
	isTestQa: boolean;
	soldAt: string | null;
	confirmedAt: string | null;
	createdAt: string;
	cancelledAt: string | null;
	cancelReason: string | null;
	invitationId: string | null;
	invitationTitle: string | null;
}

interface SourceBreakdown {
	source: SaleSource;
	count: number;
	revenue: number;
}

interface MonthSummary {
	/** `YYYY-MM` in business time. */
	month: string;
	count: number;
	revenue: number;
	collected: number;
	discounts: number;
	/** Average of the sales with a known price; null when every sale has a zero price. */
	averageTicket: number | null;
	sources: SourceBreakdown[];
}

export interface SalesSummary {
	months: MonthSummary[];
	totals: Omit<MonthSummary, 'month'>;
	cancelled: { count: number; refunded: number };
	excludedTestCount: number;
}

/** The date a sale counts for: the recorded sale date, else confirmation, else creation. */
export function saleDate(
	record: Pick<QuickSaleRecord, 'soldAt' | 'confirmedAt' | 'createdAt'>,
): string {
	return record.soldAt ?? record.confirmedAt ?? record.createdAt;
}

const monthFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: COMMERCIAL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
});

export function saleMonth(isoDate: string): string {
	const parts = monthFormatter.formatToParts(new Date(isoDate));
	const year = parts.find((part) => part.type === 'year')?.value ?? '0000';
	const month = parts.find((part) => part.type === 'month')?.value ?? '00';
	return `${year}-${month}`;
}

function roundMoney(value: number): number {
	return Math.round(value * 100) / 100;
}

function summarize(records: QuickSaleRecord[]): Omit<MonthSummary, 'month'> {
	const bySource = new Map<SaleSource, SourceBreakdown>();
	let revenue = 0;
	let collected = 0;
	let discounts = 0;
	let pricedCount = 0;
	let pricedRevenue = 0;
	for (const record of records) {
		revenue += record.totalAmount;
		collected += record.amountPaid;
		discounts += record.discountAmount;
		if (record.totalAmount > 0 && !record.isCourtesy) {
			pricedCount += 1;
			pricedRevenue += record.totalAmount;
		}
		const source = record.saleSource ?? 'unknown';
		const entry = bySource.get(source) ?? { source, count: 0, revenue: 0 };
		entry.count += 1;
		entry.revenue = roundMoney(entry.revenue + record.totalAmount);
		bySource.set(source, entry);
	}
	return {
		count: records.length,
		revenue: roundMoney(revenue),
		collected: roundMoney(collected),
		discounts: roundMoney(discounts),
		averageTicket: pricedCount > 0 ? roundMoney(pricedRevenue / pricedCount) : null,
		sources: SALE_SOURCES.map((source) => bySource.get(source)).filter(
			(entry): entry is SourceBreakdown => Boolean(entry),
		),
	};
}

/**
 * QA test orders never count. Cancelled orders leave revenue and are reported apart with what
 * was refunded. Months are newest first.
 */
export function buildSalesSummary(records: QuickSaleRecord[]): SalesSummary {
	const real = records.filter((record) => !record.isTestQa);
	const cancelled = real.filter((record) => record.status === 'cancelled');
	const counted = real.filter((record) => record.status !== 'cancelled');

	const byMonth = new Map<string, QuickSaleRecord[]>();
	for (const record of counted) {
		const month = saleMonth(saleDate(record));
		byMonth.set(month, [...(byMonth.get(month) ?? []), record]);
	}
	const months = [...byMonth.entries()]
		.sort(([a], [b]) => b.localeCompare(a))
		.map(([month, monthRecords]) => ({ month, ...summarize(monthRecords) }));

	return {
		months,
		totals: summarize(counted),
		cancelled: {
			count: cancelled.length,
			refunded: roundMoney(cancelled.reduce((sum, record) => sum + record.refundedAmount, 0)),
		},
		excludedTestCount: records.length - real.length,
	};
}

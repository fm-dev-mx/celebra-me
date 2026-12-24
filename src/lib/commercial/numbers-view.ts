/** Texts of the «Números» view: every cost carries the days or the count behind it. */
import { LEAD_LOST_REASON_LABELS } from '@/lib/commercial/lead-record';
import { NO_DATA, count, dateRange, money, plural } from '@/lib/commercial/numbers-text';
import { SALE_SOURCE_LABELS } from '@/lib/commercial/quick-sale/sale-sources';
import type { SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import type { CampaignFigures, FunnelFigures, WeeklyFunnel } from '@/lib/commercial/weekly-funnel';

const RANGE_DAYS = 28;
const WEEK_DAYS = 7;

interface NumbersTile {
	label: string;
	value: string;
	/** What the figure is made of, when it is known. */
	notes: string[];
	/** The four weeks before, with the change when both ranges can be compared. */
	before: string;
}

interface Cell {
	value: string;
	/** «5 de 7 días»: the figure covers only part of its week. */
	note?: string;
}

interface CampaignRow {
	id: string;
	name: string;
	spend: string;
	/** Part of the total, 0 to 100, for the bar; null draws none. */
	spendShare: number | null;
	conversations: string;
	conversationShare: number | null;
	cost: string;
	days: string;
}

export interface NumbersView {
	range: string;
	/** Money in first, then the way to it: spend, conversations, leads, orders. */
	tiles: NumbersTile[];
	columns: string[];
	weeks: { startDate: string; label: string; cells: Cell[] }[];
	/** `null` when the ads could not be read. */
	campaigns: { rows: CampaignRow[]; takeaway: string | null } | null;
	/** `null` when the orders could not be read. */
	sources: { label: string; count: string; revenue: string }[] | null;
}

type Read = (figures: FunnelFigures) => number | null | undefined;
type Days = (figures: FunnelFigures) => number | undefined;

const spendDays: Days = ({ ads }) => ads?.spendDays;
const conversationDays: Days = ({ ads }) => ads?.conversationDays;

/** «5 de 7 días» when some days of a stored figure are missing. */
const missingDays = (value: string, days: number | undefined, total: number) =>
	value !== NO_DATA && days && days < total ? `${days} de ${total} días` : undefined;

/** The change needs two comparable figures, with every day stored when the source is daily. */
function before(
	{ last4, previous4 }: WeeklyFunnel,
	read: Read,
	format: typeof money,
	days?: Days,
): string {
	const current = read(last4);
	const previous = read(previous4);
	const text = format(previous);
	const partial = missingDays(text, days?.(previous4), RANGE_DAYS);
	const known = `4 semanas anteriores: ${text}${partial ? ` (${partial})` : ''}`;
	const complete = !days || (days(last4) === RANGE_DAYS && days(previous4) === RANGE_DAYS);
	if (!complete || current == null || !previous) return known;
	const change = Math.round(((current - previous) / previous) * 100);
	return `${known} (${change === 0 ? 'igual' : `${change > 0 ? '+' : ''}${change} %`})`;
}

const lostReasons = (leads: NonNullable<FunnelFigures['leads']>) =>
	leads.lostByReason
		.map((entry) => `${LEAD_LOST_REASON_LABELS[entry.reason]} ${count(entry.count)}`)
		.join(', ');

/** Paused days have no spend stored either, so a cost says how many days it covers. */
const spendCoverage = (ads: FunnelFigures['ads']): string | null =>
	ads && ads.spendDays > 0 ? `gasto de ${ads.spendDays} de ${RANGE_DAYS} días` : null;

function buildTiles(funnel: WeeklyFunnel): NumbersTile[] {
	const { ads, leads, orders, costPerOrder } = funnel.last4;
	const tile = (
		label: string,
		read: Read,
		format: typeof money,
		notes: (string | null | false | undefined)[],
		days?: Days,
	): NumbersTile => ({
		label,
		value: format(read(funnel.last4)),
		notes: notes.filter((note): note is string => Boolean(note)),
		before: before(funnel, read, format, days),
	});
	return [
		tile('Ingresos', (range) => range.orders?.revenue, money, [
			orders && `Cobrado hasta hoy: ${money(orders.collected)}`,
		]),
		tile(
			'Gasto en anuncios',
			(range) => range.ads?.spend,
			money,
			[ads && ads.spendDays > 0 && `${ads.spendDays} de ${RANGE_DAYS} días con gasto`],
			spendDays,
		),
		tile(
			'Conversaciones por anuncios',
			(range) => range.ads?.conversations,
			count,
			[
				ads?.costPerConversation != null &&
					`${money(ads.costPerConversation)} cada una (${spendCoverage(ads)})`,
				ads &&
					ads.conversationDays > 0 &&
					ads.conversationDays < RANGE_DAYS &&
					`Dato de ${ads.conversationDays} de ${RANGE_DAYS} días`,
			],
			conversationDays,
		),
		tile('Leads calificados', (range) => range.leads?.qualified, count, [
			leads &&
				(leads.lost > 0
					? `Perdidos: ${count(leads.lost)} (${lostReasons(leads)})`
					: 'Perdidos: 0'),
		]),
		tile('Pedidos', (range) => range.orders?.confirmed, count, [
			orders &&
				`De Meta: ${count(orders.fromMeta)}${
					costPerOrder === null
						? ''
						: `, a ${money(costPerOrder)} cada uno (${spendCoverage(ads)})`
				}`,
		]),
	];
}

const partialCell = (value: string, days: number | undefined): Cell => ({
	value,
	note: missingDays(value, days, WEEK_DAYS),
});

const COLUMNS: [string, (week: FunnelFigures) => Cell][] = [
	['Ingresos', ({ orders }) => ({ value: money(orders?.revenue) })],
	['Pedidos', ({ orders }) => ({ value: count(orders?.confirmed) })],
	['Calificados', ({ leads }) => ({ value: count(leads?.qualified) })],
	['Conversaciones', ({ ads }) => partialCell(count(ads?.conversations), ads?.conversationDays)],
	['Costo c/u', ({ ads }) => partialCell(money(ads?.costPerConversation), ads?.spendDays)],
	['Gasto', ({ ads }) => partialCell(money(ads?.spend), ads?.spendDays)],
];

const campaignName = (campaign: CampaignFigures) => campaign.name ?? `Campaña ${campaign.id}`;

/**
 * Spend without a conversation has no cost to rank, yet it is the worst answer of all. Days stored
 * before conversations were collected say nothing, so a campaign with any of them is left out.
 */
function unansweredSpend(campaigns: CampaignFigures[]): string | null {
	const silent = campaigns.filter(
		(campaign) =>
			campaign.conversationsComplete && !campaign.conversations && (campaign.spend ?? 0) > 0,
	);
	if (silent.length === 0) return null;
	const names = silent.map(
		(campaign) => `«${campaignName(campaign)}» (${money(campaign.spend)})`,
	);
	return `Con gasto y sin conversaciones registradas: ${names.join(', ')}.`;
}

/** Compares the cheapest and the dearest cost, only when there are two to compare. */
function comparedCosts(campaigns: CampaignFigures[]): string | null {
	const priced = campaigns
		.filter((campaign) => campaign.costPerConversation !== null)
		.sort((a, b) => a.costPerConversation! - b.costPerConversation!);
	const best = priced[0];
	const worst = priced.at(-1);
	if (!best || !worst || best.costPerConversation === worst.costPerConversation) return null;
	const told = (campaign: CampaignFigures) =>
		`«${campaignName(campaign)}» (${money(campaign.costPerConversation!)} cada una)`;
	return `Las conversaciones más baratas vienen de ${told(best)}; las más caras, de ${told(worst)}.`;
}

/** Answers «which ad works» in one or two sentences. */
function campaignTakeaway(campaigns: CampaignFigures[]): string | null {
	const sentences = [comparedCosts(campaigns), unansweredSpend(campaigns)].filter(Boolean);
	return sentences.join(' ') || null;
}

function buildCampaigns(campaigns: CampaignFigures[]): NonNullable<NumbersView['campaigns']> {
	const total = (read: (campaign: CampaignFigures) => number | null) =>
		campaigns.reduce((sum, campaign) => sum + (read(campaign) ?? 0), 0);
	const spend = total((campaign) => campaign.spend);
	const conversations = total((campaign) => campaign.conversations);
	const share = (part: number | null, whole: number) =>
		part === null || whole === 0 ? null : Math.round((part / whole) * 100);
	return {
		rows: campaigns.map((campaign) => ({
			id: campaign.id,
			name: campaignName(campaign),
			spend: money(campaign.spend),
			spendShare: share(campaign.spend, spend),
			conversations: count(campaign.conversations),
			conversationShare: share(campaign.conversations, conversations),
			cost: money(campaign.costPerConversation),
			days: plural(campaign.spendDays, 'día con gasto', 'días con gasto'),
		})),
		takeaway: campaignTakeaway(campaigns),
	};
}

/** «Este mes»: what was sold in the running month and how much of it is paid. */
export function presentMonth(totals: SalesSummary['totals']) {
	return [
		{ label: 'Ventas', value: count(totals.count) },
		{ label: 'Ingresos', value: money(totals.revenue) },
		{ label: 'Cobrado', value: money(totals.collected) },
	];
}

export function presentNumbers(funnel: WeeklyFunnel): NumbersView {
	const { last4 } = funnel;
	return {
		range: dateRange(last4.startDate, last4.endDate),
		tiles: buildTiles(funnel),
		columns: COLUMNS.map(([label]) => label),
		weeks: funnel.weeks.map((week) => ({
			startDate: week.startDate,
			label: dateRange(week.startDate, week.endDate),
			cells: COLUMNS.map(([, cell]) => cell(week)),
		})),
		campaigns: funnel.campaigns && buildCampaigns(funnel.campaigns),
		sources:
			last4.orders &&
			[...last4.orders.sources]
				.sort((a, b) => b.count - a.count || b.revenue - a.revenue)
				.map((entry) => ({
					label: SALE_SOURCE_LABELS[entry.source],
					count: plural(entry.count, 'pedido', 'pedidos'),
					revenue: money(entry.revenue),
				})),
	};
}

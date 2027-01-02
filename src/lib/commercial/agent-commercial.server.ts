/**
 * Server-only: the figures an agent may read without a session. Every object is built field by
 * field, so a field added to a loader (an order id, a name, a phone) never leaves by itself.
 */
import { loadDemoLinks } from '@/lib/commercial/demo-inventory.server';
import { buildNumbersAttention, type CommercialNumbers } from '@/lib/commercial/numbers-attention';
import type { CampaignFigures, FunnelFigures } from '@/lib/commercial/weekly-funnel';
import { loadCommercialNumbers } from '@/lib/commercial/weekly-funnel.server';
import { valueOrNull } from '@/lib/server/settled-read';
import { commercialPeriod } from '@/lib/tracking/commercial-period';
import { DEMO_REPORT_DAYS, loadDemoReport } from '@/lib/tracking/demo-conversion-report.server';
import type { MetaDelivery } from '@/lib/tracking/meta-delivery';
import { loadMetaDelivery } from '@/lib/tracking/meta-delivery.server';

type Ads = NonNullable<FunnelFigures['ads']>;
type Leads = NonNullable<FunnelFigures['leads']>;
type Orders = NonNullable<FunnelFigures['orders']>;
type Month = NonNullable<CommercialNumbers['month']>;

const adsFigures = (ads: Ads) => ({
	spend: ads.spend,
	spendDays: ads.spendDays,
	conversations: ads.conversations,
	conversationDays: ads.conversationDays,
	conversationsComplete: ads.conversationsComplete,
	costPerConversation: ads.costPerConversation,
});

const leadFigures = (leads: Leads) => ({
	qualified: leads.qualified,
	lost: leads.lost,
	lostByReason: leads.lostByReason.map(({ reason, count }) => ({ reason, count })),
});

const sourceFigures = (sources: Orders['sources']) =>
	sources.map(({ source, count, revenue }) => ({ source, count, revenue }));

const orderFigures = (orders: Orders) => ({
	confirmed: orders.confirmed,
	fromMeta: orders.fromMeta,
	unknownSource: orders.unknownSource,
	sources: sourceFigures(orders.sources),
	revenue: orders.revenue,
	collected: orders.collected,
});

const rangeFigures = (range: FunnelFigures) => ({
	startDate: range.startDate,
	endDate: range.endDate,
	ads: range.ads && adsFigures(range.ads),
	leads: range.leads && leadFigures(range.leads),
	orders: range.orders && orderFigures(range.orders),
	costPerOrder: range.costPerOrder,
});

const campaignFigures = (campaign: CampaignFigures) => ({
	id: campaign.id,
	name: campaign.name,
	...adsFigures(campaign),
});

const monthFigures = (month: Month) => ({
	count: month.count,
	revenue: month.revenue,
	collected: month.collected,
	discounts: month.discounts,
	averageTicket: month.averageTicket,
	sources: sourceFigures(month.sources),
});

async function readNumbers(now: Date) {
	const numbers = await loadCommercialNumbers(now);
	const { funnel, month, failedDeliveries } = numbers;
	return {
		weeks: funnel.weeks.map(rangeFigures),
		last4: rangeFigures(funnel.last4),
		previous4: rangeFigures(funnel.previous4),
		campaigns: funnel.campaigns && funnel.campaigns.map(campaignFigures),
		lastSpendDate: funnel.lastSpendDate,
		month: month && monthFigures(month),
		failedDeliveries,
		// Only id and title: the action of an item can link to one order.
		attention: buildNumbersAttention(numbers, now).items.map(({ id, title }) => ({
			id,
			title,
		})),
	};
}

async function readDemos(now: Date) {
	const links = await loadDemoLinks();
	const { site, demos } = await loadDemoReport(
		links.map(({ slug }) => slug),
		now,
	);
	const { startDate, endDate } = commercialPeriod(DEMO_REPORT_DAYS, now);
	return {
		startDate,
		endDate,
		site: {
			sessions: site.sessions,
			demoSessions: site.demoSessions,
			whatsappSessions: site.whatsappSessions,
		},
		items: links.map(({ slug, title, href }) => {
			const figures = demos[slug];
			const opened = figures?.opened ?? null;
			return {
				slug,
				title,
				href,
				views: figures?.views ?? null,
				opened: opened && { sessions: opened.sessions, of: opened.of },
				contacted: figures?.contacted ?? null,
			};
		}),
	};
}

const deliveryFigures = (delivery: MetaDelivery) => ({
	mode: delivery.mode,
	status: delivery.status,
	waiting: delivery.waiting,
	failed: delivery.failed,
	unconfirmed: delivery.unconfirmed,
	olderFailures: delivery.olderFailures,
	expiredClaims: delivery.expiredClaims,
	scheduledRetries: delivery.scheduledRetries,
	// Counts: the lists name orders.
	depositsWithoutEvent: delivery.depositsWithoutEvent.length,
	settlementsWithoutEvent: delivery.settlementsWithoutEvent.length,
});

/** A block that cannot be read is null and the others still arrive; null is «no data», not zero. */
export async function loadAgentCommercial(now = new Date()) {
	const [numbers, demos, delivery] = await Promise.allSettled([
		readNumbers(now),
		readDemos(now),
		loadMetaDelivery(now).then(deliveryFigures),
	]);
	return {
		generatedAt: now.toISOString(),
		numbers: valueOrNull(numbers, 'agent numbers'),
		demos: valueOrNull(demos, 'agent demos'),
		delivery: valueOrNull(delivery, 'agent delivery'),
	};
}

export type AgentCommercial = Awaited<ReturnType<typeof loadAgentCommercial>>;

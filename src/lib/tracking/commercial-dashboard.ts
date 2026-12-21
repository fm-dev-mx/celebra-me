import { labelLeadStage } from '@/lib/commercial/lead-record';
import { buildSalesSummary, type QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';
import type { SaleSource } from '@/lib/commercial/quick-sale/sale-sources';
import { buildCapiHealthChecks } from '@/lib/tracking/commercial-capi-health';

type EventProperties = Record<string, unknown>;

export interface CommercialSessionRow {
	id: string;
	route_class: string;
	is_internal: boolean;
	source?: string | null;
	medium?: string | null;
	campaign?: string | null;
	last_seen_at?: string | null;
}

export interface CommercialEventRow {
	event_name: string;
	event_properties: EventProperties;
	source?: string | null;
	medium?: string | null;
	campaign?: string | null;
	consent_snapshot?: Record<string, unknown> | null;
	occurred_at?: string | null;
	is_internal?: boolean | null;
}

export interface CommercialLeadRow {
	id?: string;
	/** Legacy column the code only writes as `new`; the real progress is `stage`. */
	status: string;
	stage?: string | null;
	/** Set when the lead belongs to a sale registered after the fact; nobody has to review it. */
	is_past_sale?: boolean | null;
	channel: string;
	customer_id?: string | null;
	utm_source?: string | null;
	utm_medium?: string | null;
	utm_campaign?: string | null;
	lead_code?: string;
	name?: string;
	email?: string | null;
	phone?: string | null;
	phone_e164?: string | null;
	event_type?: string | null;
	package_interest?: string | null;
	created_at?: string;
}

export interface CommercialDashboardRows {
	sessions: CommercialSessionRow[];
	events: CommercialEventRow[];
	leads: CommercialLeadRow[];
	orders?: SalesOrderSummaryRow[];
	conversions?: ConversionSummaryRow[];
}

export interface SalesOrderSummaryRow {
	id: string;
	order_number?: string | null;
	customer_id?: string | null;
	lead_id?: string | null;
	status: string;
	total_amount: number | string;
	amount_paid: number | string;
	deposit_amount?: number | string | null;
	event_type?: string | null;
	package_name?: string | null;
	created_at?: string;
	deposit_paid_at?: string | null;
	is_past_sale?: boolean | null;
	is_courtesy?: boolean | null;
	discount_amount?: number | string | null;
	refunded_amount?: number | string | null;
	sale_source?: SaleSource | null;
	sold_at?: string | null;
	confirmed_at?: string | null;
}

export interface ConversionSummaryRow {
	id: string;
	order_id?: string | null;
	lead_id?: string | null;
	event_id?: string | null;
	event_name?: string | null;
	status: 'pending' | 'sending' | 'sent' | 'failed' | 'skipped' | 'ambiguous';
	customer_id?: string | null;
	created_at?: string | null;
	updated_at?: string | null;
	last_error_message?: string | null;
	next_attempt_at?: string | null;
	claim_expires_at?: string | null;
	claimed_at?: string | null;
}

export interface CountItem {
	label: string;
	count: number;
}

interface DataContextSummary {
	periodLabel: string;
	scopeLabel: string;
	limitNotice: string;
	lastActivityAt: string | null;
	lastTrackingEventAt: string | null;
	lastCommercialUpdateAt: string | null;
}

interface KeyTrackingEventCounts {
	pageViewed: number;
	demoViewed: number;
	ctaClicked: number;
	whatsappClicked: number;
}

export interface CommercialDashboardSummary {
	totals: {
		sessions: number;
		internalSessions: number;
		ctaClicks: number;
		whatsappClicks: number;
		demoViews: number;
		leads: number;
		/** Every lead still in the first stage, not only the ones listed in `recentLeads`. */
		newLeads: number;
	};
	/** Confirmed orders of the whole history, without QA, cancelled orders or past sales. */
	sales: {
		orders: number;
		paidOrders: number;
		revenue: number;
		collected: number;
		averageTicket: number | null;
	};
	ordersByStatus: CountItem[];
	topRevenueByEventType: CountItem[];
	topCtas: CountItem[];
	topDemos: CountItem[];
	scrollDepth: CountItem[];
	sections: CountItem[];
	campaigns: CountItem[];
	leadsByStage: CountItem[];
	leadsByChannel: CountItem[];
	recentLeads: CommercialLeadRow[];
	conversionStatusCounts: Record<ConversionSummaryRow['status'], number>;
	/** Same counts for rows whose last change is within `CAPI_STATUS_WINDOW_DAYS`. */
	recentConversionStatusCounts: Record<ConversionSummaryRow['status'], number>;
	ordersWithPendingBalance: number;
	ordersWithDepositMissingCapi: number;
	ordersWithInconsistentValues: number;
	outboxRowsMissingOrder: number;
	staleSendingEvents: number;
	futureRetryEvents: number;
	terminalEventsWithActiveDeliveryState: number;
	historicalPaidOrdersWithoutPurchase?: HistoricalPaidOrderDiagnostic[];
	/** Fully paid orders (not past sales) with no OrderSettled outbox row. */
	settledOrdersWithoutEvent?: HistoricalPaidOrderDiagnostic[];
	keyTrackingEventCounts: KeyTrackingEventCounts;
	lastConversionAttemptAt: string | null;
	dataContext: DataContextSummary;
	/** Consent distribution of the visitor events; `lead_created` is written by the server. */
	trackingQuality: {
		totalEvents: number;
		analyticsConsented: number;
		analyticsBlocked: number;
		marketingConsented: number;
		marketingBlocked: number;
	};
}

export interface HistoricalPaidOrderDiagnostic {
	orderId: string;
	orderNumber: string | null;
	customerId: string | null;
	leadId: string | null;
	status: 'deposit_paid' | 'paid';
	depositPaidAt: string | null;
}

export type HealthSeverity = 'correct' | 'attention' | 'error' | 'safe-disabled';

interface CommercialMetricCard {
	id: string;
	label: string;
	value: string;
	helper?: string;
	muted?: boolean;
}

export interface CommercialHealthCheck {
	label: string;
	status: HealthSeverity;
	value: string;
	helper?: string;
}

interface CommercialHealthWarning {
	label: string;
	count: number;
	severity: Extract<HealthSeverity, 'attention' | 'error'>;
	helper: string;
}

export interface CommercialDashboardViewModel {
	trackingQualityCards: CommercialMetricCard[];
	executiveMetrics: CommercialMetricCard[];
	activeAlerts: number;
	health: {
		tracking: {
			status: HealthSeverity;
			label: string;
			message: string;
			checks: CommercialHealthCheck[];
		};
		capi: {
			status: HealthSeverity;
			label: string;
			message: string;
			checks: CommercialHealthCheck[];
		};
		commercial: {
			status: HealthSeverity;
			label: string;
			message: string;
			warnings: CommercialHealthWarning[];
		};
	};
}

const LEAD_CHANNEL_LABELS: Record<string, string> = {
	contact_form: 'Formulario',
	whatsapp: 'WhatsApp',
	manual: 'Manual',
};

export function labelLeadChannel(channel: string | undefined | null): string {
	return channel ? (LEAD_CHANNEL_LABELS[channel] ?? channel) : 'Sin canal';
}

function increment(map: Map<string, number>, label: string | undefined | null): void {
	const normalized = label?.trim() || 'Sin clasificar';
	map.set(normalized, (map.get(normalized) ?? 0) + 1);
}

function toCountItems(map: Map<string, number>): CountItem[] {
	return [...map.entries()]
		.map(([label, count]) => ({ label, count }))
		.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function campaignLabel(
	source?: string | null,
	medium?: string | null,
	campaign?: string | null,
): string {
	const parts = [source, medium, campaign].map((value) => value?.trim()).filter(Boolean);
	return parts.length ? parts.join(' / ') : 'Directo / sin campaña';
}

function propertyAsString(properties: EventProperties, key: string): string | undefined {
	const value = properties[key];
	if (typeof value === 'string') return value;
	if (typeof value === 'number') return String(value);
	return undefined;
}

const QUERY_LIMIT_NOTICE =
	'Consulta paginada de todos los registros disponibles. La cobertura histórica de medición requiere validación.';

const EMPTY_CONVERSION_COUNTS: Record<ConversionSummaryRow['status'], number> = {
	pending: 0,
	sending: 0,
	sent: 0,
	failed: 0,
	skipped: 0,
	ambiguous: 0,
};

const TRACKING_EVENT = {
	PAGE_VIEWED: 'page_viewed',
	DEMO_VIEWED: 'demo_viewed',
	CTA_CLICKED: 'cta_clicked',
	WHATSAPP_CONTACT_CLICKED: 'whatsapp_contact_clicked',
	LEAD_CREATED: 'lead_created',
	SCROLL_DEPTH_REACHED: 'scroll_depth_reached',
	SECTION_SEEN: 'section_seen',
} as const;

/** Orders that count as a sale: confirmed or with a payment recorded on a live order. */
const SALE_STATUSES: ReadonlySet<string> = new Set(['confirmed', 'deposit_paid', 'paid']);

/** Failures older than this are history and no longer mark the CAPI as failing today. */
const CAPI_STATUS_WINDOW_DAYS = 7;

export function formatCount(value: number): string {
	return new Intl.NumberFormat('es-MX').format(value);
}

export function formatCurrency(value: number, fractionDigits: number = 2): string {
	return new Intl.NumberFormat('es-MX', {
		style: 'currency',
		currency: 'MXN',
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: Math.max(fractionDigits, 2),
	}).format(value);
}

export { formatDateTime } from '@/lib/tracking/commercial-period';

function latestDate(values: Array<string | null | undefined>): string | null {
	const sorted = values
		.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
		.sort()
		.reverse();
	return sorted[0] ?? null;
}

/** A row without a date cannot be proven old, so it counts as recent. */
function isRecentConversion(conversion: ConversionSummaryRow, now: Date): boolean {
	const changedAt = conversion.updated_at ?? conversion.created_at;
	if (!changedAt) return true;
	return Date.parse(changedAt) >= now.getTime() - CAPI_STATUS_WINDOW_DAYS * 86_400_000;
}

function countConversionsByStatus(
	conversions: ConversionSummaryRow[],
): Record<ConversionSummaryRow['status'], number> {
	const counts = { ...EMPTY_CONVERSION_COUNTS };
	for (const conversion of conversions) {
		counts[conversion.status] += 1;
	}
	return counts;
}

/**
 * Build single-pass event metrics: histograms, consent distribution, event counts, latest timestamp.
 * Replaces repeated filter()+length calls with one O(n) pass.
 */
function summarizeEventMetrics(externalEvents: CommercialEventRow[]) {
	const topCtas = new Map<string, number>();
	const topDemos = new Map<string, number>();
	const scrollDepth = new Map<string, number>();
	const sections = new Map<string, number>();
	const eventCounts: Record<string, number> = {};

	let analyticsConsented = 0;
	let analyticsBlocked = 0;
	let marketingConsented = 0;
	let marketingBlocked = 0;
	let visitorEvents = 0;
	let lastEventAt: string | null = null;

	for (const event of externalEvents) {
		eventCounts[event.event_name] = (eventCounts[event.event_name] ?? 0) + 1;

		if (
			event.event_name === TRACKING_EVENT.CTA_CLICKED ||
			event.event_name === TRACKING_EVENT.WHATSAPP_CONTACT_CLICKED
		) {
			increment(topCtas, propertyAsString(event.event_properties, 'cta_id'));
		}
		if (event.event_name === TRACKING_EVENT.DEMO_VIEWED) {
			increment(topDemos, propertyAsString(event.event_properties, 'demo_slug'));
		}
		if (event.event_name === TRACKING_EVENT.SCROLL_DEPTH_REACHED) {
			const bucket = propertyAsString(event.event_properties, 'depth_bucket');
			increment(scrollDepth, bucket ? `${bucket}%` : undefined);
		}
		if (event.event_name === TRACKING_EVENT.SECTION_SEEN) {
			increment(sections, propertyAsString(event.event_properties, 'section_id'));
		}

		// Consent distribution. The server writes lead_created with a fixed snapshot, so it says
		// nothing about what the visitor chose.
		if (event.event_name !== TRACKING_EVENT.LEAD_CREATED) {
			const snapshot = event.consent_snapshot;
			visitorEvents += 1;
			if (snapshot?.analytics === true) analyticsConsented += 1;
			else analyticsBlocked += 1;
			if (snapshot?.marketing === true) marketingConsented += 1;
			else marketingBlocked += 1;
		}

		// Latest event timestamp (single-pass, no sort needed).
		if (event.occurred_at && (!lastEventAt || event.occurred_at > lastEventAt)) {
			lastEventAt = event.occurred_at;
		}
	}

	return {
		topCtas,
		topDemos,
		scrollDepth,
		sections,
		visitorEvents,
		analyticsConsented,
		analyticsBlocked,
		marketingConsented,
		marketingBlocked,
		lastEventAt,
		eventCounts,
	};
}

function toSaleRecord(order: SalesOrderSummaryRow): QuickSaleRecord {
	return {
		id: order.id,
		orderNumber: order.order_number ?? '',
		status: order.status,
		customerName: null,
		eventType: order.event_type ?? '',
		packageId: null,
		packageName: order.package_name ?? null,
		totalAmount: Number(order.total_amount) || 0,
		discountAmount: Number(order.discount_amount) || 0,
		amountPaid: Number(order.amount_paid) || 0,
		refundedAmount: Number(order.refunded_amount) || 0,
		saleSource: order.sale_source ?? null,
		isPastSale: order.is_past_sale === true,
		isCourtesy: order.is_courtesy === true,
		// QA records leave the rows before they get here (excludeClassifiedTestRecords).
		isTestQa: false,
		soldAt: order.sold_at ?? null,
		confirmedAt: order.confirmed_at ?? null,
		createdAt: order.created_at ?? '1970-01-01T00:00:00.000Z',
		cancelledAt: null,
		cancelReason: null,
		invitationId: null,
		invitationTitle: null,
	};
}

/**
 * Headline sales, computed by the same summary as the sales registry. Past sales are left out here
 * because this block has no months; the registry shows each one in the month it happened.
 */
function summarizeSales(orders: SalesOrderSummaryRow[]) {
	const sales = orders
		.filter((order) => SALE_STATUSES.has(order.status) && order.is_past_sale !== true)
		.map(toSaleRecord);
	const { totals } = buildSalesSummary(sales);
	const revenueByEventType = new Map<string, number>();
	for (const sale of sales) {
		const label = sale.packageName || sale.eventType;
		if (!label || sale.totalAmount <= 0) continue;
		revenueByEventType.set(label, (revenueByEventType.get(label) ?? 0) + sale.totalAmount);
	}
	return {
		sales: {
			orders: totals.count,
			paidOrders: sales.filter((sale) => sale.amountPaid > 0).length,
			revenue: totals.revenue,
			collected: totals.collected,
			averageTicket: totals.averageTicket,
		},
		revenueByEventType,
	};
}

function processOrderMetrics(
	orders: SalesOrderSummaryRow[],
	conversions: ConversionSummaryRow[],
	at: Date,
) {
	const ordersByStatus = new Map<string, number>();
	const conversionOrderIds = new Set(
		conversions
			.map((c) => c.order_id)
			.filter((id): id is string => typeof id === 'string' && id.length > 0),
	);

	let ordersWithPendingBalance = 0;
	let ordersWithDepositMissingCapi = 0;
	let ordersWithInconsistentValues = 0;
	const orderIds = new Set(orders.map((order) => order.id));
	const now = at.getTime();
	// Browser Contact and Lead rows have no order by design; only a Purchase needs one.
	const outboxRowsMissingOrder = conversions.filter(
		(conversion) =>
			(conversion.event_name ?? 'Purchase') === 'Purchase' &&
			(!conversion.order_id || !orderIds.has(conversion.order_id)),
	).length;
	const staleSendingEvents = conversions.filter(
		(conversion) =>
			conversion.status === 'sending' &&
			Boolean(conversion.claim_expires_at) &&
			new Date(conversion.claim_expires_at!).getTime() <= now,
	).length;
	const futureRetryEvents = conversions.filter(
		(conversion) =>
			conversion.status === 'failed' &&
			Boolean(conversion.next_attempt_at) &&
			new Date(conversion.next_attempt_at!).getTime() > now,
	).length;
	const terminalEventsWithActiveDeliveryState = conversions.filter(
		(conversion) =>
			conversion.status === 'sent' &&
			Boolean(
				conversion.next_attempt_at || conversion.claimed_at || conversion.claim_expires_at,
			),
	).length;

	for (const order of orders) {
		increment(ordersByStatus, order.status);

		const paid = Number(order.amount_paid) || 0;
		const total = Number(order.total_amount) || 0;
		if (SALE_STATUSES.has(order.status) && total > paid) ordersWithPendingBalance++;
		if (paid > total) ordersWithInconsistentValues++;
		if (paid > 0 && !conversionOrderIds.has(order.id)) {
			ordersWithDepositMissingCapi++;
		}
	}

	const conversionStatusCounts = countConversionsByStatus(conversions);
	const recentConversionStatusCounts = countConversionsByStatus(
		conversions.filter((conversion) => isRecentConversion(conversion, at)),
	);
	const lastConversionAttemptAt = latestDate(
		conversions.map((c) => c.updated_at ?? c.created_at),
	);

	return {
		ordersByStatus,
		ordersWithPendingBalance,
		ordersWithDepositMissingCapi,
		ordersWithInconsistentValues,
		outboxRowsMissingOrder,
		staleSendingEvents,
		futureRetryEvents,
		terminalEventsWithActiveDeliveryState,
		conversionStatusCounts,
		recentConversionStatusCounts,
		lastConversionAttemptAt,
	};
}

function computeDataContext(
	externalSessions: CommercialSessionRow[],
	externalEvents: CommercialEventRow[],
	leads: CommercialLeadRow[],
	orders: SalesOrderSummaryRow[],
	lastConversionAttemptAt: string | null,
	lastEventAt: string | null,
): DataContextSummary {
	return {
		periodLabel: 'Mostrando datos históricos disponibles',
		scopeLabel: 'Sin filtro de fechas activo',
		limitNotice: QUERY_LIMIT_NOTICE,
		lastTrackingEventAt: lastEventAt,
		lastCommercialUpdateAt: latestDate([
			...leads.map((l) => l.created_at),
			...orders.map((o) => o.deposit_paid_at ?? o.created_at),
			lastConversionAttemptAt,
		]),
		lastActivityAt: latestDate([
			...externalSessions.map((s) => s.last_seen_at),
			...externalEvents.map((e) => e.occurred_at),
			...leads.map((l) => l.created_at),
			...orders.map((o) => o.deposit_paid_at ?? o.created_at),
			lastConversionAttemptAt,
		]),
	};
}

/** @internal Not part of public API — only used by loadCommercialDashboardData and tests */
export function summarizeCommercialAnalytics(
	rows: CommercialDashboardRows,
	now: Date = new Date(),
): CommercialDashboardSummary {
	const externalSessions = rows.sessions.filter((session) => !session.is_internal);
	const internalSessions = rows.sessions.filter((session) => session.is_internal);
	const externalEvents = rows.events.filter((event) => event.is_internal !== true);
	const leads = rows.leads.filter((lead) => lead.is_past_sale !== true);
	const orders = rows.orders ?? [];
	const conversions = rows.conversions ?? [];

	// Campaign traffic counts external sessions only; events and leads belong to those sessions.
	const campaignMap = new Map<string, number>();
	externalSessions.forEach((session) => {
		increment(campaignMap, campaignLabel(session.source, session.medium, session.campaign));
	});

	// Events: everything in one pass.
	const eventMetrics = summarizeEventMetrics(externalEvents);

	// Leads.
	const leadsByStage = new Map<string, number>();
	const leadsByChannel = new Map<string, number>();
	leads.forEach((lead) => {
		increment(leadsByStage, labelLeadStage(lead.stage));
		increment(leadsByChannel, labelLeadChannel(lead.channel));
	});

	// Orders & conversions.
	const salesMetrics = processOrderMetrics(orders, conversions, now);
	const { sales, revenueByEventType } = summarizeSales(orders);

	const keyTrackingEventCounts: KeyTrackingEventCounts = {
		pageViewed: eventMetrics.eventCounts[TRACKING_EVENT.PAGE_VIEWED] ?? 0,
		demoViewed: eventMetrics.eventCounts[TRACKING_EVENT.DEMO_VIEWED] ?? 0,
		ctaClicked: eventMetrics.eventCounts[TRACKING_EVENT.CTA_CLICKED] ?? 0,
		whatsappClicked: eventMetrics.eventCounts[TRACKING_EVENT.WHATSAPP_CONTACT_CLICKED] ?? 0,
	};

	return {
		totals: {
			sessions: externalSessions.length,
			internalSessions: internalSessions.length,
			ctaClicks: eventMetrics.eventCounts[TRACKING_EVENT.CTA_CLICKED] ?? 0,
			whatsappClicks: eventMetrics.eventCounts[TRACKING_EVENT.WHATSAPP_CONTACT_CLICKED] ?? 0,
			demoViews: eventMetrics.eventCounts[TRACKING_EVENT.DEMO_VIEWED] ?? 0,
			leads: leads.length,
			newLeads: leads.filter((lead) => lead.stage === 'new').length,
		},
		sales,
		ordersByStatus: toCountItems(salesMetrics.ordersByStatus),
		topRevenueByEventType: toCountItems(revenueByEventType).slice(0, 8),
		topCtas: toCountItems(eventMetrics.topCtas).slice(0, 8),
		topDemos: toCountItems(eventMetrics.topDemos).slice(0, 8),
		scrollDepth: toCountItems(eventMetrics.scrollDepth),
		sections: toCountItems(eventMetrics.sections).slice(0, 10),
		campaigns: toCountItems(campaignMap).slice(0, 10),
		leadsByStage: toCountItems(leadsByStage),
		leadsByChannel: toCountItems(leadsByChannel),
		recentLeads: leads.slice(0, 10),
		conversionStatusCounts: salesMetrics.conversionStatusCounts,
		recentConversionStatusCounts: salesMetrics.recentConversionStatusCounts,
		ordersWithPendingBalance: salesMetrics.ordersWithPendingBalance,
		ordersWithDepositMissingCapi: salesMetrics.ordersWithDepositMissingCapi,
		ordersWithInconsistentValues: salesMetrics.ordersWithInconsistentValues,
		outboxRowsMissingOrder: salesMetrics.outboxRowsMissingOrder,
		staleSendingEvents: salesMetrics.staleSendingEvents,
		futureRetryEvents: salesMetrics.futureRetryEvents,
		terminalEventsWithActiveDeliveryState: salesMetrics.terminalEventsWithActiveDeliveryState,
		keyTrackingEventCounts,
		lastConversionAttemptAt: salesMetrics.lastConversionAttemptAt,
		dataContext: computeDataContext(
			externalSessions,
			externalEvents,
			leads,
			orders,
			salesMetrics.lastConversionAttemptAt,
			eventMetrics.lastEventAt,
		),
		trackingQuality: {
			totalEvents: eventMetrics.visitorEvents,
			analyticsConsented: eventMetrics.analyticsConsented,
			analyticsBlocked: eventMetrics.analyticsBlocked,
			marketingConsented: eventMetrics.marketingConsented,
			marketingBlocked: eventMetrics.marketingBlocked,
		},
	};
}

function normalizeCapiDeliveryMode(
	mode: string | undefined | null,
): 'disabled' | 'test' | 'production' {
	const normalized = mode?.trim().toLowerCase();
	if (normalized === 'test' || normalized === 'production') return normalized;
	return 'disabled';
}

function buildKeyTrackingEvents(summary: CommercialDashboardSummary) {
	return [
		{
			label: 'Páginas vistas',
			count: summary.keyTrackingEventCounts.pageViewed,
			detectedHelper: 'Se registraron vistas de página.',
			missingHelper: 'Sin vistas de página registradas todavía.',
		},
		{
			label: 'Demos',
			count: summary.keyTrackingEventCounts.demoViewed,
			detectedHelper: 'Se registraron vistas de demos.',
			missingHelper: 'Sin vistas de demos registradas todavía.',
		},
		{
			label: 'CTAs',
			count: summary.keyTrackingEventCounts.ctaClicked,
			detectedHelper: 'Se registraron clics en llamadas a la acción.',
			missingHelper: 'Sin clics CTA registrados todavía.',
		},
		{
			label: 'WhatsApp',
			count: summary.keyTrackingEventCounts.whatsappClicked,
			detectedHelper: 'Se registraron intenciones por WhatsApp.',
			missingHelper: 'Sin intenciones de WhatsApp registradas todavía.',
		},
	];
}

/**
 * Failures count for the recent window only, so an old one does not mark the CAPI as failing
 * forever. A row still waiting in the queue is a current state whatever its age.
 */
function resolveCapiStatus(
	capiMode: 'disabled' | 'test' | 'production',
	summary: CommercialDashboardSummary,
): HealthSeverity {
	if (capiMode === 'disabled') return 'safe-disabled';
	const recent = summary.recentConversionStatusCounts;
	if (recent.failed + recent.ambiguous > 0) return 'error';
	const queued = summary.conversionStatusCounts;
	if (queued.pending + queued.sending > 0) return 'attention';
	return 'correct';
}

function buildCommercialWarnings(summary: CommercialDashboardSummary): CommercialHealthWarning[] {
	const warnings: CommercialHealthWarning[] = [];

	if (summary.ordersWithPendingBalance > 0) {
		warnings.push({
			label: 'Órdenes con saldo pendiente',
			count: summary.ordersWithPendingBalance,
			severity: 'attention',
			helper: 'Revisa seguimiento comercial o pago final cuando aplique.',
		});
	}
	if (summary.ordersWithInconsistentValues > 0) {
		warnings.push({
			label: 'Órdenes con valores inconsistentes',
			count: summary.ordersWithInconsistentValues,
			severity: 'error',
			helper: 'El monto pagado supera el total de la orden.',
		});
	}

	return warnings;
}

function resolveCommercialStatus(warnings: CommercialHealthWarning[]): HealthSeverity {
	if (warnings.some((warning) => warning.severity === 'error')) return 'error';
	return warnings.length > 0 ? 'attention' : 'correct';
}

function buildTrackingQualityCards(summary: CommercialDashboardSummary): CommercialMetricCard[] {
	return [
		{
			id: 'analyticsConsented',
			label: 'Eventos con consentimiento analítico',
			value: formatCount(summary.trackingQuality.analyticsConsented),
		},
		{
			id: 'analyticsBlocked',
			label: 'Eventos sin consentimiento analítico',
			value: formatCount(summary.trackingQuality.analyticsBlocked),
			muted: true,
		},
		{
			id: 'marketingConsented',
			label: 'Eventos con consentimiento marketing',
			value: formatCount(summary.trackingQuality.marketingConsented),
		},
		{
			id: 'marketingBlocked',
			label: 'Eventos sin consentimiento marketing',
			value: formatCount(summary.trackingQuality.marketingBlocked),
			muted: true,
		},
		{
			id: 'totalEvents',
			label: 'Eventos externos del visitante',
			value: formatCount(summary.trackingQuality.totalEvents),
		},
	];
}

export function buildCommercialDashboardViewModel(
	summary: CommercialDashboardSummary,
	options: { capiDeliveryMode?: string | null } = {},
): CommercialDashboardViewModel {
	const capiMode = normalizeCapiDeliveryMode(options.capiDeliveryMode);
	const capiModeLabel =
		capiMode === 'disabled' ? 'Desactivado' : capiMode === 'test' ? 'Prueba' : 'Producción';
	const keyEvents = buildKeyTrackingEvents(summary);
	const missingKeyEvents = keyEvents.filter((event) => event.count === 0);
	const hasTracking = summary.trackingQuality.totalEvents > 0;
	const trackingStatus: HealthSeverity =
		hasTracking && missingKeyEvents.length === 0 ? 'correct' : 'attention';
	const capiStatus = resolveCapiStatus(capiMode, summary);
	const commercialWarnings = buildCommercialWarnings(summary);
	const commercialStatus = resolveCommercialStatus(commercialWarnings);

	const executiveMetrics: CommercialMetricCard[] = [
		{
			id: 'sessions',
			label: 'Sesiones externas',
			value: formatCount(summary.totals.sessions),
		},
		{
			id: 'whatsappIntent',
			label: 'Intenciones WhatsApp',
			value: formatCount(summary.totals.whatsappClicks),
		},
		{
			id: 'leads',
			label: 'Leads registrados',
			value: formatCount(summary.totals.leads),
			helper: 'Los de la web son toques al botón de WhatsApp, no conversaciones.',
		},
		{
			id: 'orders',
			label: 'Pedidos confirmados',
			value: formatCount(summary.sales.orders),
		},
		{
			id: 'revenue',
			label: 'Ingresos',
			value: formatCurrency(summary.sales.revenue),
			helper: 'Total acordado de los pedidos confirmados.',
		},
		{
			id: 'paidOrders',
			label: 'Pedidos con pago',
			value: formatCount(summary.sales.paidOrders),
		},
		{
			id: 'collected',
			label: 'Cobrado',
			value: formatCurrency(summary.sales.collected),
		},
		{
			id: 'averageTicket',
			label: 'Ticket promedio',
			value:
				summary.sales.averageTicket === null
					? 'Sin dato'
					: formatCurrency(summary.sales.averageTicket),
		},
		{
			id: 'commercialAlerts',
			label: 'Alertas comerciales',
			value: formatCount(commercialWarnings.length),
			helper:
				commercialWarnings.length > 0
					? 'Revisa la pestaña Salud del sistema para más detalles.'
					: undefined,
		},
	];

	return {
		trackingQualityCards: buildTrackingQualityCards(summary),
		executiveMetrics,
		activeAlerts: commercialWarnings.length,
		health: {
			tracking: {
				status: trackingStatus,
				label:
					trackingStatus === 'correct' ? 'Tracking activo' : 'Tracking requiere atención',
				message: hasTracking
					? 'Hay eventos propios persistidos para el dashboard comercial.'
					: 'Todavía no hay eventos de tracking persistidos.',
				checks: keyEvents.map((event) => ({
					label: event.label,
					status: event.count > 0 ? 'correct' : 'attention',
					value: formatCount(event.count),
					helper: event.count > 0 ? event.detectedHelper : event.missingHelper,
				})),
			},
			capi: {
				status: capiStatus,
				label:
					capiMode === 'disabled'
						? 'Desactivado de forma segura'
						: capiStatus === 'error'
							? 'CAPI con errores'
							: 'CAPI operativo',
				message:
					capiMode === 'disabled'
						? 'CAPI desactivado de forma segura: no se envían eventos reales a Meta.'
						: capiMode === 'test'
							? 'CAPI está en modo prueba; usa eventos de test de Meta.'
							: 'CAPI está configurado en modo producción.',
				checks: buildCapiHealthChecks(summary, capiStatus, capiModeLabel),
			},
			commercial: {
				status: commercialStatus,
				label:
					commercialStatus === 'correct'
						? 'Datos comerciales sin alertas'
						: 'Datos comerciales con alertas',
				message:
					commercialWarnings.length === 0
						? 'No se detectaron inconsistencias básicas en órdenes y conversiones cargadas.'
						: 'Revisa las alertas antes de interpretar ingresos o conversiones.',
				warnings: commercialWarnings,
			},
		},
	};
}

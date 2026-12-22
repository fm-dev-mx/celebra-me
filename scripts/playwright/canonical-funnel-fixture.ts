/**
 * Synthetic answers for the reads of the «Números» view. Any other CRM read stays empty, so the rest
 * of the dashboard and the sales registry still start without records.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const MAZATLAN_OFFSET_MS = 7 * 60 * 60 * 1000;

const localToday = () => new Date(Date.now() - MAZATLAN_OFFSET_MS);
const daysSinceMonday = () => (localToday().getUTCDay() + 6) % 7;

/** Date of a day (0 = Monday) of the completed week `weeksAgo` back (0 = the last one). */
function dayOf(weeksAgo: number, day: number): string {
	return new Date(
		localToday().getTime() - (daysSinceMonday() + 7 * (weeksAgo + 1) - day) * DAY_MS,
	)
		.toISOString()
		.slice(0, 10);
}

/** Wednesday morning of that week. */
const during = (weeksAgo: number) => `${dayOf(weeksAgo, 2)}T18:00:00Z`;

function adsWeek(weeksAgo: number, days: number, raw: Record<string, number>) {
	return Array.from({ length: days }, (_, day) => ({
		insight_date: dayOf(weeksAgo, day),
		object_id: 'funnel-campaign',
		raw: { campaign_name: 'XV de prueba', ...raw },
	}));
}

const ads = () => [
	// The week in progress up to yesterday: outside every figure, and it proves the spend is current.
	...adsWeek(-1, daysSinceMonday(), { spend: 999, conversations_started: 99 }),
	...adsWeek(0, 7, { spend: 100, conversations_started: 5 }),
	...adsWeek(1, 5, { spend: 100, conversations_started: 4 }),
	// Stored before conversations were collected.
	...adsWeek(4, 7, { spend: 60 }),
];

function lead(id: string, stage: string, dates: Record<string, string | null>) {
	return {
		id,
		customer_id: null,
		is_past_sale: false,
		stage,
		created_at: during(2),
		qualified_at: null,
		lost_at: null,
		lost_reason: null,
		...dates,
	};
}

const leads = () => [
	lead('funnel-lead-1', 'qualified', { qualified_at: during(0) }),
	lead('funnel-lead-2', 'lost', {
		qualified_at: during(1),
		lost_at: during(0),
		lost_reason: 'price',
	}),
	lead('funnel-lead-3', 'lost', { lost_at: during(1), lost_reason: 'no_reply' }),
	lead('funnel-lead-4', 'new', {}),
	lead('funnel-lead-qa', 'qualified', { qualified_at: during(0) }),
];

function order(
	id: string,
	weeksAgo: number,
	sale_source: string | null,
	total_amount: number,
	amount_paid: number,
	status = 'confirmed',
) {
	return {
		id,
		order_number: id,
		status,
		event_type: 'xv',
		package_id: null,
		package_name: null,
		total_amount,
		discount_amount: 0,
		amount_paid,
		refunded_amount: 0,
		sale_source,
		is_past_sale: false,
		is_courtesy: false,
		sold_at: during(weeksAgo),
		confirmed_at: null,
		created_at: during(0),
		cancelled_at: null,
		cancel_reason: null,
		invitation_id: null,
		customer_id: null,
		customers: null,
		invitations: null,
	};
}

const orders = () => [
	order('funnel-order-1', 0, 'meta_whatsapp', 1000, 400),
	order('funnel-order-2', 0, 'referral', 1500, 1500),
	order('funnel-order-3', 0, null, 900, 0),
	order('funnel-order-4', 1, 'meta_instagram', 1000, 1000),
	order('funnel-order-5', 4, 'meta_messenger', 1000, 1000),
	order('funnel-order-cancelled', 0, 'meta_whatsapp', 9999, 9999, 'cancelled'),
	order('funnel-order-qa', 0, 'meta_whatsapp', 9999, 9999),
];

const classifications = [
	{ id: 'funnel-qa-1', record_type: 'lead', record_id: 'funnel-lead-qa' },
	{ id: 'funnel-qa-2', record_type: 'sales_order', record_id: 'funnel-order-qa' },
];

/** Rows for a funnel read, or `undefined` when the request is not one. */
export function resolveFunnelRead(url: URL): unknown[] | undefined {
	const param = (name: string) => url.searchParams.get(name) ?? '';
	const rows = () => {
		switch (url.pathname) {
			case '/rest/v1/meta_ads_insights_daily':
				return param('level') === 'eq.campaign' &&
					param('attribution_window') === 'eq.unified'
					? ads()
					: undefined;
			case '/rest/v1/leads':
				return param('or').startsWith('(and(qualified_at.gte.') ? leads() : undefined;
			case '/rest/v1/sales_orders':
				if (param('status') === 'in.(confirmed,deposit_paid)')
					return orders().filter((row) => row.status === 'confirmed');
				return param('or').startsWith('(and(sold_at.gte.') ? orders() : undefined;
			case '/rest/v1/commercial_record_classifications':
				return param('classification') === 'eq.test_qa' ? classifications : undefined;
			case '/rest/v1/meta_conversion_events':
				return param('status') === 'in.(failed,ambiguous)'
					? [
							{
								id: 'funnel-delivery-1',
								customer_id: null,
								lead_id: null,
								order_id: null,
							},
						]
					: undefined;
			default:
				return undefined;
		}
	};
	// Every table fits in one page: a request for the next one gets nothing.
	return param('id').startsWith('gt.') ? undefined : rows();
}

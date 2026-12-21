import {
	buildCommercialDashboardViewModel,
	summarizeCommercialAnalytics,
} from '@/lib/tracking/commercial-dashboard';
import { excludeClassifiedTestRecords } from '@/lib/tracking/commercial-classification';
import { presentCommercialAttribution } from '@/lib/tracking/commercial-presentation';

describe('summarizeCommercialAnalytics', () => {
	it('separates technical attribution and translates raw commercial labels', () => {
		const presentation = presentCommercialAttribution([
			{ label: 'hero_secondary', count: 4 },
			{ label: 'event-types', count: 3 },
			{ label: 'instagram / paid_social / xv-primavera', count: 2 },
			{ label: 'qa_internal / debug / commercial_dashboard_health', count: 2 },
			{ label: 'QA test data', count: 899 },
		]);

		expect(presentation.commercial).toEqual([
			{ label: 'Portada · Acción secundaria', count: 4 },
			{ label: 'Tipos de evento', count: 3 },
			{
				label: 'Instagram · Publicidad pagada · Redes sociales · XV años · Primavera',
				count: 2,
			},
		]);
		expect(presentation.technical).toEqual([
			{ label: 'Datos internos / QA (no comerciales)', count: 901 },
		]);
		expect(presentation.commercial).not.toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: expect.stringContaining('QA') }),
			]),
		);
	});
	it('summarizes sessions, engagement, CTAs, demos, campaigns, and leads', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [
				{
					id: 's1',
					route_class: 'commercial',
					is_internal: false,
					source: 'instagram',
					medium: 'paid',
					campaign: 'summer',
				},
				{
					id: 's2',
					route_class: 'demo',
					is_internal: false,
					source: 'google',
					medium: 'organic',
					campaign: '',
				},
				{
					id: 's3',
					route_class: 'commercial',
					is_internal: true,
					source: '',
					medium: '',
					campaign: '',
				},
			],
			events: [
				{
					event_name: 'cta_clicked',
					event_properties: { cta_id: 'hero_whatsapp' },
					source: 'instagram',
					medium: 'paid',
					campaign: 'summer',
				},
				{
					event_name: 'whatsapp_contact_clicked',
					event_properties: { cta_id: 'hero_whatsapp' },
					source: 'instagram',
					medium: 'paid',
					campaign: 'summer',
				},
				{
					event_name: 'demo_viewed',
					event_properties: { demo_slug: 'demo-xv-editorial' },
					source: '',
					medium: '',
					campaign: '',
				},
				{
					event_name: 'scroll_depth_reached',
					event_properties: { depth_bucket: 75 },
					source: '',
					medium: '',
					campaign: '',
				},
				{
					event_name: 'section_seen',
					event_properties: { section_id: 'pricing' },
					source: '',
					medium: '',
					campaign: '',
				},
			],
			leads: [
				{
					status: 'new',
					stage: 'new',
					channel: 'contact_form',
					utm_source: 'instagram',
					utm_medium: 'paid',
					utm_campaign: 'summer',
				},
			],
			orders: [],
		});

		expect(summary.totals.sessions).toBe(2);
		expect(summary.totals.internalSessions).toBe(1);
		expect(summary.totals.ctaClicks).toBe(1);
		expect(summary.totals.whatsappClicks).toBe(1);
		expect(summary.totals.demoViews).toBe(1);
		expect(summary.totals.leads).toBe(1);
		expect(summary.topCtas[0]).toEqual({ label: 'hero_whatsapp', count: 2 });
		expect(summary.topDemos[0]).toEqual({ label: 'demo-xv-editorial', count: 1 });
		expect(summary.scrollDepth[0]).toEqual({ label: '75%', count: 1 });
		expect(summary.sections[0]).toEqual({ label: 'pricing', count: 1 });
		expect(summary.campaigns).toContainEqual({
			label: 'instagram / paid / summer',
			count: 1,
		});
		expect(summary.leadsByStage[0]).toEqual({ label: 'Nuevo', count: 1 });
		expect(summary.leadsByChannel[0]).toEqual({ label: 'Formulario', count: 1 });
	});

	it('returns zero-based sales summary when no orders exist', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [],
			events: [],
			leads: [],
			orders: [],
		});

		expect(summary.sales.orders).toBe(0);
		expect(summary.sales.paidOrders).toBe(0);
		expect(summary.sales.revenue).toBe(0);
		expect(summary.sales.collected).toBe(0);
		expect(summary.sales.averageTicket).toBeNull();
		expect(summary.ordersByStatus).toEqual([]);
		expect(summary.topRevenueByEventType).toEqual([]);
	});

	it('flags only Purchase outbox rows without an order, never browser Contact or Lead rows', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [],
			events: [],
			leads: [],
			orders: [],
			conversions: [
				{ id: 'contact', event_name: 'Contact', order_id: null, status: 'sent' },
				{ id: 'lead', event_name: 'Lead', order_id: null, status: 'pending' },
				{ id: 'purchase', event_name: 'Purchase', order_id: null, status: 'pending' },
				{ id: 'legacy', order_id: 'missing-order', status: 'sent' },
			],
		});

		expect(summary.outboxRowsMissingOrder).toBe(2);
	});

	it('names the sales metrics by what they count, without deposits', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [],
			events: [],
			leads: [{ status: 'new', stage: 'new', channel: 'whatsapp' }],
			orders: [
				{
					id: 'order-1',
					status: 'deposit_paid',
					total_amount: 1800,
					amount_paid: 899,
					event_type: 'xv',
					package_name: 'Premium',
					created_at: '2026-07-09T10:00:00.000Z',
				},
				{
					id: 'order-2',
					status: 'confirmed',
					total_amount: 2000,
					amount_paid: 0,
					created_at: '2026-07-10T10:00:00.000Z',
				},
			],
		});

		const { executiveMetrics } = buildCommercialDashboardViewModel(summary);
		const byId = Object.fromEntries(executiveMetrics.map((card) => [card.id, card]));

		expect(byId.orders).toMatchObject({ label: 'Pedidos confirmados', value: '2' });
		expect(byId.revenue).toMatchObject({ label: 'Ingresos', value: '$3,800.00' });
		expect(byId.paidOrders).toMatchObject({ label: 'Pedidos con pago', value: '1' });
		expect(byId.collected).toMatchObject({ label: 'Cobrado', value: '$899.00' });
		expect(byId.averageTicket).toMatchObject({ label: 'Ticket promedio', value: '$1,900.00' });
		expect(byId.leads.helper).toContain('toques al botón de WhatsApp');
		expect(JSON.stringify(executiveMetrics)).not.toMatch(/anticipo/i);
	});

	it('surfaces data scope, freshness, and query-limit transparency', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [
				{
					id: 'session-1',
					route_class: 'commercial',
					is_internal: false,
					source: 'qa',
					medium: 'manual',
					campaign: 'health',
					last_seen_at: '2026-07-09T12:00:00.000Z',
				},
			],
			events: [
				{
					event_name: 'page_viewed',
					event_properties: {},
					occurred_at: '2026-07-09T12:01:00.000Z',
				},
			],
			leads: [
				{
					status: 'new',
					channel: 'contact_form',
					created_at: '2026-07-09T12:02:00.000Z',
				},
			],
			orders: [
				{
					id: 'order-1',
					status: 'confirmed',
					total_amount: 1800,
					amount_paid: 0,
					created_at: '2026-07-09T12:03:00.000Z',
				},
			],
			conversions: [
				{
					id: 'conversion-1',
					order_id: 'order-1',
					status: 'pending',
					created_at: '2026-07-09T12:04:00.000Z',
					updated_at: '2026-07-09T12:05:00.000Z',
				},
			],
		});

		expect(summary.dataContext.periodLabel).toBe('Mostrando datos históricos disponibles');
		expect(summary.dataContext.scopeLabel).toBe('Sin filtro de fechas activo');
		expect(summary.dataContext.lastTrackingEventAt).toBe('2026-07-09T12:01:00.000Z');
		expect(summary.dataContext.lastCommercialUpdateAt).toBe('2026-07-09T12:05:00.000Z');
		expect(summary.dataContext.limitNotice).toContain('Consulta paginada');
	});

	it('summarizes tracking, disabled CAPI, and commercial data warnings', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [],
			events: [
				{
					event_name: 'page_viewed',
					event_properties: {},
					occurred_at: '2026-07-09T12:01:00.000Z',
				},
				{
					event_name: 'cta_clicked',
					event_properties: { cta_id: 'hero' },
					occurred_at: '2026-07-09T12:02:00.000Z',
				},
			],
			leads: [],
			orders: [
				{
					id: 'order-without-capi',
					status: 'deposit_paid',
					total_amount: 1800,
					amount_paid: 899,
					created_at: '2026-07-09T12:03:00.000Z',
					deposit_paid_at: '2026-07-09T12:04:00.000Z',
				},
				{
					id: 'order-overpaid',
					status: 'deposit_paid',
					total_amount: 500,
					amount_paid: 700,
					created_at: '2026-07-09T12:03:00.000Z',
				},
			],
			conversions: [
				{
					id: 'conversion-1',
					order_id: 'different-order',
					status: 'skipped',
					created_at: '2026-07-09T12:05:00.000Z',
					updated_at: '2026-07-09T12:06:00.000Z',
				},
			],
		});

		const viewModel = buildCommercialDashboardViewModel(summary, {
			capiDeliveryMode: 'disabled',
		});

		// Executive metrics for Resumen tab
		expect(viewModel.executiveMetrics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ id: 'sessions', label: 'Sesiones externas' }),
				expect.objectContaining({ id: 'commercialAlerts', label: 'Alertas comerciales' }),
			]),
		);
		expect(viewModel.activeAlerts).toBeGreaterThan(0);

		expect(viewModel.health.tracking.status).toBe('attention');
		expect(viewModel.health.tracking.checks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: 'WhatsApp', status: 'attention' }),
				expect.objectContaining({ label: 'Demos', status: 'attention' }),
			]),
		);
		expect(viewModel.health.capi.status).toBe('safe-disabled');
		expect(viewModel.health.capi.message).toBe(
			'CAPI desactivado de forma segura: no se envían eventos reales a Meta.',
		);
		expect(summary.lastConversionAttemptAt).toBe('2026-07-09T12:06:00.000Z');
		expect(viewModel.health.capi.checks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					label: 'Último intento',
					status: 'safe-disabled',
				}),
			]),
		);
		expect(viewModel.health.commercial.warnings).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					label: 'Órdenes con valores inconsistentes',
					count: 1,
				}),
			]),
		);
		expect(viewModel.health.commercial.warnings).not.toEqual(
			expect.arrayContaining([
				expect.objectContaining({ label: expect.stringContaining('CAPI') }),
			]),
		);
		expect(viewModel.health.capi.checks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					label: 'Órdenes sin fila de conversión',
					value: '2',
				}),
			]),
		);
	});

	it('uses key tracking events instead of session count for tracking health checks', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [
				{
					id: 'session-without-page-event',
					route_class: 'commercial',
					is_internal: false,
				},
			],
			events: [
				{
					event_name: 'cta_clicked',
					event_properties: { cta_id: 'hero' },
				},
			],
			leads: [],
		});

		const viewModel = buildCommercialDashboardViewModel(summary);

		expect(viewModel.health.tracking.checks).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					label: 'Páginas vistas',
					status: 'attention',
					value: '0',
				}),
				expect.objectContaining({
					label: 'CTAs',
					status: 'correct',
					value: '1',
				}),
			]),
		);
	});

	it('keeps tracking health helper text operator-friendly', () => {
		const summary = summarizeCommercialAnalytics({
			sessions: [],
			events: [
				{
					event_name: 'page_viewed',
					event_properties: {},
				},
			],
			leads: [],
		});

		const viewModel = buildCommercialDashboardViewModel(summary);
		const helperText = viewModel.health.tracking.checks
			.map((check) => check.helper ?? '')
			.join(' ');

		expect(helperText).not.toContain('page_viewed');
		expect(helperText).not.toContain('demo_viewed');
		expect(helperText).not.toContain('cta_clicked');
		expect(helperText).toContain('Se registraron vistas de página.');
	});
});

describe('commercial metrics tell the truth', () => {
	const NOW = new Date('2026-12-21T18:00:00.000Z');
	const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
	const order = (id: string, overrides: Record<string, unknown> = {}) => ({
		id,
		status: 'paid',
		total_amount: 1000,
		amount_paid: 1000,
		event_type: 'xv',
		package_name: 'Premium',
		created_at: '2026-12-01T18:00:00.000Z',
		...overrides,
	});
	const summarize = (rows: Partial<Parameters<typeof summarizeCommercialAnalytics>[0]>) =>
		summarizeCommercialAnalytics({ sessions: [], events: [], leads: [], ...rows }, NOW);

	it('leaves cancelled orders and past sales out of the headline money', () => {
		const summary = summarize({
			orders: [
				order('paid'),
				order('cancelled', { status: 'cancelled', amount_paid: 500 }),
				order('past', { total_amount: 900, amount_paid: 900, is_past_sale: true }),
			],
		});

		expect(summary.sales).toEqual({
			orders: 1,
			paidOrders: 1,
			revenue: 1000,
			collected: 1000,
			averageTicket: 1000,
		});
		expect(summary.topRevenueByEventType).toEqual([{ label: 'Premium', count: 1000 }]);
	});

	it('takes revenue from the agreed total and never from drafts, quotes or lost deals', () => {
		const summary = summarize({
			orders: [
				order('confirmed', { status: 'confirmed', total_amount: 1500, amount_paid: 0 }),
				order('draft', { status: 'draft', amount_paid: 300 }),
				order('quoted', { status: 'quoted', amount_paid: 0 }),
				order('lost', { status: 'lost', amount_paid: 0 }),
			],
		});

		expect(summary.sales).toMatchObject({
			orders: 1,
			paidOrders: 0,
			revenue: 1500,
			collected: 0,
		});
	});

	it('keeps courtesy orders out of the average ticket', () => {
		const summary = summarize({
			orders: [order('a'), order('gift', { is_courtesy: true, total_amount: 500 })],
		});
		expect(summary.sales.averageTicket).toBe(1000);
	});

	it('counts a pending balance only for confirmed, deposit-paid and paid orders', () => {
		const owed = { total_amount: 1000, amount_paid: 200 };
		const statuses = [
			'confirmed',
			'deposit_paid',
			'paid',
			'draft',
			'quoted',
			'cancelled',
			'lost',
		];
		const summary = summarize({
			orders: [
				...statuses.map((status) => order(status, { ...owed, status })),
				order('settled'),
			],
		});
		expect(summary.ordersWithPendingBalance).toBe(3);

		const onlyDraft = summarize({ orders: [order('draft', { ...owed, status: 'draft' })] });
		expect(buildCommercialDashboardViewModel(onlyDraft).activeAlerts).toBe(0);
	});

	it('does not count QA orders or leads', () => {
		const rows = excludeClassifiedTestRecords(
			{
				leads: [
					{ id: 'lead-qa', status: 'new', stage: 'new', channel: 'whatsapp' },
					{ id: 'lead-real', status: 'new', stage: 'new', channel: 'whatsapp' },
				],
				orders: [order('order-qa', { lead_id: 'lead-qa' }), order('order-real')],
				conversions: [],
			},
			[{ record_type: 'lead', record_id: 'lead-qa' }],
		);
		const summary = summarize(rows);
		expect(summary.sales).toMatchObject({ orders: 1, revenue: 1000, collected: 1000 });
		expect(summary.totals).toMatchObject({ leads: 1, newLeads: 1 });
	});

	it('counts every new lead, not only the ten listed', () => {
		const leads = Array.from({ length: 12 }, (_, index) => ({
			id: `lead-${index}`,
			status: 'new',
			stage: 'new',
			channel: 'whatsapp',
		}));
		const summary = summarize({
			leads: [
				...leads,
				{ id: 'lead-q', status: 'new', stage: 'qualified', channel: 'manual' },
			],
		});
		expect(summary.recentLeads).toHaveLength(10);
		expect(summary.totals.newLeads).toBe(12);
	});

	it('reads the lead stage, not the status that is always new', () => {
		const lead = (stage: string) => ({ status: 'new', stage, channel: 'whatsapp' });
		const summary = summarize({
			leads: [lead('qualified'), lead('qualified'), lead('lost'), lead('paid_delivered')],
		});
		expect(summary.leadsByStage).toEqual([
			{ label: 'Lead calificado', count: 2 },
			{ label: 'Pagado y entregado', count: 1 },
			{ label: 'Perdido', count: 1 },
		]);
		expect(summary.totals.newLeads).toBe(0);
	});

	it('leaves the leads of past sales out of every lead figure', () => {
		const lead = (id: string, is_past_sale: boolean) => ({
			id,
			status: 'new',
			stage: 'new',
			channel: 'manual',
			is_past_sale,
		});
		const summary = summarize({
			leads: [lead('past-1', true), lead('past-2', true), lead('real', false)],
		});
		expect(summary.totals).toMatchObject({ leads: 1, newLeads: 1 });
		expect(summary.leadsByStage).toEqual([{ label: 'Nuevo', count: 1 }]);
		expect(summary.leadsByChannel.reduce((sum, item) => sum + item.count, 0)).toBe(1);
		expect(summary.recentLeads.map((row) => row.id)).toEqual(['real']);
	});

	it('counts only external sessions as campaign traffic', () => {
		const campaign = { source: 'facebook', medium: 'paid', campaign: 'xv' };
		const summary = summarize({
			sessions: [
				{ id: 's1', route_class: 'commercial', is_internal: false, ...campaign },
				{ id: 's2', route_class: 'commercial', is_internal: true, ...campaign },
			],
			events: ['page_viewed', 'demo_viewed', 'cta_clicked'].map((event_name) => ({
				event_name,
				event_properties: {},
				...campaign,
			})),
			leads: [
				{
					status: 'new',
					stage: 'new',
					channel: 'whatsapp',
					utm_source: 'facebook',
					utm_medium: 'paid',
					utm_campaign: 'xv',
				},
			],
		});
		expect(summary.campaigns).toEqual([{ label: 'facebook / paid / xv', count: 1 }]);
	});

	it('leaves the server-written lead_created event out of the consent figures', () => {
		const summary = summarize({
			events: [
				{
					event_name: 'page_viewed',
					event_properties: {},
					consent_snapshot: { analytics: true, marketing: false },
				},
				{
					event_name: 'lead_created',
					event_properties: {},
					consent_snapshot: { analytics: false, marketing: false },
				},
			],
		});
		expect(summary.trackingQuality).toEqual({
			totalEvents: 1,
			analyticsConsented: 1,
			analyticsBlocked: 0,
			marketingConsented: 0,
			marketingBlocked: 1,
		});
	});

	describe('CAPI status', () => {
		const failure = (id: string, days: number) => ({
			id,
			order_id: 'paid',
			status: 'failed' as const,
			created_at: daysAgo(30),
			updated_at: daysAgo(days),
		});
		const capiOf = (conversions: ReturnType<typeof failure>[]) =>
			buildCommercialDashboardViewModel(summarize({ orders: [order('paid')], conversions }), {
				capiDeliveryMode: 'production',
			}).health.capi;

		it('shows a failure from 8 days ago as history, not as a current error', () => {
			const capi = capiOf([failure('old', 8)]);
			expect(capi.status).toBe('correct');
			expect(capi.label).toBe('CAPI operativo');
			expect(capi.checks).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						label: 'Fallidos (últimos 7 días)',
						status: 'correct',
						value: '0',
					}),
					expect.objectContaining({
						label: 'Fallidos o por confirmar anteriores (histórico)',
						status: 'safe-disabled',
						value: '1',
					}),
				]),
			);
		});

		it('still reports a failure from the last 7 days', () => {
			const capi = capiOf([failure('old', 8), failure('recent', 6)]);
			expect(capi.status).toBe('error');
			expect(capi.checks).toEqual(
				expect.arrayContaining([
					expect.objectContaining({
						label: 'Fallidos (últimos 7 días)',
						status: 'error',
						value: '1',
					}),
				]),
			);
		});

		it('counts a failure without a date as current', () => {
			const undated = { id: 'x', order_id: 'paid', status: 'failed' as const };
			expect(capiOf([undated as ReturnType<typeof failure>]).status).toBe('error');
		});
	});
});

describe('excludeClassifiedTestRecords', () => {
	const linkedRows = {
		leads: [
			{ id: 'lead-test', customer_id: 'customer-test', status: 'new', channel: 'manual' },
			{ id: 'lead-real', customer_id: 'customer-real', status: 'new', channel: 'manual' },
		],
		orders: [
			{
				id: 'order-test',
				customer_id: 'customer-test',
				lead_id: 'lead-test',
				status: 'deposit_paid',
				total_amount: 100,
				amount_paid: 100,
			},
			{
				id: 'order-real',
				customer_id: 'customer-real',
				lead_id: 'lead-real',
				status: 'deposit_paid',
				total_amount: 100,
				amount_paid: 100,
			},
		],
		conversions: [
			{
				id: 'conversion-test',
				order_id: 'order-test',
				lead_id: 'lead-test',
				customer_id: 'customer-test',
				status: 'sent' as const,
			},
			{
				id: 'conversion-real',
				order_id: 'order-real',
				lead_id: 'lead-real',
				customer_id: 'customer-real',
				status: 'sent' as const,
			},
		],
	};

	it.each([
		['lead', 'lead-test'],
		['customer', 'customer-test'],
		['sales_order', 'order-test'],
		['meta_conversion_event', 'conversion-test'],
	] as const)(
		'excludes the linked test conversion for %s classification',
		(record_type, record_id) => {
			const result = excludeClassifiedTestRecords(linkedRows, [{ record_type, record_id }]);
			expect(result.conversions.map((row) => row.id)).toEqual(['conversion-real']);
		},
	);

	it('includes real records again after classification reversal removes the active record', () => {
		const result = excludeClassifiedTestRecords(linkedRows, []);
		expect(result.conversions.map((row) => row.id)).toEqual([
			'conversion-test',
			'conversion-real',
		]);
	});

	it('removes classified commercial records while leaving unclassified records unchanged', () => {
		const result = excludeClassifiedTestRecords(
			{
				leads: [
					{
						id: 'lead-test',
						customer_id: 'customer-test',
						status: 'new',
						channel: 'manual',
					},
					{
						id: 'lead-real',
						customer_id: 'customer-real',
						status: 'new',
						channel: 'contact_form',
					},
				],
				orders: [
					{
						id: 'order-test',
						customer_id: 'customer-test',
						status: 'deposit_paid',
						total_amount: 899,
						amount_paid: 899,
					},
					{
						id: 'order-real',
						customer_id: 'customer-real',
						status: 'deposit_paid',
						total_amount: 1699,
						amount_paid: 899,
					},
				],
				conversions: [
					{
						id: 'conversion-test',
						order_id: 'order-test',
						customer_id: 'customer-test',
						status: 'sent',
					},
					{
						id: 'conversion-real',
						order_id: 'order-real',
						customer_id: 'customer-real',
						status: 'sent',
					},
				],
			},
			[{ record_type: 'customer', record_id: 'customer-test' }],
		);

		expect(result.leads.map((row) => row.id)).toEqual(['lead-real']);
		expect(result.orders.map((row) => row.id)).toEqual(['order-real']);
		expect(result.conversions.map((row) => row.id)).toEqual(['conversion-real']);
	});
});

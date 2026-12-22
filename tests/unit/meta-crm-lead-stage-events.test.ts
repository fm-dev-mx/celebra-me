jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	findUnreportableLeadOrders,
	hasLeadMarketingConsent,
} from '@/lib/commercial/meta-capi/delivery-guards';
import {
	correctPendingLeadPurchaseValue,
	createMetaCrmLeadStageEventId,
	enqueueMetaCrmLeadSalesStageEvents,
	enqueueMetaCrmLeadStageEvent,
	getMetaCrmLeadStageEvent,
	getMetaCrmLeadStageForFollowupAction,
	getMetaCrmLeadStageFromTriggerStatus,
	skipPendingLeadStageEvents,
} from '@/lib/commercial/meta-capi/lead-stage-events';

const rest = jest.mocked(supabaseRestRequest);

beforeEach(() => {
	rest.mockReset();
});

describe('Meta CRM lead-stage mapping', () => {
	it.each([
		['quoted', 'LeadQuoted', 'crm_lead_quoted', 'system_generated'],
		['paid', 'LeadPaid', 'crm_lead_paid', 'system_generated'],
		['lost', 'LeadLost', 'crm_lead_lost', 'system_generated'],
		['qualified', 'Lead', 'crm_lead_qualified', 'chat'],
		['order_confirmed', 'Purchase', 'crm_lead_order_confirmed', 'chat'],
	] as const)(
		'maps %s to a stable CRM event',
		(stage, eventName, triggerStatus, actionSource) => {
			expect(getMetaCrmLeadStageEvent(stage)).toEqual({
				eventName,
				triggerStatus,
				actionSource,
			});
			expect(getMetaCrmLeadStageFromTriggerStatus(triggerStatus)).toBe(stage);
			expect(createMetaCrmLeadStageEventId('lead-id', stage)).toBe(
				`crm-lead-stage:lead-id:${stage}`,
			);
		},
	);

	it('maps only persisted quote and loss follow-ups', () => {
		expect(getMetaCrmLeadStageForFollowupAction('quote_sent')).toBe('quoted');
		expect(getMetaCrmLeadStageForFollowupAction('lost')).toBe('lost');
		expect(getMetaCrmLeadStageForFollowupAction('contact_received')).toBeUndefined();
		expect(getMetaCrmLeadStageForFollowupAction('demo_shared')).toBeUndefined();
		expect(getMetaCrmLeadStageEvent('toString')).toBeUndefined();
	});
});

describe('unsent lead-stage events', () => {
	it('skips only the unsent events of the given stages', async () => {
		await skipPendingLeadStageEvents('lead-id', ['order_confirmed', 'paid'], {
			code: 'ORDER_CANCELLED',
			message: 'Cancelled',
		});
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				method: 'PATCH',
				pathWithQuery:
					'meta_conversion_events?lead_id=eq.lead-id&trigger_status=in.(crm_lead_order_confirmed,crm_lead_paid)&status=in.(pending,failed)',
				body: expect.objectContaining({
					status: 'skipped',
					last_error_code: 'ORDER_CANCELLED',
					next_attempt_at: null,
				}),
			}),
		);
	});

	it('corrects the value of an unsent Purchase, never to zero', async () => {
		await correctPendingLeadPurchaseValue('lead-id', 0);
		expect(rest).not.toHaveBeenCalled();
		await correctPendingLeadPurchaseValue('lead-id', 899);
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				pathWithQuery: expect.stringContaining(
					'trigger_status=in.(crm_lead_order_confirmed)&status=in.(pending,failed)',
				),
				body: expect.objectContaining({ value: 899 }),
			}),
		);
	});
});

describe('enqueueMetaCrmLeadStageEvent', () => {
	it('never queues a stage for a lead registered as a past sale', async () => {
		rest.mockResolvedValueOnce([
			{
				id: 'lead-id',
				session_id: 'session-id',
				consent_marketing: true,
				is_past_sale: true,
			},
		]);

		await enqueueMetaCrmLeadStageEvent({ leadId: 'lead-id', stage: 'paid' });

		expect(rest).toHaveBeenCalledTimes(1);
	});

	it('skips sales stages of a past-sale lead before reading it', async () => {
		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'order_confirmed',
			packageValue: 1800,
			isPastSale: true,
		});

		expect(rest).not.toHaveBeenCalled();
	});

	it('does not queue a stage without stored marketing consent', async () => {
		rest.mockResolvedValueOnce([
			{ id: 'lead-id', session_id: 'session-id', consent_marketing: false },
		]);

		await enqueueMetaCrmLeadStageEvent({ leadId: 'lead-id', stage: 'quoted' });

		expect(rest).toHaveBeenCalledTimes(1);
		expect(rest).toHaveBeenCalledWith(
			expect.objectContaining({
				method: 'GET',
				pathWithQuery: expect.stringContaining('leads?'),
			}),
		);
	});

	it('queues an idempotent lead row only after stored marketing consent', async () => {
		rest.mockResolvedValueOnce([
			{ id: 'lead-id', session_id: 'session-id', consent_marketing: true },
		])
			.mockResolvedValueOnce([{ consent_snapshot: { marketing: true } }])
			.mockResolvedValueOnce([]);

		await enqueueMetaCrmLeadStageEvent({ leadId: 'lead-id', stage: 'quoted' });

		expect(rest).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				method: 'GET',
				pathWithQuery: expect.stringContaining('visitor_sessions?id=eq.session-id&'),
			}),
		);

		expect(rest).toHaveBeenLastCalledWith({
			pathWithQuery: 'meta_conversion_events?on_conflict=event_id',
			method: 'POST',
			useServiceRole: true,
			prefer: 'resolution=ignore-duplicates,return=minimal',
			body: {
				event_name: 'LeadQuoted',
				event_id: 'crm-lead-stage:lead-id:quoted',
				trigger_status: 'crm_lead_quoted',
				lead_id: 'lead-id',
				session_id: 'session-id',
				value: null,
				status: 'pending',
			},
		});
	});
});

describe('withdrawn marketing consent', () => {
	const lead = { id: 'lead-id', session_id: 'session-id', consent_marketing: true };

	it.each([
		['withdrew after the lead was created', [{ consent_snapshot: { marketing: false } }]],
		['has no stored answer', [{ consent_snapshot: null }]],
		['has no stored session', []],
	])('queues nothing when the visitor %s', async (_case, sessions) => {
		rest.mockResolvedValueOnce([lead]).mockResolvedValueOnce(sessions);

		await enqueueMetaCrmLeadStageEvent({ leadId: 'lead-id', stage: 'order_confirmed' });

		expect(rest).toHaveBeenCalledTimes(2);
		expect(rest).not.toHaveBeenCalledWith(expect.objectContaining({ method: 'POST' }));
	});

	it('applies one rule to the lead and its session', async () => {
		const granted = { id: 'session-id', consent_snapshot: { marketing: true } };
		await expect(hasLeadMarketingConsent(lead, granted)).resolves.toBe(true);
		await expect(
			hasLeadMarketingConsent({ ...lead, consent_marketing: false }, granted),
		).resolves.toBe(false);
		await expect(hasLeadMarketingConsent({ ...lead, session_id: null })).resolves.toBe(true);
		await expect(hasLeadMarketingConsent(null, granted)).resolves.toBe(false);
		expect(rest).not.toHaveBeenCalled();
	});

	it('looks up the session of the lead instead of trusting another one', async () => {
		rest.mockResolvedValueOnce([{ id: 'session-id', consent_snapshot: { marketing: false } }]);
		await expect(
			hasLeadMarketingConsent(lead, {
				id: 'order-session-id',
				consent_snapshot: { marketing: true },
			}),
		).resolves.toBe(false);
	});
});

describe('courtesy and test orders of a lead', () => {
	const sale = { id: 'sale-id', is_courtesy: false };
	const courtesy = { id: 'courtesy-id', is_courtesy: true };

	it.each([
		['has no order yet', [], undefined, undefined],
		['has a real order', [sale], [], undefined],
		['has a real order besides a courtesy', [sale, courtesy], [], undefined],
		[
			'has a real order besides a test',
			[sale, { id: 'test-id', is_courtesy: false }],
			[{ record_id: 'test-id' }],
			undefined,
		],
		['only has a courtesy', [courtesy], undefined, 'ORDER_COURTESY'],
		['only has a test', [sale], [{ record_id: 'sale-id' }], 'TEST_QA'],
	])('decides for a lead that %s', async (_case, orders, marks, errorCode) => {
		rest.mockResolvedValueOnce(orders);
		if (marks) rest.mockResolvedValueOnce(marks);

		const result = await findUnreportableLeadOrders('lead-id');

		expect(result?.errorCode).toBe(errorCode);
		expect(rest).toHaveBeenCalledTimes(marks ? 2 : 1);
	});
});

describe('enqueueMetaCrmLeadSalesStageEvents', () => {
	const consentedLead = { id: 'lead-id', session_id: 'session-id', consent_marketing: true };
	const grantedSession = [{ consent_snapshot: { marketing: true } }];
	const postedBodies = () =>
		rest.mock.calls
			.map(([request]) => request as { method: string; body?: Record<string, unknown> })
			.filter((request) => request.method === 'POST')
			.map((request) => request.body);

	it('queues a Lead without value when a landing lead is qualified', async () => {
		rest.mockResolvedValueOnce([consentedLead])
			.mockResolvedValueOnce(grantedSession)
			.mockResolvedValueOnce([]);

		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'qualified',
			packageValue: 1490,
		});

		expect(postedBodies()).toEqual([
			expect.objectContaining({
				event_name: 'Lead',
				event_id: 'crm-lead-stage:lead-id:qualified',
				trigger_status: 'crm_lead_qualified',
				value: null,
			}),
		]);
	});

	it('queues the Lead and a Purchase valued at the package when the order is confirmed', async () => {
		rest.mockResolvedValueOnce([consentedLead])
			.mockResolvedValueOnce(grantedSession)
			.mockResolvedValueOnce([])
			.mockResolvedValueOnce([consentedLead])
			.mockResolvedValueOnce(grantedSession)
			.mockResolvedValueOnce([]);

		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'order_confirmed',
			packageValue: 2490,
		});

		expect(postedBodies()).toEqual([
			expect.objectContaining({ event_name: 'Lead', trigger_status: 'crm_lead_qualified' }),
			expect.objectContaining({
				event_name: 'Purchase',
				event_id: 'crm-lead-stage:lead-id:order_confirmed',
				trigger_status: 'crm_lead_order_confirmed',
				value: 2490,
			}),
		]);
	});

	it.each([null, 0])('queues no Purchase when the package value is %p', async (packageValue) => {
		rest.mockResolvedValueOnce([consentedLead])
			.mockResolvedValueOnce(grantedSession)
			.mockResolvedValueOnce([]);

		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'order_confirmed',
			packageValue,
		});

		expect(postedBodies()).toEqual([expect.objectContaining({ event_name: 'Lead' })]);
	});

	it.each([
		['a chat lead', 'chat', 'qualified'],
		['a lead without route', null, 'order_confirmed'],
		['another stage', 'landing', 'paid_delivered'],
	] as const)('queues nothing for %s', async (_case, route, stage) => {
		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route,
			stage,
			packageValue: 1490,
		});

		expect(rest).not.toHaveBeenCalled();
	});

	it('keeps one row per client and stage when the stage is marked again', async () => {
		rest.mockImplementation(async (request) =>
			(request as { pathWithQuery: string }).pathWithQuery.startsWith('visitor_sessions?')
				? grantedSession
				: [consentedLead],
		);

		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'order_confirmed',
			packageValue: 2490,
		});
		await enqueueMetaCrmLeadSalesStageEvents({
			id: 'lead-id',
			route: 'landing',
			stage: 'order_confirmed',
			packageValue: 2490,
		});

		const posts = rest.mock.calls
			.map(
				([request]) =>
					request as { method: string; prefer?: string; pathWithQuery: string },
			)
			.filter((request) => request.method === 'POST');
		expect(posts).toHaveLength(4);
		for (const post of posts) {
			expect(post.pathWithQuery).toBe('meta_conversion_events?on_conflict=event_id');
			expect(post.prefer).toBe('resolution=ignore-duplicates,return=minimal');
		}
		const eventIds = postedBodies().map((body) => body?.event_id);
		expect(new Set(eventIds)).toEqual(
			new Set(['crm-lead-stage:lead-id:qualified', 'crm-lead-stage:lead-id:order_confirmed']),
		);
	});
});

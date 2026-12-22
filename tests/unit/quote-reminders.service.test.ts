/** @jest-environment node */
jest.mock('@/lib/tracking/commercial-pagination.server', () => ({ loadCommercialRows: jest.fn() }));
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
import { loadCommercialRows } from '@/lib/tracking/commercial-pagination.server';
import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	buildQuoteReminderAuditId,
	buildQuoteReminderIdempotencyKey,
	loadQuoteReminders,
	prepareQuoteReminder,
	loadQuoteReminderTimeline,
} from '@/lib/commercial/quote-reminders.service';
import { loadCrmTimeline } from '@/lib/commercial/crm-timeline.service';

const now = Date.parse('2026-10-30T12:00:00Z');
const lead = {
	id: '11111111-1111-4111-8111-111111111111',
	lead_code: 'CM-ABC234',
	name: 'Cliente',
	stage: 'new',
	customer_id: 'customer',
	session_id: 'session',
	phone: null,
	phone_e164: '+526681234567',
	consent_contact: true,
	created_at: '2026-10-01T12:00:00Z',
	updated_at: '2026-10-27T12:00:00Z',
};
const quote = {
	id: 'quote',
	lead_id: lead.id as string | null,
	customer_id: 'customer',
	status: 'quoted',
	event_date: null as string | null,
	confirmed_at: null as string | null,
	created_at: '2026-10-02T12:00:00Z',
	updated_at: '2026-10-02T12:00:00Z',
};
let tables: Record<string, unknown[]>;
beforeEach(() => {
	jest.useFakeTimers().setSystemTime(now);
	jest.resetAllMocks();
	tables = { leads: [{ ...lead }], sales_orders: [{ ...quote }] };
	jest.mocked(loadCommercialRows).mockImplementation(
		async (query) => (tables[query.split('?')[0]] ?? []) as { id: string }[],
	);
	jest.mocked(supabaseRestRequest).mockImplementation(async (options) => {
		const audits = (tables.audit_logs ?? []) as Array<{
			id: string;
			target_id: string;
			created_at: string;
		}>;
		if (options.method === 'GET' && options.pathWithQuery.startsWith('audit_logs?')) {
			const idMatch = options.pathWithQuery.match(/id=eq\.([^&]+)/);
			const id = idMatch ? decodeURIComponent(idMatch[1]) : '';
			return audits.filter((row) => row.id === id) as never;
		}
		if (options.method === 'POST' && options.pathWithQuery.startsWith('audit_logs?')) {
			const body = options.body as { id: string; target_id: string };
			if (audits.some((row) => row.id === body.id)) return [] as never;
			const created = {
				id: body.id,
				target_id: body.target_id,
				created_at: new Date(now).toISOString(),
			};
			tables.audit_logs = [...audits, created];
			return [created] as never;
		}
		return [] as never;
	});
});
afterEach(() => jest.useRealTimers());

it('includes the exact three-day boundary and excludes recently updated or invalid dates', async () => {
	expect(await loadQuoteReminders(now)).toEqual([
		expect.objectContaining({
			id: lead.id,
			canRemind: true,
			lastActivityAt: '2026-10-27T12:00:00.000Z',
		}),
	]);
	tables.leads = [
		{ ...lead, updated_at: '2026-10-27T12:00:00.001Z' },
		{ ...lead, updated_at: 'invalid' },
	];
	expect(await loadQuoteReminders(now)).toEqual([]);
});

it.each([
	[
		'commercial_demo_followups',
		{ id: 'followup', lead_id: lead.id, occurred_at: '2026-10-29T00:00:00Z' },
	],
	['visitor_sessions', { id: 'session', last_seen_at: '2026-10-29T00:00:00Z' }],
	[
		'tracking_events',
		{
			id: 'return',
			event_properties: { lead_code: lead.lead_code },
			occurred_at: '2026-10-29T00:00:00Z',
		},
	],
	['sales_orders', { ...quote, customer_id: 'other', updated_at: '2026-10-29T00:00:00Z' }],
	['sales_orders', { ...quote, lead_id: null, updated_at: '2026-10-29T00:00:00Z' }],
	['audit_logs', { id: 'audit', target_id: lead.id, created_at: '2026-10-29T00:00:00Z' }],
])('suppresses a reminder after activity in %s', async (table, activity) => {
	tables[table] = [activity];
	expect(await loadQuoteReminders(now)).toEqual([]);
	await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toMatchObject({
		status: 409,
	});
	expect(supabaseRestRequest).not.toHaveBeenCalledWith(
		expect.objectContaining({ method: 'POST' }),
	);
});

it.each(['lead', 'customer'])('excludes classified QA %s records', async (recordType) => {
	tables.commercial_record_classifications = [
		{ record_type: recordType, record_id: recordType === 'lead' ? lead.id : 'customer' },
	];
	expect(await loadQuoteReminders(now)).toEqual([]);
});

it.each([
	['no order', []],
	['only a cancelled quote', [{ ...quote, status: 'cancelled' }]],
	['a quote for a day already past', [{ ...quote, event_date: '2026-10-29' }]],
	[
		'an earlier quote accepted after this one',
		[
			quote,
			{
				...quote,
				id: 'accepted',
				status: 'confirmed',
				created_at: '2026-10-01T12:00:00Z',
				confirmed_at: '2026-10-05T12:00:00Z',
			},
		],
	],
	...['confirmed', 'deposit_paid', 'paid'].flatMap((status): [string, object[]][] => [
		[`its quote now ${status}`, [{ ...quote, status }]],
		[
			`a ${status} order after the quote`,
			[quote, { ...quote, id: 'later', status, created_at: '2026-10-03T12:00:00Z' }],
		],
	]),
])('leaves out a lead with %s', async (_case, orders) => {
	tables.sales_orders = orders;
	expect(await loadQuoteReminders(now)).toEqual([]);
	await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toMatchObject({
		status: 409,
	});
});

it('reminds a returning client of a new quote, once however many folios', async () => {
	tables.sales_orders = [
		{ ...quote, id: 'earlier', status: 'paid', created_at: '2026-09-01T12:00:00Z' },
		quote,
	];
	tables.leads = [{ ...lead, id: 'older', created_at: '2026-09-01T12:00:00Z' }, { ...lead }];
	expect(await loadQuoteReminders(now)).toEqual([expect.objectContaining({ id: lead.id })]);
});

it('does not remind of the quote of a lost folio through another folio of the client', async () => {
	tables.leads = [
		{ ...lead, stage: 'lost' },
		{ ...lead, id: 'other-folio' },
	];
	expect(await loadQuoteReminders(now)).toEqual([]);
	tables.sales_orders = [quote, { ...quote, id: 'open', lead_id: 'other-folio' }];
	expect(await loadQuoteReminders(now)).toEqual([expect.objectContaining({ id: 'other-folio' })]);
});

it('still reminds of a quote for today', async () => {
	tables.sales_orders = [{ ...quote, event_date: '2026-10-30' }];
	expect(await loadQuoteReminders(now)).toHaveLength(1);
});

it.each([{ consent_contact: false }, { phone_e164: null, phone: '6681234567' }])(
	'disables and rejects unusable contact %j',
	async (patch) => {
		tables.leads = [{ ...lead, ...patch }];
		expect(await loadQuoteReminders(now)).toEqual([
			expect.objectContaining({ canRemind: false }),
		]);
		await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toMatchObject({
			status: 400,
		});
		expect(supabaseRestRequest).not.toHaveBeenCalledWith(
			expect.objectContaining({ method: 'POST' }),
		);
	},
);

it('persists a deterministic audit key before returning the manual draft and canonical tracked link', async () => {
	const expectedKey = `quote-reminder:${lead.id}:2026-10-30`;
	expect(buildQuoteReminderIdempotencyKey(lead.id, now)).toBe(expectedKey);
	const result = await prepareQuoteReminder({ leadId: lead.id }, 'admin');
	const url = new URL(result.whatsappUrl);
	expect(url.origin + url.pathname).toBe('https://wa.me/526681234567');
	const text = url.searchParams.get('text')!;
	expect(text).toContain(
		'https://www.celebra-me.com/?lead_code=CM-ABC234&utm_source=whatsapp&utm_medium=manual&utm_campaign=quote_reminder',
	);
	expect(result.entry).toMatchObject({
		eventType: 'quote_reminder_prepared',
		description: expect.stringContaining('no está confirmado'),
	});
	expect(supabaseRestRequest).toHaveBeenCalledWith(
		expect.objectContaining({
			method: 'POST',
			useServiceRole: true,
			body: expect.objectContaining({
				id: await buildQuoteReminderAuditId(expectedKey),
				actor_id: 'admin',
				target_id: lead.id,
				action: 'quote_reminder_prepared',
				new_data: {
					lead_code: lead.lead_code,
					idempotency_key: expectedKey,
				},
			}),
		}),
	);
});

it('leaves a single audit_logs record and reports already prepared on double submission the same day', async () => {
	await prepareQuoteReminder({ leadId: lead.id }, 'admin');
	expect(tables.audit_logs).toHaveLength(1);
	await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toMatchObject({
		status: 409,
		message: 'El recordatorio ya fue preparado. Actualice el historial.',
	});
	expect(tables.audit_logs).toHaveLength(1);
});

it('does not offer a draft when the audit fails or the operation ID already exists on insert', async () => {
	jest.mocked(supabaseRestRequest)
		.mockResolvedValueOnce([] as never)
		.mockRejectedValueOnce(new Error('unavailable'));
	await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toThrow('unavailable');
	jest.mocked(supabaseRestRequest)
		.mockResolvedValueOnce([] as never)
		.mockResolvedValueOnce([] as never);
	await expect(prepareQuoteReminder({ leadId: lead.id }, 'admin')).rejects.toMatchObject({
		status: 409,
		message: 'El recordatorio ya fue preparado. Actualice el historial.',
	});
});

it('shows only matching reminders for an unlinked lead or customer timeline', async () => {
	tables.audit_logs = [
		{ id: 'audit', target_id: lead.id, created_at: new Date(now).toISOString() },
		{ id: 'other', target_id: 'other', created_at: new Date(now).toISOString() },
	];
	expect(await loadQuoteReminderTimeline({ leadId: lead.id })).toHaveLength(1);
	jest.mocked(supabaseRestRequest).mockResolvedValue([]);
	expect(await loadCrmTimeline('customer')).toEqual([
		expect.objectContaining({ eventType: 'quote_reminder_prepared' }),
	]);
});

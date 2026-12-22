/** @jest-environment node */
import { runMetaInsightsCollector, normalizeAdAccountId } from '@/lib/meta/insights-collector';
import { SupabaseHttpError, supabaseRestRequest } from '@/lib/server/supabase';
import { getEnv } from '@/lib/server/env';

jest.mock('@/lib/server/env', () => ({ getEnv: jest.fn(() => '') }));
jest.mock('@/lib/server/supabase', () => ({
	...jest.requireActual('@/lib/server/supabase'),
	supabaseRestRequest: jest.fn(),
}));

const TOKEN = 'synthetic-secret-token';
const NOW = new Date('2026-10-25T10:43:00Z');
const DAY = '2026-10-24';
const ENV: Record<string, string> = {
	META_GRAPH_ACCESS_TOKEN: TOKEN,
	META_AD_ACCOUNT_ID: 'act_111',
};
const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
	new Response(JSON.stringify(body), { status, headers });

const upsertMock = jest.mocked(supabaseRestRequest);

function useEnv(values: Record<string, string>) {
	jest.mocked(getEnv).mockImplementation((key: string) => values[key] ?? '');
}

/** Answers the ad account with a fixed body; records the requested URLs and bearer tokens. */
function graph(body: () => Response) {
	const urls: URL[] = [];
	const tokens: string[] = [];
	const fetchImpl = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(String(input));
		urls.push(url);
		tokens.push(new Headers(init?.headers).get('authorization') ?? '');
		if (!url.pathname.endsWith('act_111/insights'))
			throw new Error(`unexpected ${url.pathname}`);
		return body();
	}) as unknown as typeof fetch;
	return { fetchImpl, urls, tokens };
}

const healthy = () =>
	graph(() =>
		json({
			data: [
				{
					campaign_id: 'c1',
					campaign_name: 'XV primavera',
					spend: '120.50',
					impressions: '3000',
					clicks: '42',
					account_currency: 'MXN',
					date_start: DAY,
					actions: [
						{ action_type: 'link_click', value: '40' },
						{
							action_type: 'onsite_conversion.messaging_conversation_started_7d',
							value: '6',
						},
					],
				},
				{
					campaign_id: 'c2',
					spend: '9.5',
					impressions: '100',
					clicks: '1',
					date_start: DAY,
				},
			],
		}),
	);

describe('runMetaInsightsCollector', () => {
	beforeEach(() => {
		upsertMock.mockReset();
		upsertMock.mockResolvedValue([]);
		useEnv(ENV);
	});

	it('collects the last completed day and upserts it by the table keys', async () => {
		const { fetchImpl, urls, tokens } = healthy();
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });

		expect(result).toEqual({
			status: 'completed',
			date: DAY,
			rows: 2,
			missingConfig: [],
		});
		// The account id already carries `act_`; it is never doubled.
		expect(urls[0].pathname).toBe('/v26.0/act_111/insights');
		expect(urls[0].searchParams.get('time_range')).toBe(
			JSON.stringify({ since: DAY, until: DAY }),
		);
		expect(tokens).toEqual([`Bearer ${TOKEN}`]);
		expect(urls.every((url) => !url.href.includes(TOKEN))).toBe(true);

		expect(upsertMock).toHaveBeenCalledTimes(1);
		const [ads] = upsertMock.mock.calls[0];
		expect(ads.pathWithQuery).toBe(
			'meta_ads_insights_daily?on_conflict=account_id,level,object_id,insight_date,attribution_window',
		);
		expect(ads.prefer).toBe('resolution=merge-duplicates,return=minimal');
		expect(ads.useServiceRole).toBe(true);
		expect(ads.body).toEqual([
			expect.objectContaining({
				account_id: 'act_111',
				level: 'campaign',
				object_id: 'c1',
				insight_date: DAY,
				attribution_window: 'unified',
				raw: {
					campaign_name: 'XV primavera',
					currency: 'MXN',
					spend: 120.5,
					impressions: 3000,
					clicks: 42,
					conversations_started: 6,
				},
				collected_at: NOW.toISOString(),
			}),
			expect.objectContaining({
				object_id: 'c2',
				// Meta sent no actions: unknown, never zero.
				raw: expect.objectContaining({ spend: 9.5, conversations_started: null }),
			}),
		]);
	});

	it.each([
		['other actions only', [{ action_type: 'link_click', value: '3' }]],
		[
			'a malformed count',
			[{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: 'x' }],
		],
		['a malformed list', 'none'],
	])('keeps conversations unknown and the spend stored with %s', async (_case, actions) => {
		const { fetchImpl, urls } = graph(() =>
			json({ data: [{ campaign_id: 'c1', spend: '5', date_start: DAY, actions }] }),
		);
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });
		expect(result).toMatchObject({ status: 'completed', rows: 1 });
		expect(urls[0].searchParams.get('fields')?.split(',')).toContain('actions');
		expect(upsertMock.mock.calls[0][0].body).toEqual([
			expect.objectContaining({
				raw: expect.objectContaining({ spend: 5, conversations_started: null }),
			}),
		]);
	});

	it('re-running the same day writes the same keys again instead of new rows', async () => {
		const first = healthy();
		await runMetaInsightsCollector({ now: NOW, fetchImpl: first.fetchImpl });
		const firstBodies = upsertMock.mock.calls.map(([options]) => options.body);
		upsertMock.mockClear();

		const later = new Date('2026-10-25T18:00:00Z');
		const second = healthy();
		const result = await runMetaInsightsCollector({
			now: later,
			date: DAY,
			fetchImpl: second.fetchImpl,
		});

		expect(result.status).toBe('completed');
		const keys = (bodies: unknown[]) =>
			bodies.flatMap((body) =>
				(body as Record<string, unknown>[]).map(
					({ raw: _raw, collected_at: _at, ...key }) => key,
				),
			);
		expect(keys(upsertMock.mock.calls.map(([options]) => options.body))).toEqual(
			keys(firstBodies),
		);
		expect(
			upsertMock.mock.calls.every(([options]) =>
				(options.pathWithQuery ?? '').includes('on_conflict='),
			),
		).toBe(true);
		// The refreshed rows carry the new collection time.
		expect(
			(upsertMock.mock.calls[0][0].body as { collected_at: string }[])[0].collected_at,
		).toBe(later.toISOString());
	});

	it.each([
		['the token is missing', { META_GRAPH_ACCESS_TOKEN: '' }, 'missing_config'],
		['the account is missing', { META_AD_ACCOUNT_ID: '' }, 'missing_config'],
		['the account is malformed', { META_AD_ACCOUNT_ID: 'act_act_111' }, 'invalid_config'],
	])('skips without calling Meta or storage when %s', async (_case, env, reason) => {
		useEnv({ ...ENV, ...env });
		const { fetchImpl } = healthy();
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });

		expect(result).toEqual({
			status: 'skipped',
			reason,
			date: DAY,
			missingConfig: reason === 'missing_config' ? Object.keys(env) : [],
		});
		expect(fetchImpl).not.toHaveBeenCalled();
		expect(upsertMock).not.toHaveBeenCalled();
	});

	it('reports a usage limit without sleeping, leaking the token or writing anything', async () => {
		const { fetchImpl } = graph(() =>
			json({ error: { code: 17, message: `limit for ${TOKEN}` } }, 400, {
				'retry-after': '120',
			}),
		);
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });

		expect(result).toEqual({
			status: 'failed',
			kind: 'rate_limit',
			// The client defers long waits with a fresh error that carries only the delay.
			httpStatus: null,
			code: null,
			retryAfterMs: 120_000,
			date: DAY,
			missingConfig: [],
		});
		expect(upsertMock).not.toHaveBeenCalled();
	});

	it('keeps the status and code of a refused token without leaking it', async () => {
		const { fetchImpl } = graph(() =>
			json({ error: { code: 190, message: `refused ${TOKEN}` } }, 400),
		);
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });

		expect(result).toMatchObject({
			status: 'failed',
			kind: 'response',
			httpStatus: 400,
			code: 190,
			retryAfterMs: null,
		});
		expect(JSON.stringify(result)).not.toContain(TOKEN);
		expect(upsertMock).not.toHaveBeenCalled();
	});

	it('rejects rows for another day', async () => {
		const { fetchImpl } = graph(() =>
			json({ data: [{ campaign_id: 'c1', spend: '1', date_start: '2026-10-23' }] }),
		);
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl });

		expect(result).toMatchObject({ status: 'failed', kind: 'response' });
		expect(upsertMock).not.toHaveBeenCalled();
	});

	it('reports storage failures by status only', async () => {
		upsertMock.mockRejectedValueOnce(new SupabaseHttpError(503, 'down', 'PGRST000'));
		const result = await runMetaInsightsCollector({ now: NOW, fetchImpl: healthy().fetchImpl });

		expect(result).toMatchObject({
			status: 'failed',
			kind: 'storage',
			httpStatus: 503,
			code: null,
			retryAfterMs: null,
		});
	});
});

describe('normalizeAdAccountId', () => {
	it('keeps the act_ prefix once and rejects anything else', () => {
		expect(normalizeAdAccountId(' act_123 ')).toBe('act_123');
		expect(normalizeAdAccountId('123')).toBe('act_123');
		expect(normalizeAdAccountId('act_act_123')).toBeNull();
		expect(normalizeAdAccountId('act_12/../x')).toBeNull();
	});
});

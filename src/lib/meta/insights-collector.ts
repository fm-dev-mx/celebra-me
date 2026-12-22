/**
 * Server-only daily Meta Ads collector. One run collects one completed day and upserts it by the
 * table keys, so a second run for the same day refreshes the same rows instead of adding more.
 * Results carry failure kinds only, never tokens, URLs or bodies.
 */
import { MetaGraphClient, MetaGraphError, readMetaInsightsConfig } from '@/lib/meta/graph-client';
import { META_ADS_ATTRIBUTION_WINDOW } from '@/lib/meta/insights-keys';
import { SupabaseHttpError, supabaseRestRequest } from '@/lib/server/supabase';
import { commercialPeriod } from '@/lib/tracking/commercial-period';

type MetaAdsOutcome =
	| { status: 'completed'; rows: number }
	| { status: 'skipped'; reason: 'missing_config' | 'invalid_config' }
	| {
			status: 'failed';
			kind: MetaGraphError['kind'] | 'storage' | 'unknown';
			httpStatus: number | null;
			code: number | null;
			retryAfterMs: number | null;
	  };

export type MetaInsightsCollectorResult = MetaAdsOutcome & {
	date: string;
	/** Names (never values) of the Meta runtime variables that are unset or blank. */
	missingConfig: string[];
};

const CONFIG_NAMES = {
	accessToken: 'META_GRAPH_ACCESS_TOKEN',
	adAccountId: 'META_AD_ACCOUNT_ID',
} as const;

interface CollectorOptions {
	now?: Date;
	/** Explicit day (YYYY-MM-DD) to collect or re-collect; defaults to the last completed day. */
	date?: string;
	fetchImpl?: typeof fetch;
}

interface AdsRow {
	account_id: string;
	level: 'campaign';
	object_id: string;
	insight_date: string;
	attribution_window: string;
	raw: Record<string, unknown>;
	collected_at: string;
}

const ADS_CONFLICT = 'account_id,level,object_id,insight_date,attribution_window';

/** Meta returns counters as decimal strings; anything else is a malformed response. */
function metric(value: unknown): number {
	const parsed =
		typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
	if (!Number.isFinite(parsed) || parsed < 0) throw new MetaGraphError('response');
	return parsed;
}

const CONVERSATION_ACTION = 'onsite_conversion.messaging_conversation_started_7d';

/** Meta leaves out an action it has nothing to report for; that is unknown, not zero. */
function conversationsStarted(actions: unknown): number | null {
	if (!Array.isArray(actions)) return null;
	const action = actions.find((item) => item?.action_type === CONVERSATION_ACTION);
	try {
		return action ? metric(action.value) : null;
	} catch {
		return null; // The day's spend is still worth storing.
	}
}

/** Accepts `act_123` or a bare `123`, never producing `act_act_123`. */
export function normalizeAdAccountId(value: string): string | null {
	const trimmed = value.trim();
	if (/^act_\d+$/.test(trimmed)) return trimmed;
	if (/^\d+$/.test(trimmed)) return `act_${trimmed}`;
	return null;
}

async function collectAds(
	client: MetaGraphClient,
	accountId: string,
	date: string,
	collectedAt: string,
): Promise<AdsRow[]> {
	const rows: AdsRow[] = [];
	for await (const page of client.pages(`${accountId}/insights`, {
		level: 'campaign',
		fields: 'campaign_id,campaign_name,spend,impressions,clicks,actions,account_currency,date_start',
		time_range: JSON.stringify({ since: date, until: date }),
		time_increment: '1',
		use_unified_attribution_setting: 'true',
		limit: '100',
	})) {
		for (const item of page) {
			if (
				typeof item.campaign_id !== 'string' ||
				!item.campaign_id ||
				item.date_start !== date
			)
				throw new MetaGraphError('response');
			rows.push({
				account_id: accountId,
				level: 'campaign',
				object_id: item.campaign_id,
				insight_date: date,
				attribution_window: META_ADS_ATTRIBUTION_WINDOW,
				raw: {
					campaign_name:
						typeof item.campaign_name === 'string' ? item.campaign_name : null,
					currency:
						typeof item.account_currency === 'string' ? item.account_currency : null,
					spend: metric(item.spend ?? '0'),
					impressions: metric(item.impressions ?? '0'),
					clicks: metric(item.clicks ?? '0'),
					conversations_started: conversationsStarted(item.actions),
				},
				collected_at: collectedAt,
			});
		}
	}
	return rows;
}

async function upsert(rows: AdsRow[]): Promise<void> {
	if (rows.length === 0) return;
	await supabaseRestRequest<unknown>({
		pathWithQuery: `meta_ads_insights_daily?on_conflict=${ADS_CONFLICT}`,
		method: 'POST',
		useServiceRole: true,
		prefer: 'resolution=merge-duplicates,return=minimal',
		body: rows,
	});
}

function failure(error: unknown): MetaAdsOutcome {
	if (error instanceof MetaGraphError) {
		return {
			status: 'failed',
			kind: error.kind,
			httpStatus: error.status ?? null,
			code: error.code ?? null,
			retryAfterMs: error.retryAfterMs ?? null,
		};
	}
	return {
		status: 'failed',
		kind: error instanceof SupabaseHttpError ? 'storage' : 'unknown',
		httpStatus: error instanceof SupabaseHttpError ? error.status : null,
		code: null,
		retryAfterMs: null,
	};
}

export async function runMetaInsightsCollector(
	options: CollectorOptions = {},
): Promise<MetaInsightsCollectorResult> {
	const date = options.date ?? commercialPeriod(30, options.now).endDate;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError('date must be YYYY-MM-DD');
	const config = readMetaInsightsConfig();
	const missingConfig = (Object.keys(CONFIG_NAMES) as (keyof typeof CONFIG_NAMES)[])
		.filter((key) => !config[key].trim())
		.map((key) => CONFIG_NAMES[key]);
	const outcome = (result: MetaAdsOutcome) => ({ ...result, date, missingConfig });
	const token = config.accessToken.trim();
	if (!token || !config.adAccountId.trim())
		return outcome({ status: 'skipped', reason: 'missing_config' });
	const accountId = normalizeAdAccountId(config.adAccountId);
	if (!accountId) return outcome({ status: 'skipped', reason: 'invalid_config' });
	let client: MetaGraphClient;
	try {
		client = new MetaGraphClient({ accessToken: token, fetchImpl: options.fetchImpl });
	} catch {
		return outcome({ status: 'skipped', reason: 'invalid_config' });
	}
	const collectedAt = (options.now ?? new Date()).toISOString();
	try {
		const rows = await collectAds(client, accountId, date, collectedAt);
		await upsert(rows);
		return outcome({ status: 'completed', rows: rows.length });
	} catch (error) {
		return outcome(failure(error));
	}
}

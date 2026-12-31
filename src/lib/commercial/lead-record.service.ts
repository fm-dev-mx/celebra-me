import {
	buildLeadStageUpdate,
	type LeadLostReason,
	type LeadRoute,
	type LeadStage,
	type LeadStageUpdateInput,
} from '@/lib/commercial/lead-record';
import { enqueueMetaCrmLeadSalesStageEvents } from '@/lib/commercial/meta-capi/lead-stage-events';
import { ApiError } from '@/lib/rsvp/core/errors';
import { safeErr } from '@/lib/server/safe-error';
import { supabaseRestRequest } from '@/lib/server/supabase';

const LEAD_RECORD_COLUMNS = [
	'id',
	'lead_code',
	'created_at',
	'channel',
	'route',
	'name',
	'phone',
	'phone_e164',
	'event_type',
	'event_date',
	'utm_source',
	'utm_medium',
	'utm_campaign',
	'utm_content',
	'ad_code',
	'fbc',
	'fbp',
	'fbclid',
	'ttclid',
	'ctwa_clid',
	'stage',
	'lost_reason',
	'package_value',
	'stage_changed_at',
	'qualified_at',
	'order_confirmed_at',
	'order_cancelled_at',
	'paid_delivered_at',
	'lost_at',
].join(',');

interface LeadRecordRow {
	id: string;
	lead_code: string;
	created_at: string;
	channel: string;
	route: LeadRoute | null;
	name: string | null;
	phone: string | null;
	phone_e164: string | null;
	event_type: string | null;
	event_date: string | null;
	utm_source: string | null;
	utm_medium: string | null;
	utm_campaign: string | null;
	utm_content: string | null;
	ad_code: string | null;
	fbc: string | null;
	fbp: string | null;
	fbclid: string | null;
	ttclid: string | null;
	ctwa_clid: string | null;
	stage: LeadStage;
	lost_reason: LeadLostReason | null;
	package_value: number | string | null;
	stage_changed_at: string | null;
	qualified_at: string | null;
	order_confirmed_at: string | null;
	order_cancelled_at: string | null;
	paid_delivered_at: string | null;
	lost_at: string | null;
}

export interface LeadRecord {
	id: string;
	leadCode: string;
	createdAt: string;
	channel: string;
	route: LeadRoute | null;
	name: string | null;
	phone: string | null;
	eventType: string | null;
	eventDate: string | null;
	campaign: string | null;
	ad: string | null;
	adCode: string | null;
	source: string | null;
	medium: string | null;
	fbc: string | null;
	fbp: string | null;
	fbclid: string | null;
	ttclid: string | null;
	ctwaClid: string | null;
	stage: LeadStage;
	lostReason: LeadLostReason | null;
	packageValue: number | null;
	stageChangedAt: string | null;
	stageDates: Partial<Record<Exclude<LeadStage, 'new'>, string>>;
}

function toLeadRecord(row: LeadRecordRow): LeadRecord {
	const stageDates: LeadRecord['stageDates'] = {};
	if (row.qualified_at) stageDates.qualified = row.qualified_at;
	if (row.order_confirmed_at) stageDates.order_confirmed = row.order_confirmed_at;
	if (row.order_cancelled_at) stageDates.order_cancelled = row.order_cancelled_at;
	if (row.paid_delivered_at) stageDates.paid_delivered = row.paid_delivered_at;
	if (row.lost_at) stageDates.lost = row.lost_at;
	return {
		id: row.id,
		leadCode: row.lead_code,
		createdAt: row.created_at,
		channel: row.channel,
		route: row.route,
		name: row.name,
		phone: row.phone_e164 ?? row.phone,
		eventType: row.event_type,
		eventDate: row.event_date,
		campaign: row.utm_campaign,
		ad: row.utm_content,
		adCode: row.ad_code,
		source: row.utm_source,
		medium: row.utm_medium,
		fbc: row.fbc,
		fbp: row.fbp,
		fbclid: row.fbclid,
		ttclid: row.ttclid,
		ctwaClid: row.ctwa_clid,
		stage: row.stage,
		lostReason: row.lost_reason,
		packageValue: row.package_value === null ? null : Number(row.package_value),
		stageChangedAt: row.stage_changed_at,
		stageDates,
	};
}

export interface LeadStageUpdateOptions {
	/** Refuses the change with a 409 when the card is no longer in this stage. */
	expectedStage?: LeadStage;
	/** Moves the card without telling Meta: past sales and courtesies are not conversions. */
	suppressEvents?: boolean;
}

function leadChangedError(): ApiError {
	return new ApiError(409, 'conflict', 'La ficha cambió de etapa mientras se actualizaba.');
}

/** Moves a lead to a stage, stamping the time it entered it; also keeps the package value. */
export async function updateLeadStage(
	input: LeadStageUpdateInput,
	options: LeadStageUpdateOptions = {},
): Promise<LeadRecord> {
	const { expectedStage } = options;
	const id = encodeURIComponent(input.leadId);
	const current = await supabaseRestRequest<Array<{ stage: LeadStage }>>({
		pathWithQuery: `leads?id=eq.${id}&select=stage&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (current.length === 0) {
		throw new ApiError(404, 'not_found', 'No se encontró la ficha.');
	}
	if (expectedStage && current[0].stage !== expectedStage) throw leadChangedError();
	const unchanged = expectedStage ? `&stage=eq.${expectedStage}` : '';
	const rows = await supabaseRestRequest<LeadRecordRow[]>({
		pathWithQuery: `leads?id=eq.${id}${unchanged}&select=${LEAD_RECORD_COLUMNS}`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=representation',
		body: buildLeadStageUpdate(current[0].stage, input),
	});
	if (rows.length === 0) {
		if (expectedStage) throw leadChangedError();
		throw new ApiError(404, 'not_found', 'No se encontró la ficha.');
	}
	const record = toLeadRecord(rows[0]);
	if (options.suppressEvents) return record;
	// The stage change already landed; a Meta outbox failure must not undo it for the owner.
	try {
		await enqueueMetaCrmLeadSalesStageEvents(record);
	} catch (error) {
		console.error('[lead-record] Could not queue the Meta stage event:', safeErr(error));
	}
	return record;
}

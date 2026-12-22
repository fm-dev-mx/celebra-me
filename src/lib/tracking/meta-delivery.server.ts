/** Server-only: reads service-role tables. Never import from a client island. */
import { getEnv } from '@/lib/server/env';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { excludeClassifiedTestRecords } from '@/lib/tracking/commercial-classification';
import { readAllPages } from '@/lib/tracking/commercial-pagination.server';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';
import {
	deliveryMode,
	summarizeMetaDelivery,
	type DeliveryAttemptRow,
	type DeliveryEventRow,
	type DeliveryRecoveryRow,
	type MetaDelivery,
	type MetaDeliveryQueueRow,
	type PaidOrderRow,
} from '@/lib/tracking/meta-delivery';

/** Delivered page views are most of the table and say nothing here, so they are never read. */
export async function loadMetaDelivery(now = new Date()): Promise<MetaDelivery> {
	const [conversions, orders, testRecords] = await Promise.all([
		readAllPages<DeliveryEventRow>(
			'meta_conversion_events?select=id,order_id,lead_id,customer_id,event_id,status,created_at,updated_at,next_attempt_at,claim_expires_at&or=(status.in.(pending,sending,failed,ambiguous),event_name.in.(Purchase,OrderSettled))&order=id.asc',
		),
		readAllPages<PaidOrderRow>(
			'sales_orders?select=id,order_number,customer_id,lead_id,status,is_past_sale,total_amount,amount_paid&amount_paid=gt.0&order=id.asc',
		),
		loadTestRecords(),
	]);
	const real = excludeClassifiedTestRecords({ leads: [], orders, conversions }, testRecords);
	return summarizeMetaDelivery(
		real.conversions,
		real.orders,
		deliveryMode(getEnv('META_CAPI_DELIVERY_MODE')),
		now,
	);
}

/** The newest 50 events Meta has not received, with what was tried on each one. */
export async function loadMetaDeliveryQueue(): Promise<MetaDeliveryQueueRow[]> {
	const events = await supabaseRestRequest<
		Omit<MetaDeliveryQueueRow, 'attempt_history' | 'recovery_history'>[]
	>({
		pathWithQuery:
			'meta_conversion_events?select=id,event_name,event_id,value,currency,status,attempt_count,last_error_code,last_error_message,next_attempt_at,claimed_at,claim_expires_at,provider_events_received,provider_trace_id,created_at&status=neq.sent&order=created_at.desc&limit=50',
		useServiceRole: true,
	});
	if (events.length === 0) return [];
	const ids = events.map((event) => encodeURIComponent(event.id)).join(',');
	const [attempts, recoveries] = await Promise.all([
		supabaseRestRequest<DeliveryAttemptRow[]>({
			pathWithQuery: `meta_conversion_delivery_attempts?conversion_event_id=in.(${ids})&select=conversion_event_id,attempt_number,started_at,completed_at,outcome,error_code,error_message&order=started_at.desc&limit=500`,
			useServiceRole: true,
		}).catch(() => []),
		supabaseRestRequest<DeliveryRecoveryRow[]>({
			pathWithQuery: `meta_conversion_recoveries?conversion_event_id=in.(${ids})&select=conversion_event_id,reason,source_status,destination_status,created_at&order=created_at.desc&limit=500`,
			useServiceRole: true,
		}).catch(() => []),
	]);
	return events.map((event) => ({
		...event,
		attempt_history: attempts.filter((row) => row.conversion_event_id === event.id),
		recovery_history: recoveries.filter((row) => row.conversion_event_id === event.id),
	}));
}

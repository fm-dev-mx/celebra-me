import { supabaseRestRequest } from '@/lib/server/supabase';

export interface TestQaGuardRecord {
	/** The Meta event; absent when only its order, lead or customer is checked. */
	id?: string;
	order_id?: string | null;
	lead_id?: string | null;
	customer_id?: string | null;
}

/**
 * A record marked «test_qa» (the event itself, its order, lead or customer) never reaches Meta,
 * whatever path queued or retried the event. Events Meta already received cannot be withdrawn.
 */
export async function findTestQaClassification(
	detail: TestQaGuardRecord,
): Promise<{ errorCode: string; errorMessage: string } | undefined> {
	const records: Array<[string, string | null | undefined]> = [
		['meta_conversion_event', detail.id],
		['sales_order', detail.order_id],
		['lead', detail.lead_id],
		['customer', detail.customer_id],
	];
	const filters = records
		.filter((record): record is [string, string] => Boolean(record[1]))
		.map(([type, id]) => `and(record_type.eq.${type},record_id.eq.${encodeURIComponent(id)})`);
	const rows = await supabaseRestRequest<Array<{ id: string }>>({
		pathWithQuery: `commercial_record_classifications?classification=eq.test_qa&revoked_at=is.null&or=(${filters.join(',')})&select=id&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	if (rows.length === 0) return undefined;
	return {
		errorCode: 'TEST_QA',
		errorMessage: 'The event, its order, lead or customer is marked as a QA test.',
	};
}

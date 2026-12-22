/** Server-only: reads service-role tables. Never import from a client island. */
import { findRecentCommercialLeads } from '@/lib/commercial/customer.repository';
import type { LeadCandidate } from '@/lib/commercial/customer.types';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { excludeClassifiedTestRecords } from '@/lib/tracking/commercial-classification';
import { loadTestRecords } from '@/lib/tracking/commercial-test-records.server';

const QUEUE_SIZE = 10;
/** Read a few more than shown, so QA leads among the latest do not leave gaps in the queue. */
const READ_SIZE = 50;

/** The latest real leads: past sales and QA records are not people to follow up. */
export async function loadSalesQueue(): Promise<LeadCandidate[]> {
	const [recent, testRecords] = await Promise.all([
		findRecentCommercialLeads({ withoutPastSales: true, limit: READ_SIZE }),
		loadTestRecords(),
	]);
	const { leads } = excludeClassifiedTestRecords(
		{
			leads: recent.map((lead) => ({ id: lead.id, customer_id: lead.customerId, lead })),
			orders: [],
			conversions: [],
		},
		testRecords,
	);
	return leads.slice(0, QUEUE_SIZE).map(({ lead }) => lead);
}

/** Fails when the follow-ups cannot be read, so the form is not offered over a broken table. */
export async function assertDemoFollowupsReadable(): Promise<void> {
	await supabaseRestRequest<unknown[]>({
		pathWithQuery: 'commercial_demo_followups?select=id&limit=1',
		useServiceRole: true,
	});
}

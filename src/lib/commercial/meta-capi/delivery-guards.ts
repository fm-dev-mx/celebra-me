import { supabaseRestRequest } from '@/lib/server/supabase';

interface LeadConsent {
	consent_marketing?: boolean | null;
	session_id?: string | null;
}

interface SessionConsent {
	id: string;
	consent_snapshot?: { marketing?: boolean } | null;
}

interface SaleFlags {
	is_past_sale?: boolean | null;
	is_courtesy?: boolean | null;
}

async function fetchSessionConsent(sessionId: string): Promise<SessionConsent | undefined> {
	const rows = await supabaseRestRequest<SessionConsent[]>({
		pathWithQuery: `visitor_sessions?id=eq.${encodeURIComponent(sessionId)}&select=id,consent_snapshot&limit=1`,
		method: 'GET',
		useServiceRole: true,
	});
	return rows[0];
}

/**
 * The one rule for every Meta event of a lead (its stages and its orders): the lead stored
 * marketing consent and its own visitor session still grants it. A withdrawal turns marketing off
 * on all the visitor's stored sessions, so it also stops the leads they created before.
 * An already loaded session is reused only when it is the lead's; an order may have another one.
 */
export async function hasLeadMarketingConsent(
	lead: LeadConsent | null | undefined,
	loadedSession?: SessionConsent | null,
): Promise<boolean> {
	if (lead?.consent_marketing !== true) return false;
	if (!lead.session_id) return true;
	const session =
		loadedSession?.id === lead.session_id
			? loadedSession
			: await fetchSessionConsent(lead.session_id);
	return session?.consent_snapshot?.marketing === true;
}

/** Past sales and courtesies are not conversions, whatever path queued their row. */
export function findUnreportableSale(detail: {
	sales_orders: SaleFlags | null;
	leads: Pick<SaleFlags, 'is_past_sale'> | null;
}): { errorCode: string; errorMessage: string } | undefined {
	// An order decides for itself; a CRM stage has no order, so its lead decides.
	if ((detail.sales_orders ?? detail.leads)?.is_past_sale === true) {
		return { errorCode: 'PAST_SALE', errorMessage: 'A past sale is never sent to Meta.' };
	}
	if (detail.sales_orders?.is_courtesy === true) {
		return {
			errorCode: 'ORDER_COURTESY',
			errorMessage: 'A courtesy order is never sent to Meta.',
		};
	}
	return undefined;
}

/**
 * Courtesy and QA marks live on the order, and a CRM stage row only knows its lead. The stage is
 * not sent when every order of that lead is a courtesy or a test; a lead with no order yet, or
 * with at least one real order, still is.
 */
export async function findUnreportableLeadOrders(
	leadId: string | null | undefined,
): Promise<{ errorCode: string; errorMessage: string } | undefined> {
	if (!leadId) return undefined;
	const orders = await supabaseRestRequest<Array<{ id: string; is_courtesy: boolean }>>({
		pathWithQuery: `sales_orders?lead_id=eq.${encodeURIComponent(leadId)}&select=id,is_courtesy`,
		method: 'GET',
		useServiceRole: true,
	});
	if (orders.length === 0) return undefined;
	const charged = orders.filter((order) => !order.is_courtesy).map((order) => order.id);
	if (charged.length === 0) {
		return {
			errorCode: 'ORDER_COURTESY',
			errorMessage: 'A courtesy order is never sent to Meta.',
		};
	}
	const marks = await supabaseRestRequest<Array<{ record_id: string }>>({
		pathWithQuery: `commercial_record_classifications?classification=eq.test_qa&revoked_at=is.null&record_type=eq.sales_order&record_id=in.(${charged.map(encodeURIComponent).join(',')})&select=record_id`,
		method: 'GET',
		useServiceRole: true,
	});
	const tests = new Set(marks.map((mark) => mark.record_id));
	if (charged.some((id) => !tests.has(id))) return undefined;
	return { errorCode: 'TEST_QA', errorMessage: 'Every order of the lead is a QA test.' };
}

import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { normalizeConsentSnapshot } from '@/lib/tracking/consent-policy';
import { withdrawVisitorMarketingConsent } from '@/lib/tracking/repository';

interface LeadConsentRow {
	id: string;
	session_id: string | null;
	phone_e164: string | null;
	email: string | null;
}

interface SessionConsentRow {
	visitor_id: string;
	consent_snapshot: unknown;
}

const LEAD_SELECT = 'id,session_id,phone_e164,email';

const unique = (values: Array<string | null>): string[] => [
	...new Set(values.filter((value): value is string => Boolean(value))),
];

/** A PostgREST `in` list; each value is quoted, so a comma or parenthesis cannot end it. */
const inList = (values: string[]): string =>
	`in.(${values.map((value) => `"${value.replace(/["\\]/g, '\\$&')}"`).join(',')})`;

const readLeads = (filter: string): Promise<LeadConsentRow[]> =>
	supabaseRestRequest<LeadConsentRow[]>({
		pathWithQuery: `leads?${filter}&select=${LEAD_SELECT}`,
		useServiceRole: true,
	});

/** The leads of these folios and every other lead left with the same phone or email. */
async function findLeadsOfPerson(leadCodes: string[]): Promise<LeadConsentRow[]> {
	const named = await readLeads(`lead_code=${encodeURIComponent(inList(leadCodes))}`);
	if (named.length < new Set(leadCodes).size) {
		throw new ApiError(404, 'not_found', 'No se encontró el folio. Actualice la página.');
	}
	const phones = unique(named.map((lead) => lead.phone_e164));
	const emails = unique(named.map((lead) => lead.email));
	const [samePhone, sameEmail] = await Promise.all([
		phones.length ? readLeads(`phone_e164=${encodeURIComponent(inList(phones))}`) : [],
		emails.length ? readLeads(`email=${encodeURIComponent(inList(emails))}`) : [],
	]);
	return [...named, ...samePhone, ...sameEmail];
}

/**
 * Withdraws marketing consent for someone who asked for it in writing. Deliveries to Meta check the
 * lead and its session again, so rows already queued are skipped too. Repeating it is safe: the
 * sessions are always processed, even when the leads were already switched off.
 */
export async function withdrawMarketingConsent(leadCodes: string[]): Promise<{ leads: number }> {
	const leads = await findLeadsOfPerson(leadCodes);
	const leadIds = unique(leads.map((lead) => lead.id));
	await supabaseRestRequest<unknown>({
		pathWithQuery: `leads?id=${encodeURIComponent(inList(leadIds))}`,
		method: 'PATCH',
		useServiceRole: true,
		prefer: 'return=minimal',
		body: { consent_marketing: false },
	});

	const sessionIds = unique(leads.map((lead) => lead.session_id));
	if (sessionIds.length) {
		const sessions = await supabaseRestRequest<SessionConsentRow[]>({
			pathWithQuery: `visitor_sessions?id=${encodeURIComponent(inList(sessionIds))}&select=visitor_id,consent_snapshot&order=started_at.asc`,
			useServiceRole: true,
		});
		// The person only withdrew marketing: their latest choice about analytics stays.
		const analyticsByVisitor = new Map(
			sessions.map((session) => [
				session.visitor_id,
				normalizeConsentSnapshot(session.consent_snapshot).analytics,
			]),
		);
		const decidedAt = new Date().toISOString();
		await Promise.all(
			[...analyticsByVisitor].map(([visitorId, analytics]) =>
				withdrawVisitorMarketingConsent({ visitorId, analytics, decidedAt }),
			),
		);
	}
	return { leads: leadIds.length };
}

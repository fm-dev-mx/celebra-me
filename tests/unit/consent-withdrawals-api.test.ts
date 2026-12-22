/** @jest-environment node */
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/server/authorization', () => ({ requireAdminMutationAccess: jest.fn() }));

import { POST } from '@/pages/api/dashboard/commercial/consent-withdrawals';
import { ApiError } from '@/lib/rsvp/core/errors';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { CONSENT_DECIDED_AT_PATTERN } from '@/lib/tracking/consent-policy';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const rest = jest.mocked(supabaseRestRequest);
const access = jest.mocked(requireAdminMutationAccess);

const LEADS = [
	{
		id: 'lead-1',
		lead_code: 'CM-AB12CD',
		session_id: 'session-1',
		phone_e164: '+525512345678',
		email: null,
	},
	{
		id: 'lead-2',
		lead_code: 'CM-ZZ99ZZ',
		session_id: null,
		phone_e164: '+525512345678',
		email: null,
	},
	{
		id: 'lead-3',
		lead_code: 'CM-OTHER1',
		session_id: 'session-3',
		phone_e164: '+525500000000',
		email: 'otra@example.com',
	},
];

const send = (body: unknown) => POST(createApiContext(createMockRequest(body)) as never);
const writes = () => rest.mock.calls.map(([request]) => request).filter(({ method }) => method);

beforeEach(() => {
	jest.resetAllMocks();
	access.mockResolvedValue({ userId: 'admin-1' } as never);
	rest.mockImplementation((async ({ pathWithQuery, method }: { [key: string]: string }) => {
		if (method) return [];
		const query = new URL(`https://example.invalid/${pathWithQuery}`).searchParams;
		if (pathWithQuery.startsWith('visitor_sessions')) {
			expect(query.get('id')).toBe('in.("session-1")');
			return [
				{ visitor_id: 'visitor-1', consent_snapshot: { analytics: true, marketing: true } },
			];
		}
		return LEADS.filter((lead) =>
			(['lead_code', 'phone_e164', 'email'] as const).some((column) =>
				query.get(column)?.includes(`"${lead[column]}"`),
			),
		);
	}) as never);
});

describe('POST /api/dashboard/commercial/consent-withdrawals', () => {
	it.each([401, 403])('rejects with %d before reading any lead', async (status) => {
		access.mockRejectedValue(new ApiError(status, 'forbidden', 'Sin acceso.'));
		expect((await send({ leadCodes: ['CM-AB12CD'] })).status).toBe(status);
		expect(rest).not.toHaveBeenCalled();
	});

	it('refuses an empty list', async () => {
		expect((await send({ leadCodes: [] })).status).toBe(400);
		expect(rest).not.toHaveBeenCalled();
	});

	it('changes nothing when a folio does not exist', async () => {
		expect((await send({ leadCodes: ['CM-AB12CD', 'CM-NOPE00'] })).status).toBe(404);
		expect(writes()).toEqual([]);
	});

	it('switches off every lead of the person and their visits, and nobody else', async () => {
		const response = await send({ leadCodes: ['CM-AB12CD'] });
		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual({ success: true, data: { leads: 2 } });

		const [leads, visitor, ...rest] = writes();
		expect(rest).toEqual([]);
		expect(decodeURIComponent(leads.pathWithQuery)).toBe('leads?id=in.("lead-1","lead-2")');
		expect(leads).toMatchObject({ method: 'PATCH', body: { consent_marketing: false } });
		expect(visitor).toMatchObject({
			pathWithQuery: 'rpc/record_visitor_marketing_withdrawal',
			body: {
				p_visitor_id: 'visitor-1',
				p_analytics: true,
				p_decided_at: expect.stringMatching(CONSENT_DECIDED_AT_PATTERN),
			},
		});
	});
});

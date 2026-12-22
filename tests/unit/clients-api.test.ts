/** @jest-environment node */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({ requireAdminRateLimit: jest.fn() }));
jest.mock('@/lib/server/authorization', () => ({ requireAdminStrongSession: jest.fn() }));
jest.mock('@/lib/commercial/client-directory.service', () => ({
	loadClientDetail: jest.fn(),
	loadClientList: jest.fn(),
}));

import { GET } from '@/pages/api/dashboard/commercial/clients';
import { loadClientDetail, loadClientList } from '@/lib/commercial/client-directory.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const get = (query: string) =>
	GET(
		createApiContext(
			createMockRequest(
				undefined,
				undefined,
				`http://localhost/api/dashboard/commercial/clients${query}`,
			),
		) as never,
	);

beforeEach(() => jest.resetAllMocks());

it.each([
	[401, 'unauthorized'],
	[403, 'forbidden'],
] as const)('rejects who is not an admin with %d before reading', async (status, code) => {
	jest.mocked(requireAdminStrongSession).mockRejectedValue(new ApiError(status, code, 'No.'));
	expect((await get('')).status).toBe(status);
	expect(loadClientList).not.toHaveBeenCalled();
});

it('lists with the filter, search and offset of the address, privately', async () => {
	jest.mocked(loadClientList).mockResolvedValue({ items: [] } as never);
	const response = await get('?filtro=por-cobrar&q=ana&offset=20');
	expect(response.status).toBe(200);
	expect(response.headers.get('Cache-Control')).toContain('private');
	expect(loadClientList).toHaveBeenCalledWith({ filter: 'por-cobrar', query: 'ana', offset: 20 });
});

it('falls back to «Por atender» from the start with an unknown filter or offset', async () => {
	jest.mocked(loadClientList).mockResolvedValue({ items: [] } as never);
	await get('?filtro=otro&offset=-3');
	expect(loadClientList).toHaveBeenCalledWith({ filter: 'por-atender', query: '', offset: 0 });
});

it('opens one client and answers 404 when it does not exist', async () => {
	jest.mocked(loadClientDetail).mockRejectedValue(new ApiError(404, 'not_found', 'No está.'));
	expect((await get('?cliente=CM-ZZZZZZ')).status).toBe(404);
	expect(loadClientDetail).toHaveBeenCalledWith('CM-ZZZZZZ');
});

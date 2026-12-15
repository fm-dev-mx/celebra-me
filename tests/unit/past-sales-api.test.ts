/**
 * @jest-environment node
 */
jest.mock('@/lib/server/authorization', () => ({ requireAdminMutationAccess: jest.fn() }));
jest.mock('@/lib/commercial/quick-sale/past-sales-import.service', () => ({
	applyPastSalesBatch: jest.fn(),
	countPlannedRows: jest.fn(),
	planPastSalesSheet: jest.fn(),
}));

import {
	applyPastSalesBatch,
	countPlannedRows,
	planPastSalesSheet,
} from '@/lib/commercial/quick-sale/past-sales-import.service';
import { ApiError } from '@/lib/rsvp/core/errors';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { POST } from '@/pages/api/dashboard/commercial/quick-sales/past-sales';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const context = (body: unknown) => createApiContext(createMockRequest(body)) as never;
const counts = { load: 1, pay: 0, pending: 0, 'has-sale': 0, cancelled: 0, error: 0 };
const plan = [
	{
		line: 2,
		key: 'xv/ana',
		action: 'load',
		input: {
			customerName: 'Cliente Ana',
			packageId: 'custom',
			chargedAmount: 1500,
			amountPaid: 500,
			soldAt: '2026-11-20',
		},
	},
];

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireAdminMutationAccess).mockResolvedValue({ userId: 'admin-id' } as never);
	jest.mocked(planPastSalesSheet).mockResolvedValue(plan as never);
	jest.mocked(countPlannedRows).mockReturnValue(counts);
});

describe('POST /quick-sales/past-sales', () => {
	it('shows the plan and records nothing on a dry run', async () => {
		const response = await POST(context({ csv: 'x', apply: false }));
		expect(response.status).toBe(200);
		const { data } = await response.json();
		expect(data.counts).toEqual(counts);
		expect(data.rows[0]).toMatchObject({ line: 2, action: 'load' });
		expect(applyPastSalesBatch).not.toHaveBeenCalled();
	});

	it('is a dry run unless apply is true', async () => {
		await POST(context({ csv: 'x' }));
		expect(applyPastSalesBatch).not.toHaveBeenCalled();
	});

	it('records a batch as the signed-in admin', async () => {
		jest.mocked(applyPastSalesBatch).mockResolvedValue({
			applied: 1,
			remaining: 0,
			failure: null,
		});
		const response = await POST(context({ csv: 'x', apply: true }));
		const { data } = await response.json();
		expect(applyPastSalesBatch).toHaveBeenCalledWith(plan, 'admin-id');
		expect(data).toMatchObject({ applied: 1, remaining: 0, failure: null });
	});

	it('rejects an empty sheet', async () => {
		const response = await POST(context({ csv: '', apply: true }));
		expect(response.status).toBe(400);
		expect(planPastSalesSheet).not.toHaveBeenCalled();
	});

	it('refuses without admin access', async () => {
		jest.mocked(requireAdminMutationAccess).mockRejectedValue(
			new ApiError(403, 'forbidden', 'Prohibido'),
		);
		const response = await POST(context({ csv: 'x', apply: true }));
		expect(response.status).toBe(403);
		expect(applyPastSalesBatch).not.toHaveBeenCalled();
	});

	it('answers an unreadable sheet with its 400', async () => {
		jest.mocked(planPastSalesSheet).mockRejectedValue(
			new ApiError(400, 'bad_request', 'Faltan columnas: slug.'),
		);
		const response = await POST(context({ csv: 'x', apply: false }));
		expect(response.status).toBe(400);
	});
});

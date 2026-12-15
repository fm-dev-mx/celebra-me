import type { APIRoute } from 'astro';
import { z } from 'zod';
import type { PlannedRow } from '@/lib/commercial/quick-sale/past-sales-csv';
import {
	applyPastSalesBatch,
	countPlannedRows,
	planPastSalesSheet,
} from '@/lib/commercial/quick-sale/past-sales-import.service';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';

/** A sheet of a few hundred rows is far under this; it only stops an absurd body. */
const MAX_SHEET_CHARS = 400_000;

export const PastSalesRequestSchema = z.object({
	csv: z.string().min(1, 'Elija la hoja.').max(MAX_SHEET_CHARS, 'La hoja es demasiado grande.'),
	/** False is the dry run: it shows the plan and records nothing. */
	apply: z.boolean().default(false),
});

export interface PastSalesPreviewRow {
	line: number;
	key: string;
	action: PlannedRow['action'];
	/** What the row does, or why it does not. */
	detail: string;
}

function describeRow(row: PlannedRow): PastSalesPreviewRow {
	const { line, key, action } = row;
	switch (row.action) {
		case 'load': {
			const { customerName, packageId, chargedAmount, amountPaid, soldAt } = row.input;
			const detail = `${customerName}: ${packageId}, precio ${chargedAmount}, cobrado ${amountPaid}, vendida el ${soldAt}`;
			return { line, key, action, detail };
		}
		case 'pay':
			return {
				line,
				key,
				action,
				detail: `Falta el pago de ${row.amount} del ${row.paidAt}`,
			};
		case 'has-sale':
			return { line, key, action, detail: `Ya tiene la venta ${row.orderNumber}` };
		default:
			return { line, key, action, detail: row.reason };
	}
}

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:quick-sales:past-sales',
		);
		const parsed = await validateBodyOrRespond(request, PastSalesRequestSchema);
		if (parsed instanceof Response) return parsed;

		const plan = await planPastSalesSheet(parsed.csv);
		const preview = {
			rows: plan.map(describeRow),
			counts: countPlannedRows(plan),
		};
		if (!parsed.apply) return successResponse({ ...preview, applied: 0, failure: null });

		const result = await applyPastSalesBatch(plan, session.userId);
		return successResponse({ ...preview, ...result });
	} catch (error) {
		return errorResponse(error);
	}
};

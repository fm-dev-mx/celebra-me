/**
 * Past sales in a batch: plans a sheet against the database and records what the plan says. The
 * `sales:past` command and the dashboard share it. Server-only.
 *
 * A past sale never reaches Meta: `isRetroactive` marks the order as a past sale, and the order
 * service sends no conversion for those. No `after` context is passed either, so nothing is
 * deferred behind the response.
 */
import { ApiError } from '@/lib/rsvp/core/errors';
import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	parsePastSalesCsv,
	pastSaleKey,
	planPastSales,
	type LoadedSale,
	type PlannedRow,
} from './past-sales-csv';
import {
	addQuickSalePayment,
	listInvitationsForSale,
	registerQuickSale,
	todayInCommercialZone,
} from './quick-sale.service';

/** Rows recorded per request, so one call stays inside a serverless request's limits. */
export const PAST_SALES_BATCH_SIZE = 8;

/** Sales an earlier run created, cancelled ones included. */
async function findLoadedSales(invitationIds: string[]): Promise<Map<string, LoadedSale>> {
	if (invitationIds.length === 0) return new Map();
	const orders = await supabaseRestRequest<
		{ id: string; status: string; amount_paid: number | null; idempotency_key: string }[]
	>({
		pathWithQuery: `sales_orders?idempotency_key=in.(${invitationIds.map(pastSaleKey).join(',')})&select=id,status,amount_paid,idempotency_key`,
		useServiceRole: true,
	});
	return new Map(
		orders.map((order) => [
			order.idempotency_key,
			{ orderId: order.id, status: order.status, amountPaid: Number(order.amount_paid ?? 0) },
		]),
	);
}

/** Reads the sheet and decides what each row does against the database as it is now. */
export async function planPastSalesSheet(text: string): Promise<PlannedRow[]> {
	let rows: ReturnType<typeof parsePastSalesCsv>;
	try {
		rows = parsePastSalesCsv(text);
	} catch (error) {
		const message = error instanceof Error ? error.message : 'No se pudo leer la hoja.';
		throw new ApiError(400, 'bad_request', message);
	}
	const invitations = await listInvitationsForSale();
	const loaded = await findLoadedSales(invitations.map((item) => item.id));
	return planPastSales(rows, invitations, todayInCommercialZone(), loaded);
}

export type PastSalesCounts = Record<PlannedRow['action'], number>;

export function countPlannedRows(plan: PlannedRow[]): PastSalesCounts {
	const counts: PastSalesCounts = {
		load: 0,
		pay: 0,
		pending: 0,
		'has-sale': 0,
		cancelled: 0,
		error: 0,
	};
	for (const row of plan) counts[row.action] += 1;
	return counts;
}

/** Records one planned row; other actions do nothing. Returns the new order number for a sale. */
export async function recordPlannedRow(
	row: PlannedRow,
	actorId: string,
): Promise<string | undefined> {
	if (row.action === 'pay') {
		const { orderId, amount, paidAt, idempotencyKey } = row;
		await addQuickSalePayment(orderId, { amount, paidAt, idempotencyKey }, { actorId });
	} else if (row.action === 'load') {
		// The sheet only holds past sales, whatever the plan says.
		const { orderNumber } = await registerQuickSale(
			{ ...row.input, isRetroactive: true },
			{ actorId },
		);
		return orderNumber;
	}
	return undefined;
}

export interface PastSalesApplyResult {
	/** Rows recorded by this call. */
	applied: number;
	/** Rows still to record after this call; the caller repeats until it is 0. */
	remaining: number;
	failure: { line: number; key: string; message: string } | null;
}

/**
 * Records up to `PAST_SALES_BATCH_SIZE` rows of the plan and stops at the first failure. A sheet
 * with an error row records nothing. Planning again on the next call skips what is already
 * recorded, so repeating the request is safe.
 */
export async function applyPastSalesBatch(
	plan: PlannedRow[],
	actorId: string,
): Promise<PastSalesApplyResult> {
	const counts = countPlannedRows(plan);
	if (counts.error > 0) {
		return { applied: 0, remaining: counts.load + counts.pay, failure: null };
	}
	const actionable = plan.filter((row) => row.action === 'load' || row.action === 'pay');
	let applied = 0;
	for (const row of actionable.slice(0, PAST_SALES_BATCH_SIZE)) {
		try {
			await recordPlannedRow(row, actorId);
			applied += 1;
		} catch (error) {
			return {
				applied,
				remaining: actionable.length - applied,
				failure: {
					line: row.line,
					key: row.key,
					message: error instanceof Error ? error.message : 'No se pudo registrar.',
				},
			};
		}
	}
	return { applied, remaining: actionable.length - applied, failure: null };
}

import type { APIRoute } from 'astro';
import { z } from 'zod';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import { markCommercialOrderDepositPaid } from '@/lib/commercial/orders.service';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { badRequest, errorResponse, successResponse } from '@/lib/server/http';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { resolveAfterResponseContext } from '@/lib/server/platform-request';

const MarkDepositPaidSchema = z.object({
	amountPaid: z.number().positive(),
	paidAt: z.iso.datetime().optional(),
	idempotencyKey: z.uuid(),
});

export const POST: APIRoute = async ({ request, cookies, params, locals }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:orders:deposit-paid',
		);

		const orderId = params.orderId?.trim();
		if (!orderId) {
			return badRequest('Order id is required.');
		}

		const parsed = await validateBodyOrRespond(request, MarkDepositPaidSchema);
		if (parsed instanceof Response) return parsed;

		const result = await markCommercialOrderDepositPaid(
			{
				orderId,
				amountPaid: parsed.amountPaid,
				paidAt: parsed.paidAt,
				actorId: session.userId,
				idempotencyKey: parsed.idempotencyKey,
			},
			{ after: resolveAfterResponseContext(locals) },
		);

		const leadCard = await syncLeadCardFromOrder(orderId, { reopen: true });
		return successResponse({ ...result, leadCard });
	} catch (error) {
		return errorResponse(error);
	}
};

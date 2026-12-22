import type { APIRoute } from 'astro';
import { z } from 'zod';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import { registerCommercialOrderPayment } from '@/lib/commercial/orders.service';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { badRequest, errorResponse, successResponse } from '@/lib/server/http';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { resolveAfterResponseContext } from '@/lib/server/platform-request';

const RegisterPaymentSchema = z.object({
	amount: z.number().positive(),
	paidAt: z.iso.datetime().optional(),
	idempotencyKey: z.uuid(),
});

/** Records an installment or the settlement of an order that already holds its deposit. */
export const POST: APIRoute = async ({ request, cookies, params, locals }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:orders:payments',
		);
		const orderId = params.orderId?.trim();
		if (!orderId || !z.uuid().safeParse(orderId).success) return badRequest('Pedido inválido.');

		const parsed = await validateBodyOrRespond(request, RegisterPaymentSchema);
		if (parsed instanceof Response) return parsed;

		const result = await registerCommercialOrderPayment(
			{
				orderId,
				amount: parsed.amount,
				paidAt: parsed.paidAt,
				actorId: session.userId,
				idempotencyKey: parsed.idempotencyKey,
			},
			{ after: resolveAfterResponseContext(locals) },
		);
		return successResponse({ ...result, leadCard: await syncLeadCardFromOrder(orderId) });
	} catch (error) {
		return errorResponse(error);
	}
};

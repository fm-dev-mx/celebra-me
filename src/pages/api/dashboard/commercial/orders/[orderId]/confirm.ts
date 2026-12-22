import type { APIRoute } from 'astro';
import { z } from 'zod';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import { confirmCommercialOrder } from '@/lib/commercial/orders.service';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { badRequest, errorResponse, successResponse } from '@/lib/server/http';

/** Turns a quote into a sale without a payment. */
export const POST: APIRoute = async ({ request, cookies, params }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'commercial:orders:confirm');
		const orderId = params.orderId?.trim();
		if (!orderId || !z.uuid().safeParse(orderId).success) return badRequest('Pedido inválido.');

		const order = await confirmCommercialOrder(orderId);
		return successResponse({
			order,
			leadCard: await syncLeadCardFromOrder(orderId, { reopen: true }),
		});
	} catch (error) {
		return errorResponse(error);
	}
};

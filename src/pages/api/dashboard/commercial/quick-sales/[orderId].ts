import type { APIRoute } from 'astro';
import { z } from 'zod';
import { syncLeadCardFromOrder } from '@/lib/commercial/lead-card-sync.service';
import {
	addQuickSalePayment,
	cancelQuickSale,
	confirmQuickSale,
	correctQuickSalePrice,
	markQuickSaleAsTest,
	updateQuickSale,
} from '@/lib/commercial/quick-sale/quick-sale.service';
import { SALE_SOURCES } from '@/lib/commercial/quick-sale/sale-sources';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { badRequest, errorResponse, successResponse } from '@/lib/server/http';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { resolveAfterResponseContext } from '@/lib/server/platform-request';

const MAX_AMOUNT = 1_000_000;

/** The sale's `updated_at` as the screen read it; a sale changed since then is not overwritten. */
const expectedUpdatedAt = z.iso.datetime({ offset: true }).optional();

export const UpdateQuickSaleSchema = z
	.object({
		saleSource: z.enum(SALE_SOURCES).optional(),
		soldAt: z.iso.date('Fecha inválida.').optional(),
		eventType: z.string().trim().min(1).max(40).optional(),
		invitationId: z.uuid().nullable().optional(),
		packageId: z.string().trim().min(1).max(80).optional(),
		chargedAmount: z.number().nonnegative().max(MAX_AMOUNT).optional(),
		customerName: z
			.string()
			.trim()
			.min(2, 'Escriba el nombre del cliente.')
			.max(160)
			.optional(),
		eventDate: z.iso.date('Fecha inválida.').nullable().optional(),
		expectedUpdatedAt,
	})
	.refine(
		({ expectedUpdatedAt: _seen, ...changes }) =>
			Object.values(changes).some((field) => field !== undefined),
		{ message: 'No hay cambios que guardar.' },
	);

const reason = z
	.string()
	.trim()
	.min(3, 'Escriba el motivo (mínimo 3 letras).')
	.max(500, 'El motivo es demasiado largo.');

export const QuickSaleActionSchema = z.discriminatedUnion('action', [
	z.object({ action: z.literal('confirm'), expectedUpdatedAt }),
	z.object({
		action: z.literal('cancel'),
		reason,
		refundedAmount: z.number().nonnegative().max(MAX_AMOUNT).default(0),
		expectedUpdatedAt,
	}),
	z.object({ action: z.literal('mark-test'), reason }),
	z.object({
		action: z.literal('correct-price'),
		newTotal: z.number().nonnegative().max(MAX_AMOUNT),
		reason,
		courtesy: z.boolean().default(false),
		expectedUpdatedAt,
	}),
	z.object({ action: z.literal('sync-lead') }),
	z.object({
		action: z.literal('payment'),
		amount: z.number().positive('Escriba un monto mayor a cero.').max(MAX_AMOUNT),
		paidAt: z.iso.date('Fecha inválida.'),
		idempotencyKey: z.uuid(),
		expectedUpdatedAt,
	}),
]);

function parseOrderId(raw: string | undefined): string | null {
	const orderId = raw?.trim();
	return orderId && z.uuid().safeParse(orderId).success ? orderId : null;
}

/**
 * Edits the sale date, origin, event type, linked invitation, price or client name of a quick
 * sale.
 */
export const PATCH: APIRoute = async ({ request, cookies, params }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:quick-sales:update',
		);
		const orderId = parseOrderId(params.orderId);
		if (!orderId) return badRequest('Venta inválida.');
		const parsed = await validateBodyOrRespond(request, UpdateQuickSaleSchema);
		if (parsed instanceof Response) return parsed;
		const { expectedUpdatedAt: seen, ...changes } = parsed;
		const context = { actorId: session.userId };
		const result = seen
			? await updateQuickSale(orderId, changes, context, { expectedUpdatedAt: seen })
			: await updateQuickSale(orderId, changes, context);
		return successResponse({ orderId, ...result });
	} catch (error) {
		return errorResponse(error);
	}
};

/**
 * Confirms a quote, records a payment, cancels (with an optional refund), corrects the price (or
 * makes the sale a courtesy), marks a sale as a QA test or retries moving the client's card.
 */
export const POST: APIRoute = async ({ request, cookies, params, locals }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:quick-sales:update',
		);
		const orderId = parseOrderId(params.orderId);
		if (!orderId) return badRequest('Venta inválida.');
		const parsed = await validateBodyOrRespond(request, QuickSaleActionSchema);
		if (parsed instanceof Response) return parsed;

		const context = {
			actorId: session.userId,
			options: { after: resolveAfterResponseContext(locals) },
		};
		if (parsed.action === 'cancel') {
			const { action: _action, ...input } = parsed;
			const result = await cancelQuickSale(orderId, input, context);
			return successResponse({ orderId, ...result });
		}
		if (parsed.action === 'correct-price') {
			const { action: _action, ...input } = parsed;
			const result = await correctQuickSalePrice(orderId, input, context);
			return successResponse({ orderId, ...result });
		}
		if (parsed.action === 'mark-test') {
			const result = await markQuickSaleAsTest(orderId, { reason: parsed.reason }, context);
			return successResponse({ orderId, ...result });
		}
		if (parsed.action === 'sync-lead') {
			const leadCard = await syncLeadCardFromOrder(orderId, {
				reopen: true,
				refreshValue: true,
			});
			return successResponse({ orderId, leadCard });
		}
		if (parsed.action === 'confirm') {
			const { action: _action, ...seen } = parsed;
			return successResponse({ orderId, ...(await confirmQuickSale(orderId, seen)) });
		}
		const { action: _action, ...payment } = parsed;
		const result = await addQuickSalePayment(orderId, payment, context);
		return successResponse({ orderId, ...result });
	} catch (error) {
		return errorResponse(error);
	}
};

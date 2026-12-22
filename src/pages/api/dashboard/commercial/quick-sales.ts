import type { APIRoute } from 'astro';
import { z } from 'zod';
import {
	getSalesSummary,
	listInvitationsForSale,
	listQuickSales,
	registerQuickSale,
} from '@/lib/commercial/quick-sale/quick-sale.service';
import { toSaleLead } from '@/lib/commercial/quick-sale/sale-lead';
import { findLeadForSale, findLeadReferral } from '@/lib/commercial/quick-sale/sale-lead.service';
import { SALE_SOURCES } from '@/lib/commercial/quick-sale/sale-sources';
import { buildSalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { badRequest, errorResponse, successResponse } from '@/lib/server/http';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { resolveAfterResponseContext } from '@/lib/server/platform-request';

const MAX_AMOUNT = 1_000_000;

export const RegisterQuickSaleSchema = z.object({
	invitationId: z.uuid().optional(),
	customerName: z.string().trim().min(2, 'Escriba el nombre del cliente.').max(160),
	customerPhone: z.string().trim().max(40).optional(),
	customerEmail: z.email('Correo inválido.').max(254).optional().or(z.literal('')),
	/** Whose sale it is when the email and the phone belong to different customers. */
	customerId: z.uuid().optional(),
	/** Folio (CM-XXXXXX) of the client's card; the service answers for its shape. */
	leadCode: z.string().trim().max(40).optional(),
	eventType: z.string().trim().min(1, 'Elija el tipo de evento.').max(40),
	packageId: z.string().trim().min(1, 'Elija un paquete.').max(80),
	chargedAmount: z.number().nonnegative().max(MAX_AMOUNT),
	amountPaid: z.number().nonnegative().max(MAX_AMOUNT),
	soldAt: z.iso.date('Fecha inválida.'),
	saleSource: z.enum(SALE_SOURCES).optional(),
	isRetroactive: z.boolean().default(false),
	idempotencyKey: z.uuid(),
	/** Registers a past sale that was cancelled: the client dropped out or never paid. */
	cancelReason: z
		.string()
		.trim()
		.min(3, 'Escriba el motivo de la cancelación.')
		.max(500, 'El motivo es demasiado largo.')
		.optional(),
	/** The client has not said yes yet. */
	isQuote: z.boolean().optional(),
	eventDate: z.iso.date('Fecha inválida.').optional(),
	/**
	 * Applies the friend discount and names who is rewarded; the service answers for a code nobody
	 * has. Blank: no referral, even if the client came from somebody's link.
	 */
	referralCode: z.string().trim().max(16).optional(),
	/** Spends the client's own referral credit. */
	applyReferrerCredit: z.boolean().optional(),
});

export const GET: APIRoute = async ({ request, url }) => {
	try {
		await requireAdminRateLimit(request, 'admin:list');
		await requireAdminStrongSession(request);
		const view = url.searchParams.get('view') ?? 'recent';
		if (view === 'summary') return successResponse(await getSalesSummary());
		if (view === 'invitations') return successResponse(await listInvitationsForSale());
		if (view === 'recent') {
			const sales = await listQuickSales();
			return successResponse({ sales, summary: buildSalesSummary(sales) });
		}
		if (view === 'lead') {
			const lead = await findLeadForSale(url.searchParams.get('folio') ?? '');
			return successResponse(toSaleLead(lead, await findLeadReferral(lead)));
		}
		return badRequest('Vista inválida.');
	} catch (error) {
		return errorResponse(error);
	}
};

export const POST: APIRoute = async ({ request, cookies, locals }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:quick-sales:create',
		);
		const parsed = await validateBodyOrRespond(request, RegisterQuickSaleSchema);
		if (parsed instanceof Response) return parsed;

		const result = await registerQuickSale(
			{
				...parsed,
				customerPhone: parsed.customerPhone || undefined,
				customerEmail: parsed.customerEmail || undefined,
				leadCode: parsed.leadCode || undefined,
			},
			{ actorId: session.userId, options: { after: resolveAfterResponseContext(locals) } },
		);
		return successResponse(result, 201);
	} catch (error) {
		return errorResponse(error);
	}
};

import type { APIRoute } from 'astro';
import { z } from 'zod';
import { withdrawMarketingConsent } from '@/lib/commercial/consent-withdrawal.service';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';

const ConsentWithdrawalSchema = z
	.object({ leadCodes: z.array(z.string().trim().min(1).max(40)).min(1).max(50) })
	.strict();

/** Someone asked by email or WhatsApp to stop the use of their data for ads. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'commercial:lead-records:write');
		const input = await validateBodyOrRespond(request, ConsentWithdrawalSchema);
		if (input instanceof Response) return input;
		return successResponse(await withdrawMarketingConsent(input.leadCodes));
	} catch (error) {
		return errorResponse(error);
	}
};

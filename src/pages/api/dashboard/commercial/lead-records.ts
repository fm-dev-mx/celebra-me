import type { APIRoute } from 'astro';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { errorResponse, successResponse } from '@/lib/server/http';
import { LeadStageUpdateSchema } from '@/lib/commercial/lead-record';
import { updateLeadStage } from '@/lib/commercial/lead-record.service';

/** Moves a lead to another stage. */
export const PATCH: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'commercial:lead-records:write');
		const input = await validateBodyOrRespond(request, LeadStageUpdateSchema);
		if (input instanceof Response) return input;
		return successResponse(await updateLeadStage(input));
	} catch (error) {
		return errorResponse(error);
	}
};

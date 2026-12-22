import type { APIRoute } from 'astro';
import { LeadConversationSchema } from '@/lib/commercial/chats/conversation';
import { saveLeadConversation } from '@/lib/commercial/chats/lead-conversations.service';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';

/** Saves the summary of a chat: dates, times and topics. A body with anything else is refused. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'commercial:lead-conversations:write');
		const input = await validateBodyOrRespond(request, LeadConversationSchema);
		if (input instanceof Response) return input;
		return successResponse(await saveLeadConversation(input), 201);
	} catch (error) {
		return errorResponse(error);
	}
};

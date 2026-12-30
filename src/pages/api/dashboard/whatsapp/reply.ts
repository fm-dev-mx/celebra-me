import type { APIRoute } from 'astro';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';
import { InboxReplySchema } from '@/lib/whatsapp/inbox-requests';
import { replyToInboxChat } from '@/lib/whatsapp/inbox.service';

/** Sends one reply. An answer other than «sent» says what happened to it. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'whatsapp:inbox:reply');
		const input = await validateBodyOrRespond(request, InboxReplySchema);
		if (input instanceof Response) return input;
		return successResponse(await replyToInboxChat(input));
	} catch (error) {
		return errorResponse(error);
	}
};

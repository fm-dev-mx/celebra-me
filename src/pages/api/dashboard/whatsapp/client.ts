import type { APIRoute } from 'astro';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';
import { InboxClientSchema } from '@/lib/whatsapp/inbox-requests';
import { linkInboxChatToClient } from '@/lib/whatsapp/inbox.service';

/** Links a chat to its person in «Ventas», creating the lead when nobody has that phone. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'whatsapp:inbox:client');
		const input = await validateBodyOrRespond(request, InboxClientSchema);
		if (input instanceof Response) return input;
		return successResponse(await linkInboxChatToClient(input.chatId));
	} catch (error) {
		return errorResponse(error);
	}
};

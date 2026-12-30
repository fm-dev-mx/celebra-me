import type { APIRoute } from 'astro';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminMutationAccess } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';
import { InboxReadSchema } from '@/lib/whatsapp/inbox-requests';
import { markInboxChatRead } from '@/lib/whatsapp/inbox.service';

/** Marks a chat as read up to the newest message on screen. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		await requireAdminMutationAccess(request, cookies, 'whatsapp:inbox:mark-read');
		const input = await validateBodyOrRespond(request, InboxReadSchema);
		if (input instanceof Response) return input;
		return successResponse(await markInboxChatRead(input.chatId, input.through));
	} catch (error) {
		return errorResponse(error);
	}
};

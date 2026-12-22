import type { APIRoute } from 'astro';
import { ChatQueueActionSchema } from '@/lib/commercial/chats/chat-queue';
import { applyChatQueueAction, loadChatQueue } from '@/lib/commercial/chats/chat-queue.service';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';

export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'commercial:chat-queue:read');
		await requireAdminStrongSession(request);
		return successResponse(await loadChatQueue());
	} catch (error) {
		return errorResponse(error);
	}
};

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const session = await requireAdminMutationAccess(
			request,
			cookies,
			'commercial:chat-queue:write',
		);
		const input = await validateBodyOrRespond(request, ChatQueueActionSchema);
		if (input instanceof Response) return input;
		return successResponse(await applyChatQueueAction(input, session.userId));
	} catch (error) {
		return errorResponse(error);
	}
};

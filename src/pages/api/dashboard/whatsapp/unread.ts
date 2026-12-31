import type { APIRoute } from 'astro';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse, withPrivateCache } from '@/lib/server/http';
import { loadInboxUnread } from '@/lib/whatsapp/inbox.service';

/** Only how many messages wait to be seen: never who wrote or what they said. */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'whatsapp:inbox:unread');
		await requireAdminStrongSession(request);
		return withPrivateCache(successResponse(await loadInboxUnread()));
	} catch (error) {
		return errorResponse(error);
	}
};

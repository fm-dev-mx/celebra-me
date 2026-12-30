import type { APIRoute } from 'astro';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse, withPrivateCache } from '@/lib/server/http';
import { loadInboxChats } from '@/lib/whatsapp/inbox.service';

/**
 * One page of chats, the newest message first. `?desde=` reads the next page and `?buscar=` keeps
 * the chats of a name or a phone.
 */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'whatsapp:inbox:read');
		await requireAdminStrongSession(request);
		const params = new URL(request.url).searchParams;
		return withPrivateCache(
			successResponse(await loadInboxChats(params.get('desde'), params.get('buscar'))),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

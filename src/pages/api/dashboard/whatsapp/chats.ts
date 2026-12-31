import type { APIRoute } from 'astro';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse, withPrivateCache } from '@/lib/server/http';
import { parseChatFilter } from '@/lib/whatsapp/inbox-view';
import { loadInboxChats } from '@/lib/whatsapp/inbox.service';

/**
 * One page of chats, the newest message first. `?desde=` reads the next page, `?buscar=` keeps
 * the chats of a name or a phone and `?filtro=` the ones that need an answer.
 */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'whatsapp:inbox:read');
		await requireAdminStrongSession(request);
		const params = new URL(request.url).searchParams;
		return withPrivateCache(
			successResponse(
				await loadInboxChats(
					params.get('desde'),
					params.get('buscar'),
					parseChatFilter(params.get('filtro')),
				),
			),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

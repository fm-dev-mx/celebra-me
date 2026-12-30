import type { APIRoute } from 'astro';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse, withPrivateCache } from '@/lib/server/http';
import { loadInboxThread } from '@/lib/whatsapp/inbox.service';

/** One page of a chat, the newest message first. `?desde=` reads older messages. */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'whatsapp:inbox:read');
		await requireAdminStrongSession(request);
		const params = new URL(request.url).searchParams;
		const thread = await loadInboxThread(params.get('chat') ?? '', params.get('desde'));
		return withPrivateCache(successResponse(thread));
	} catch (error) {
		return errorResponse(error);
	}
};

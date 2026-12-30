import type { APIRoute } from 'astro';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, withPrivateCache } from '@/lib/server/http';
import { openInboxMedia } from '@/lib/whatsapp/inbox.service';

/** The photo, audio or video of a message, from the private bucket. */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'whatsapp:media:read');
		await requireAdminStrongSession(request);
		const params = new URL(request.url).searchParams;
		const file = await openInboxMedia(params.get('mensaje') ?? '');
		return withPrivateCache(
			new Response(file.body, {
				headers: {
					'Content-Type': file.contentType,
					'Content-Length': String(file.size),
					'Content-Disposition': 'inline',
					'X-Content-Type-Options': 'nosniff',
				},
			}),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

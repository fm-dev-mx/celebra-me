import type { APIRoute } from 'astro';
import {
	badRequest,
	errorResponse,
	getIp,
	jsonResponse,
	withPrivateCache,
} from '@/lib/server/http';
import { ApiError } from '@/lib/rsvp/core/errors';
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import { isDoorInviteId, lookupDoorGuest } from '@/lib/door/door.service';

export const GET: APIRoute = async ({ url, cookies, request }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'lookup', getIp(request));
		const inviteId = url.searchParams.get('inviteId')?.trim() ?? '';
		if (!isDoorInviteId(inviteId)) return badRequest('inviteId is invalid.');
		const guest = await lookupDoorGuest(door.eventId, inviteId);
		if (!guest) throw new ApiError(404, 'not_found', 'Invitado no encontrado.');
		return withPrivateCache(jsonResponse({ guest }));
	} catch (error) {
		return errorResponse(error);
	}
};

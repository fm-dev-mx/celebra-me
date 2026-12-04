import type { APIRoute } from 'astro';
import {
	badRequest,
	errorResponse,
	getIp,
	jsonResponse,
	parseJsonBody,
	withPrivateCache,
} from '@/lib/server/http';
import { ApiError } from '@/lib/rsvp/core/errors';
import { checkRateLimit } from '@/lib/rsvp/security/rate-limit-provider';
import { requireDoorSession } from '@/lib/door/door-session';
import { checkInGuest, isDoorInviteId } from '@/lib/door/door.service';

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const door = await requireDoorSession(cookies);
		const allowed = await checkRateLimit({
			namespace: 'dashboard',
			entityId: `door-check-in:${door.eventId}`,
			ip: getIp(request),
			maxHits: 60,
			windowSec: 60,
		});
		if (!allowed) throw new ApiError(429, 'rate_limited', 'Too many requests.');

		const body = await parseJsonBody(request);
		if (body instanceof Response) return body;
		const inviteId = typeof body.inviteId === 'string' ? body.inviteId.trim() : '';
		if (!isDoorInviteId(inviteId)) return badRequest('inviteId is invalid.');
		if (typeof body.people !== 'number') return badRequest('people is required.');

		const result = await checkInGuest(door.eventId, inviteId, body.people);
		if (result.status === 'not_found') {
			throw new ApiError(404, 'not_found', 'Invitado no encontrado.');
		}
		return withPrivateCache(jsonResponse(result));
	} catch (error) {
		return errorResponse(error);
	}
};

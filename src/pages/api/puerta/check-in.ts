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
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import { checkInGuest, isDoorInviteId } from '@/lib/door/door.service';
import { assertQaAgentDoorCheckIn } from '@/lib/server/qa-agent-targets';

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'check-in', getIp(request));

		const body = await parseJsonBody(request);
		if (body instanceof Response) return body;
		const inviteId = typeof body.inviteId === 'string' ? body.inviteId.trim() : '';
		if (!isDoorInviteId(inviteId)) return badRequest('inviteId is invalid.');
		if (typeof body.people !== 'number') return badRequest('people is required.');
		await assertQaAgentDoorCheckIn(request, door, inviteId);

		const result = await checkInGuest(door.eventId, inviteId, body.people);
		if (result.status === 'not_found') {
			throw new ApiError(404, 'not_found', 'Invitado no encontrado.');
		}
		return withPrivateCache(jsonResponse(result));
	} catch (error) {
		return errorResponse(error);
	}
};

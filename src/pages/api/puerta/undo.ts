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
import { undoDoorCheckIn } from '@/lib/door/door.service';
import { assertQaAgentDoorUndo } from '@/lib/server/qa-agent-targets';

/** Takes back an entry this door recorded in the last 2 minutes. */
export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'check-in', getIp(request));

		const body = await parseJsonBody(request);
		if (body instanceof Response) return body;
		const checkInId = typeof body.checkInId === 'string' ? body.checkInId.trim() : '';
		if (!checkInId) return badRequest('checkInId is required.');
		await assertQaAgentDoorUndo(request, door, checkInId);

		const result = await undoDoorCheckIn(door.eventId, checkInId);
		if (result.status === 'not_found') {
			throw new ApiError(404, 'not_found', 'Entrada no encontrada.');
		}
		return withPrivateCache(jsonResponse(result));
	} catch (error) {
		return errorResponse(error);
	}
};

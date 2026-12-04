import type { APIRoute } from 'astro';
import { errorResponse, getIp, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import { listDoorGuests } from '@/lib/door/door.service';

/** The whole guest list of the door's event; the door app filters it on the device. */
export const GET: APIRoute = async ({ cookies, request }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'lookup', getIp(request));
		const guests = await listDoorGuests(door.eventId);
		return withPrivateCache(jsonResponse({ guests }));
	} catch (error) {
		return errorResponse(error);
	}
};

import type { APIRoute } from 'astro';
import { errorResponse, getIp, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { sanitize } from '@/lib/rsvp/core/utils';
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import { searchDoorGuests } from '@/lib/door/door.service';

export const GET: APIRoute = async ({ url, cookies, request }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'lookup', getIp(request));
		const q = sanitize(url.searchParams.get('q'), 80);
		const guests = await searchDoorGuests(door.eventId, q);
		return withPrivateCache(jsonResponse({ guests }));
	} catch (error) {
		return errorResponse(error);
	}
};

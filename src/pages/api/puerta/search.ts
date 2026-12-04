import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { sanitize } from '@/lib/rsvp/core/utils';
import { requireDoorSession } from '@/lib/door/door-session';
import { searchDoorGuests } from '@/lib/door/door.service';

export const GET: APIRoute = async ({ url, cookies }) => {
	try {
		const door = await requireDoorSession(cookies);
		const q = sanitize(url.searchParams.get('q'), 80);
		const guests = await searchDoorGuests(door.eventId, q);
		return withPrivateCache(jsonResponse({ guests }));
	} catch (error) {
		return errorResponse(error);
	}
};

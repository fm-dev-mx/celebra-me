import type { APIRoute } from 'astro';
import { errorResponse, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { requireDoorSession } from '@/lib/door/door-session';
import { getDoorStats } from '@/lib/door/door.service';

export const GET: APIRoute = async ({ cookies }) => {
	try {
		const door = await requireDoorSession(cookies);
		const stats = await getDoorStats(door.eventId);
		return withPrivateCache(
			jsonResponse({ event: { title: door.title, slug: door.slug }, stats }),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

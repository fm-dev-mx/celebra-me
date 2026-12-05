import type { APIRoute } from 'astro';
import { errorResponse, getIp, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { requireDoorRateLimit, requireDoorSession } from '@/lib/door/door-session';
import { getDoorStats } from '@/lib/door/door.service';

export const GET: APIRoute = async ({ cookies, request }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'stats', getIp(request));
		const stats = await getDoorStats(door.eventId);
		return withPrivateCache(
			jsonResponse({ event: { title: door.title, slug: door.slug }, stats }),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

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
import { isDoorInviteId, lookupDoorGuest, lookupDoorGuestByLink } from '@/lib/door/door.service';
import type { DoorEvent, DoorGuest } from '@/lib/door/door.types';

/** A pass QR names the guest by invite id; a printed card, by the guest's own invitation link. */
function findGuest(door: DoorEvent, params: URLSearchParams): Promise<DoorGuest | null> | null {
	const read = (name: string) => params.get(name)?.trim() ?? '';
	const inviteId = read('inviteId');
	if (inviteId) return isDoorInviteId(inviteId) ? lookupDoorGuest(door.eventId, inviteId) : null;
	const shortId = read('shortId');
	if (shortId) return lookupDoorGuestByLink(door, { shortId });
	const slug = read('slug');
	const code = read('code');
	return slug && code ? lookupDoorGuestByLink(door, { slug, code }) : null;
}

export const GET: APIRoute = async ({ url, cookies, request }) => {
	try {
		const door = await requireDoorSession(cookies);
		await requireDoorRateLimit(door, 'lookup', getIp(request));
		const lookup = findGuest(door, url.searchParams);
		if (!lookup) return badRequest('The guest reference is invalid.');
		const guest = await lookup;
		if (!guest) throw new ApiError(404, 'not_found', 'Invitado no encontrado.');
		return withPrivateCache(jsonResponse({ guest }));
	} catch (error) {
		return errorResponse(error);
	}
};

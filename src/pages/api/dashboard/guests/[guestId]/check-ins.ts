import type { APIRoute } from 'astro';
import {
	badRequest,
	errorResponse,
	jsonResponse,
	parseJsonBody,
	withPrivateCache,
} from '@/lib/server/http';
import { sanitize } from '@/lib/rsvp/core/utils';
import {
	requireDashboardMutationAccess,
	requireDashboardSessionFromLocals,
} from '@/lib/server/authorization';
import { requireDashboardRateLimit } from '@/lib/rsvp/core/dashboard-guests-lib';
import { listHostGuestCheckIns, voidHostGuestCheckIn } from '@/lib/door/door.service';

/** Door entries of one guest, newest first, for the host's «Quitar entrada». */
export const GET: APIRoute = async ({ params, locals }) => {
	try {
		const session = requireDashboardSessionFromLocals(locals);
		const guestId = sanitize(params.guestId, 120);
		if (!guestId) return badRequest('guestId is required.');

		const result = await listHostGuestCheckIns({
			guestId,
			hostAccessToken: session.accessToken,
		});
		return withPrivateCache(jsonResponse(result));
	} catch (error) {
		return errorResponse(error);
	}
};

/** Voids one entry of the guest; the pass gets those places back at the door. */
export const POST: APIRoute = async ({ params, request, locals, cookies }) => {
	try {
		const session = await requireDashboardMutationAccess(request, cookies, locals);
		await requireDashboardRateLimit(`void-check-in:${session.userId}`, request);

		const guestId = sanitize(params.guestId, 120);
		if (!guestId) return badRequest('guestId is required.');

		const body = await parseJsonBody(request);
		if (body instanceof Response) return body;
		const checkInId = typeof body.checkInId === 'string' ? body.checkInId.trim() : '';
		if (!checkInId) return badRequest('checkInId is required.');

		const result = await voidHostGuestCheckIn({
			guestId,
			checkInId,
			hostAccessToken: session.accessToken,
		});
		return withPrivateCache(jsonResponse(result));
	} catch (error) {
		return errorResponse(error);
	}
};

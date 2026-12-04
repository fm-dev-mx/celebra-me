import type { APIRoute } from 'astro';
import { badRequest, errorResponse, jsonResponse, withPrivateCache } from '@/lib/server/http';
import { sanitize } from '@/lib/rsvp/core/utils';
import {
	requireDashboardMutationAccess,
	requireDashboardSessionFromLocals,
} from '@/lib/server/authorization';
import { requireDashboardRateLimit } from '@/lib/rsvp/core/dashboard-guests-lib';
import { disableDoorAccess, enableDoorAccess, getDoorAccessStatus } from '@/lib/door/door.service';
import { isDoorCheckInAvailable } from '@/lib/door/door-availability';
import { buildDoorPassQrPath } from '@/lib/door/door-pass-qr';

export const GET: APIRoute = async ({ url, locals }) => {
	try {
		const session = requireDashboardSessionFromLocals(locals);
		const eventId = sanitize(url.searchParams.get('eventId'), 120);
		if (!eventId) return badRequest('eventId is required.');
		const status = await getDoorAccessStatus({
			eventId,
			hostAccessToken: session.accessToken,
		});
		const available = await isDoorCheckInAvailable(eventId, session.accessToken);
		return withPrivateCache(jsonResponse({ ...status, available }));
	} catch (error) {
		return errorResponse(error);
	}
};

/** Creates or rotates the door link; the previous link stops working at once. */
export const POST: APIRoute = async ({ request, url, locals, cookies }) => {
	try {
		const session = await requireDashboardMutationAccess(request, cookies, locals);
		await requireDashboardRateLimit(`door-access:${session.userId}`, request);
		const eventId = sanitize(url.searchParams.get('eventId'), 120);
		if (!eventId) return badRequest('eventId is required.');
		const { token, createdAt } = await enableDoorAccess({
			eventId,
			hostAccessToken: session.accessToken,
		});
		const link = `${url.origin}/puerta/${token}`;
		// The QR lets the host pass the link from a computer to the door phone with one scan.
		return withPrivateCache(
			jsonResponse({ url: link, qr: buildDoorPassQrPath(link), createdAt }),
		);
	} catch (error) {
		return errorResponse(error);
	}
};

export const DELETE: APIRoute = async ({ request, url, locals, cookies }) => {
	try {
		const session = await requireDashboardMutationAccess(request, cookies, locals);
		await requireDashboardRateLimit(`door-access:${session.userId}`, request);
		const eventId = sanitize(url.searchParams.get('eventId'), 120);
		if (!eventId) return badRequest('eventId is required.');
		await disableDoorAccess({ eventId, hostAccessToken: session.accessToken });
		return withPrivateCache(jsonResponse({ enabled: false, createdAt: null }));
	} catch (error) {
		return errorResponse(error);
	}
};

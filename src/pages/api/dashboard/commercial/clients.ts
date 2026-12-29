import type { APIRoute } from 'astro';
import { loadClientDetail, loadClientList } from '@/lib/commercial/client-directory.service';
import { parseClientFilter } from '@/lib/commercial/client-view';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse, withPrivateCache } from '@/lib/server/http';
import { loadLeadOrigin } from '@/lib/tracking/lead-origin.server';

const MAX_TEXT = 80;

/** One entry per person: `?cliente=` opens one; otherwise a page of the filtered list. */
export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminRateLimit(request, 'commercial:clients:read');
		await requireAdminStrongSession(request);
		const params = new URL(request.url).searchParams;
		const originFolio = params.get('origen')?.trim().slice(0, MAX_TEXT);
		if (originFolio)
			return withPrivateCache(successResponse(await loadLeadOrigin(originFolio)));
		const reference = params.get('cliente')?.trim().slice(0, MAX_TEXT);
		if (reference) return withPrivateCache(successResponse(await loadClientDetail(reference)));
		const offset = Number(params.get('offset') ?? 0);
		const list = await loadClientList({
			filter: parseClientFilter(params.get('filtro')),
			query: (params.get('q') ?? '').slice(0, MAX_TEXT),
			offset: Number.isInteger(offset) && offset > 0 ? offset : 0,
		});
		return withPrivateCache(successResponse(list));
	} catch (error) {
		return errorResponse(error);
	}
};

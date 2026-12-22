import type { APIRoute } from 'astro';
import { processPendingMetaConversionEvents } from '@/lib/commercial/meta-capi/service';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { errorResponse, successResponse } from '@/lib/server/http';
import { supabaseRestRequest } from '@/lib/server/supabase';
import { ApiError } from '@/lib/rsvp/core/errors';
import { loadMetaDeliveryQueue } from '@/lib/tracking/meta-delivery.server';

interface RequeueRequestBody {
	action?: string;
	eventId?: string;
	reason?: string;
}

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		let body: RequeueRequestBody | null = null;
		try {
			const req = typeof request.clone === 'function' ? request.clone() : request;
			body = (await req.json()) as RequeueRequestBody;
		} catch {
			// No body or parsing failed
		}

		const isRequeue = body?.action === 'requeue' && body?.eventId;

		const session = await requireAdminMutationAccess(
			request,
			cookies,
			isRequeue
				? 'commercial:meta-conversions:requeue'
				: 'commercial:meta-conversions:process',
		);

		if (isRequeue) {
			const eventId = body!.eventId!;
			const reason = body?.reason?.trim();
			if (!reason || reason.length < 3 || reason.length > 500) {
				throw new ApiError(
					400,
					'validation_error',
					'La razón de recuperación es obligatoria.',
				);
			}
			let rows: Array<{ id: string; status: string }>;
			try {
				rows = await supabaseRestRequest<Array<{ id: string; status: string }>>({
					pathWithQuery: 'rpc/recover_meta_conversion_event',
					method: 'POST',
					useServiceRole: true,
					body: {
						p_event_id: eventId,
						p_actor_id: session.userId,
						p_reason: reason,
						p_now: new Date().toISOString(),
					},
				});
			} catch (recoveryError) {
				const message =
					recoveryError instanceof Error ? recoveryError.message : String(recoveryError);
				if (message.includes('no se puede recuperar')) {
					throw new ApiError(
						409,
						'conflict',
						'El estado actual del evento no permite recuperación.',
					);
				}
				throw recoveryError;
			}
			return successResponse({ eventId, status: rows[0]?.status ?? 'pending' });
		}

		const result = await processPendingMetaConversionEvents();

		return successResponse(result);
	} catch (error) {
		return errorResponse(error);
	}
};

export const GET: APIRoute = async ({ request }) => {
	try {
		await requireAdminStrongSession(request);

		return successResponse(await loadMetaDeliveryQueue());
	} catch (error) {
		return errorResponse(error);
	}
};

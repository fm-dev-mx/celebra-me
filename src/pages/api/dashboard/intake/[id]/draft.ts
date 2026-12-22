import type { APIRoute } from 'astro';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { requireAdminRateLimit } from '@/lib/rsvp/security/admin-rate-limit';
import { validateBodyOrRespond } from '@/lib/rsvp/core/validation';
import { errorResponse, jsonResponse } from '@/lib/server/http';
import { ApiError } from '@/lib/rsvp/core/errors';
import {
	getDraft,
	createDraftRevision,
	updateDraftContentByInvitation,
} from '@/lib/intake/services/draft-generation.service';
import { getPublicationPreflight, publishDraft } from '@/lib/intake/services/publishing.service';
import { toInvitationContentDraftDTO } from '@/lib/dashboard/dto/intake-mapper';
import {
	DraftActionSchema,
	UpdateDraftContentSchema,
} from '@/lib/intake/schemas/invitation-content-draft.schema';
import { syncLeadCardsForInvitation } from '@/lib/commercial/lead-card-sync.service';
import { resolveAfterResponseContext, runAfterResponse } from '@/lib/server/platform-request';
import { createRuntimeMutationCommandContext } from '@/lib/server/runtime-mutation-context';

export const GET: APIRoute = async ({ request, params }) => {
	try {
		await requireAdminRateLimit(request, 'intake:draft');
		await requireAdminStrongSession(request);

		const { id } = params;
		if (!id) throw new ApiError(400, 'bad_request', 'Invitation ID is required.');

		const draft = await getDraft(id);

		return jsonResponse({
			draft: draft ? toInvitationContentDraftDTO(draft) : null,
		});
	} catch (error) {
		return errorResponse(error);
	}
};

export const POST: APIRoute = async ({ request, cookies, params, locals }) => {
	try {
		const session = await requireAdminMutationAccess(request, cookies, 'intake:draft');

		const { id } = params;
		if (!id) throw new ApiError(400, 'bad_request', 'Invitation ID is required.');

		const parsed = await validateBodyOrRespond(request, DraftActionSchema);
		if (parsed instanceof Response) return parsed;

		if (parsed.action === 'publish') {
			const preflight = await getPublicationPreflight(id);
			const idempotencyKey = crypto.randomUUID();
			const result = await publishDraft(
				id,
				{
					...preflight,
					idempotencyKey,
				},
				await createRuntimeMutationCommandContext(
					session,
					'legacy_dashboard',
					idempotencyKey,
				),
			);
			runAfterResponse(
				resolveAfterResponseContext(locals),
				() => syncLeadCardsForInvitation(id),
				{ label: 'intake-draft:lead-card' },
			);
			return jsonResponse({
				draft: toInvitationContentDraftDTO(result.draft),
				publishedContent: result.publishedContent,
				outcome: result.outcome,
			});
		}
		const draft = await createDraftRevision(id);
		return jsonResponse({ draft: toInvitationContentDraftDTO(draft) });
	} catch (error) {
		return errorResponse(error);
	}
};

export const PATCH: APIRoute = async ({ request, cookies, params }) => {
	try {
		const session = await requireAdminMutationAccess(request, cookies, 'intake:draft');
		const commandContext = await createRuntimeMutationCommandContext(
			session,
			'legacy_dashboard',
		);

		const { id } = params;
		if (!id) throw new ApiError(400, 'bad_request', 'Invitation ID is required.');

		const parsed = await validateBodyOrRespond(request, UpdateDraftContentSchema);
		if (parsed instanceof Response) return parsed;

		const draft = await updateDraftContentByInvitation(
			id,
			{
				expectedUpdatedAt: parsed.expectedUpdatedAt,
				content: parsed.content as Record<string, unknown>,
			},
			commandContext,
		);

		return jsonResponse({ draft: toInvitationContentDraftDTO(draft) });
	} catch (error) {
		return errorResponse(error);
	}
};

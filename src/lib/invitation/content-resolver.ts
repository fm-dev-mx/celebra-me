import { getRoutableEventEntry, contentDocumentFromEntry } from '@/lib/content/events';
import {
	findPublishedWithAccessBySlugAndEventType,
	type PublicPublishedInvitationContent,
} from '@/lib/intake/repositories/published-invitation-content.repository';
import { isInvitationArchivedBySlug } from '@/lib/intake/repositories/invitation.repository';
import { adaptEvent } from '@/lib/adapters/event';
import type { InvitationViewModel } from '@/lib/adapters/types';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';
import {
	MISSING_INVITATION_ACCESS,
	isInvitationPubliclyDisabled,
	type InvitationAccessState,
} from '@/lib/invitation/access/invitation-access';
import {
	resolveInvitationContentValidity,
	toInvitationTimingProjection,
} from '@/lib/intake/invitation-validity';

export type ContentResolution =
	| {
			source: 'static';
			viewModel: InvitationViewModel;
			/** The bundled entry the view model came from, so the route need not read it again. */
			eventEntry: NonNullable<Awaited<ReturnType<typeof getRoutableEventEntry>>>;
	  }
	| {
			source: 'published';
			invitationId: string;
			viewModel: InvitationViewModel;
			rawContent: Record<string, unknown>;
			version: number;
			access: InvitationAccessState;
	  };

/**
 * A client invitation the administrator disabled, or one past its validity window
 * (event date + 1 year): no content, no event data.
 */
interface UnavailableInvitationResolution {
	source: 'unavailable';
}

export type PublicInvitationResolution = ContentResolution | UnavailableInvitationResolution;

/**
 * Static fallback: the bundled demo with this slug, or null. Only demos render from the
 * bundle; a non-demo bundled entry is blocked because client data must come from the database.
 */
function toStaticDemo(
	entry: Awaited<ReturnType<typeof getRoutableEventEntry>>,
): ContentResolution | null {
	if (!entry || entry.data?.isDemo !== true) return null;
	return {
		source: 'static',
		viewModel: adaptEvent(contentDocumentFromEntry(entry)),
		eventEntry: entry,
	};
}

/**
 * Database errors after which the resolver serves the static fallback instead of failing:
 * no Supabase credentials (CI, local without .env) or Supabase configured but unreachable.
 * Any other error is thrown.
 */
type StaticFallbackReason = 'database-not-configured' | 'database-unreachable';

function staticFallbackReason(error: unknown): StaticFallbackReason | null {
	if (isMissingSupabaseCredentialsError(error)) return 'database-not-configured';
	if (isSupabaseNetworkError(error)) return 'database-unreachable';
	return null;
}

function isMissingInvitationsTableError(error: unknown): boolean {
	return (
		error instanceof Error &&
		error.message.includes("Could not find the table 'public.invitations'")
	);
}

/**
 * Check whether the error indicates that Supabase credentials are missing
 * from the environment (e.g. SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
 * In that case we should skip DB queries and fall back to static content
 * rather than crashing the request.
 */
const CREDENTIAL_ERROR_PREFIXES = [
	'SUPABASE_URL no configurada',
	'SUPABASE_ANON_KEY no configurada',
	'SUPABASE_SERVICE_ROLE_KEY no configurada',
];

function isMissingSupabaseCredentialsError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	return CREDENTIAL_ERROR_PREFIXES.some((prefix) => error.message.startsWith(prefix));
}

/**
 * Check whether the error is a network-level failure when trying to reach
 * the Supabase REST API (connection refused, DNS failure, timeout, etc.).
 * When Supabase is configured but unreachable we should fall through to
 * the static fallback so demos still render.
 */
function isSupabaseNetworkError(error: unknown): boolean {
	if (!(error instanceof Error)) return false;
	// fetch() rejects with TypeError on connection/DNS failures
	if (error instanceof TypeError && error.message === 'fetch failed') return true;
	// AbortSignal.timeout() rejects with AbortError / DOMException
	if (error.name === 'AbortError') return true;
	if (error.message === 'The operation was aborted') return true;
	return false;
}

function logInvalidPublishedContent(input: {
	id: string;
	invitationId: string;
	slug: string;
	eventType: string;
	version: number;
	issues: readonly { path: readonly PropertyKey[]; message: string }[];
}): void {
	console.error('[invitation-content] Invalid published content', {
		publishedContentId: input.id,
		invitationId: input.invitationId,
		slug: input.slug,
		eventType: input.eventType,
		version: input.version,
		issuePaths: input.issues
			.slice(0, 10)
			.map((issue) => `${issue.path.map(String).join('.') || '<root>'}: ${issue.message}`),
	});
}

/**
 * Content for callers that only need renderable content. A disabled or expired
 * invitation resolves to null, so every consumer (location, RSVP, memories identity,
 * social metadata) treats it as missing unless it opts into `resolvePublicInvitation`.
 */
export async function resolveInvitationContent(
	slug: string,
	eventType?: string,
): Promise<ContentResolution | null> {
	const resolution = await resolvePublicInvitation(slug, eventType);
	return resolution && resolution.source !== 'unavailable' ? resolution : null;
}

function resolvePublishedAccess(entry: {
	id: string;
	invitationId: string;
	access: InvitationAccessState | null;
}): InvitationAccessState {
	if (entry.access) return entry.access;
	console.warn('[invitation-content] Missing access state; serving the unpaid preview', {
		publishedContentId: entry.id,
		invitationId: entry.invitationId,
	});
	return MISSING_INVITATION_ACCESS;
}

/**
 * Resolution of one DB-published client invitation row: unavailable when disabled or
 * expired, null when its content fails the schema, otherwise the renderable view model.
 * Shared by the public route and `/api/health/invitations`, so both judge a row alike.
 */
export function resolvePublishedClientEntry(
	publishedEntry: PublicPublishedInvitationContent,
	now = new Date(),
): PublicInvitationResolution | null {
	const access = resolvePublishedAccess(publishedEntry);
	if (
		isInvitationPubliclyDisabled(access) ||
		resolveInvitationContentValidity(
			'client',
			toInvitationTimingProjection(publishedEntry.content),
			now,
		).expired
	) {
		return { source: 'unavailable' };
	}
	const parsedContent = eventContentSchema.safeParse(publishedEntry.content);
	if (!parsedContent.success) {
		logInvalidPublishedContent({
			id: publishedEntry.id,
			invitationId: publishedEntry.invitationId,
			slug: publishedEntry.slug,
			eventType: publishedEntry.eventType,
			version: publishedEntry.version,
			issues: parsedContent.error.issues,
		});
		return null;
	}

	const rawContent = parsedContent.data;
	// Unpaid previews keep their original photos; the page banner is the preview cue.
	const viewModel = adaptEvent({ slug: publishedEntry.slug, content: rawContent });
	return {
		source: 'published',
		invitationId: publishedEntry.invitationId,
		viewModel,
		rawContent,
		version: publishedEntry.version,
		access,
	};
}

/**
 * Public route resolution, including the administrator's access decision and the
 * validity window (event date + 1 year) for DB-published client invitations. Static
 * demos are always reachable.
 */
export async function resolvePublicInvitation(
	slug: string,
	eventType?: string,
): Promise<PublicInvitationResolution | null> {
	// A bundled demo has no client row to consult (the DB read below ignores demo rows), so it
	// skips that read. Its only query is the archive check: an archived invitation that shares
	// the slug must still answer 404. A bundled demo wins over a client row with the same slug and
	// event type; every bundled demo slug starts with `demo-`, so a client slug must not.
	const staticDemo = toStaticDemo(await getRoutableEventEntry(slug, eventType));
	if (staticDemo) return (await isArchivedSlug(slug)) ? null : staticDemo;

	// DB-published content first — this is the source of truth for real invitations.
	// If Supabase credentials are not configured (CI, local without .env), skip DB
	// and fall through to the static fallback so demos still render.
	if (eventType) {
		try {
			const publishedEntry = await findPublishedWithAccessBySlugAndEventType(slug, eventType);
			if (publishedEntry && publishedEntry.isDemo !== true) {
				return resolvePublishedClientEntry(publishedEntry);
			}
		} catch (error) {
			if (!staticFallbackReason(error)) throw error;
		}
	}

	return null;
}

/** Archive lookup for a static demo; a missing database or table means nothing is archived. */
async function isArchivedSlug(slug: string): Promise<boolean> {
	try {
		return await isInvitationArchivedBySlug(slug);
	} catch (error) {
		if (!staticFallbackReason(error) && !isMissingInvitationsTableError(error)) throw error;
		return false;
	}
}

import { ApiError } from '@/lib/rsvp/core/errors';
import { isQaInvitationSlug } from '@/lib/invitation/qa-invitations';
import type { MemoriesSpaceRecord } from '@/lib/memories/contract/catalog';

/**
 * Server-side fence for agent QA tooling (`.agent/rules/database.md`, Agent boundary).
 *
 * Agents may write only to the QA invitation (`QA_INVITATIONS`) and only through guest flows that
 * need no password: guest-link RSVP, door check-in and undo through the door link, and the
 * memories space. Every request the QA tooling sends carries `QA_AGENT_HEADER`. A tagged request is
 * rejected when it reaches a sign-in, dashboard or admin path, when it writes outside the guest
 * routes below, or when the event it resolves to is not a QA event or the guest is not `is_test`.
 *
 * The header is a self-imposed fence for honest tooling, not an authentication mechanism: requests
 * without it keep their normal behaviour.
 */
export const QA_AGENT_HEADER = 'x-celebra-qa-agent';

const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Paths a tagged request may never reach, whatever the method: sign-in, dashboard and admin. */
const OWNER_ONLY_PATH = /^\/(?:login|dashboard|admin|api\/dashboard|api\/auth|api\/admin)(?:\/|$)/;

/** Guest write routes a tagged request may use; each handler still checks its event and guest. */
const GUEST_WRITE_ROUTES: readonly RegExp[] = [
	/^\/api\/invitacion\/[^/]+\/rsvp$/,
	/^\/api\/puerta\/(?:check-in|undo)$/,
	/^\/api\/memories\/(?<slug>[^/]+)\/(?:session|session\/recovery-code|items|items\/[^/]+|items\/[^/]+\/thumbnail)$/,
];

function safeDecode(value: string): string | null {
	try {
		return decodeURIComponent(value);
	} catch {
		return null;
	}
}

export function isQaAgentRequest(request: Request): boolean {
	return (request.headers.get(QA_AGENT_HEADER) ?? '').trim() !== '';
}

export type QaAgentRouteDecision = 'allow' | 'forbid';

/**
 * Route-level decision for a tagged request. Reads pass unless they reach an owner-only path;
 * writes pass only on a guest write route, and a memories write only on a QA space slug.
 */
export function decideQaAgentRoute(method: string, pathname: string): QaAgentRouteDecision {
	const path = pathname.replace(/\/+$/, '') || '/';
	if (OWNER_ONLY_PATH.test(path)) return 'forbid';
	if (READ_METHODS.has(method.toUpperCase())) return 'allow';
	for (const route of GUEST_WRITE_ROUTES) {
		const match = route.exec(path);
		if (!match) continue;
		const slug = match.groups?.slug;
		if (slug !== undefined && !isQaInvitationSlug(safeDecode(slug))) return 'forbid';
		return 'allow';
	}
	return 'forbid';
}

export function qaAgentForbiddenError(): ApiError {
	return new ApiError(
		403,
		'forbidden',
		'Las solicitudes de agentes de QA solo pueden operar en la invitación de prueba.',
	);
}

/** Middleware hook: true when a tagged request must be rejected before any handler runs. */
export function isQaAgentRequestForbidden(request: Request, pathname: string): boolean {
	return isQaAgentRequest(request) && decideQaAgentRoute(request.method, pathname) === 'forbid';
}

export interface QaAgentWriteTarget {
	/** Slug of the event the handler resolved (never the one the client sent). */
	eventSlug: string | null | undefined;
	/** The guest the write touches, or `null` for flows without a guest row (memories). */
	guest: { isTest?: boolean } | null;
}

/**
 * Handler hook: a tagged request may touch only a QA event and, when a guest is involved, only an
 * `is_test` guest. Untagged requests pass unchanged.
 */
export function assertQaAgentWriteTarget(request: Request, target: QaAgentWriteTarget): void {
	if (!isQaAgentRequest(request)) return;
	if (!isQaInvitationSlug(target.eventSlug)) throw qaAgentForbiddenError();
	if (target.guest !== null && target.guest.isTest !== true) throw qaAgentForbiddenError();
}

/** Memories: the space must belong to a QA event; memories sessions have no guest row. */
export function assertQaAgentMemorySpace(
	request: Request,
	space: Pick<MemoriesSpaceRecord, 'eventSlug'>,
): void {
	assertQaAgentWriteTarget(request, { eventSlug: space.eventSlug, guest: null });
}

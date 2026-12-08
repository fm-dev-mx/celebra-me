import type { DoorEvent } from '@/lib/door/door.types';
import { findCheckInRow } from '@/lib/door/door.repository';
import { findEventByIdService } from '@/lib/rsvp/repositories/event.repository';
import { findGuestById, findGuestByInviteIdPublic } from '@/lib/rsvp/repositories/guest.repository';
import {
	assertQaAgentWriteTarget,
	isQaAgentRequest,
	qaAgentForbiddenError,
} from '@/lib/server/qa-agent-guard';

/**
 * Handler checks of the QA agent fence (`qa-agent-guard.ts`). Each resolves the event and guest from
 * the database, never from the request body, and does nothing for untagged requests.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_A_TEST_GUEST = { isTest: false } as const;

/** Guest-link RSVP: the invite must belong to a QA event and to an `is_test` guest. */
export async function assertQaAgentInviteWrite(request: Request, inviteId: string): Promise<void> {
	if (!isQaAgentRequest(request)) return;
	const guest = await findGuestByInviteIdPublic(inviteId);
	const event = guest ? await findEventByIdService(guest.eventId) : null;
	assertQaAgentWriteTarget(request, { eventSlug: event?.slug, guest: guest ?? NOT_A_TEST_GUEST });
}

/** Door check-in: the door must be a QA event and the guest one of its `is_test` guests. */
export async function assertQaAgentDoorCheckIn(
	request: Request,
	door: DoorEvent,
	inviteId: string,
): Promise<void> {
	if (!isQaAgentRequest(request)) return;
	const guest = await findGuestByInviteIdPublic(inviteId);
	if (guest && guest.eventId !== door.eventId) throw qaAgentForbiddenError();
	assertQaAgentWriteTarget(request, { eventSlug: door.slug, guest: guest ?? NOT_A_TEST_GUEST });
}

/** Door undo: the entry must belong to an `is_test` guest of a QA door. */
export async function assertQaAgentDoorUndo(
	request: Request,
	door: DoorEvent,
	checkInId: string,
): Promise<void> {
	if (!isQaAgentRequest(request)) return;
	if (!UUID_PATTERN.test(checkInId)) throw qaAgentForbiddenError();
	const row = await findCheckInRow(door.eventId, checkInId);
	const guest = row ? await findGuestById(row.guest_invitation_id) : null;
	if (guest && guest.eventId !== door.eventId) throw qaAgentForbiddenError();
	assertQaAgentWriteTarget(request, { eventSlug: door.slug, guest: guest ?? NOT_A_TEST_GUEST });
}

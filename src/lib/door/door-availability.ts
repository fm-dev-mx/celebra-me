import { resolveInvitationContent } from '@/lib/invitation/content-resolver';
import { findEventById } from '@/lib/rsvp/repositories/event.repository';

/**
 * Door check-in is offered only for invitations whose passes print the door QR
 * (`rsvp.personalizedAccess.presentationOptions.checkInQr`). Without published content it is off.
 */
export async function isDoorCheckInAvailable(
	eventId: string,
	hostAccessToken: string,
): Promise<boolean> {
	const event = await findEventById(eventId, hostAccessToken);
	if (!event) return false;
	const content = await resolveInvitationContent(event.slug, event.eventType).catch(() => null);
	return content?.viewModel.sections.rsvp?.personalizedAccess?.checkInQr === true;
}

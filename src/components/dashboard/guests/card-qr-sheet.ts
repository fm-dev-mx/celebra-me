import { getGuestInviteUrl } from '@/components/dashboard/guests/guest-presenter';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import { buildDoorPassQrPath, type DoorPassQr } from '@/lib/door/door-pass-qr';

/** One cut-out per invitation: the guest's name, their QR and the same address in writing. */
export interface CardQr {
	inviteId: string;
	fullName: string;
	/** Address as printed, without the protocol: what someone types when the QR does not read. */
	address: string;
	qr: DoorPassQr;
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

/**
 * QR cut-outs for printed invitations, by name; test guests stay out like in every total. Each QR
 * carries the guest's own link, the one shared by WhatsApp: a phone camera opens their pass to
 * confirm, and the door scanner reads it as that guest (`doorLookupQuery`).
 */
export function buildCardQrSheet(
	guests: readonly DashboardGuestItem[],
	inviteBaseUrl: string,
): CardQr[] {
	return guests
		.filter((guest) => !guest.isTest)
		.map((guest) => {
			const url = getGuestInviteUrl(guest, inviteBaseUrl);
			return {
				inviteId: guest.inviteId,
				fullName: guest.fullName.trim(),
				address: url.replace(/^https?:\/\//, ''),
				qr: buildDoorPassQrPath(url),
			};
		})
		.sort(
			(a, b) =>
				collator.compare(a.fullName, b.fullName) || a.inviteId.localeCompare(b.inviteId),
		);
}

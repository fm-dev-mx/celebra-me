import { CLIENT_INVITATION_DEFINITIONS } from '../../scripts/provision/invitations/client-registry.generated.ts';
import type {
	InvitationDefinition,
	UploadedAssetMap,
} from '../../scripts/provision/invitations/invitation-definition.ts';

/**
 * Invitations sold before the entry QR became part of every new one. Their published pass must not
 * change, so this list only shrinks: never add a slug to make a new definition pass.
 */
const SOLD_WITHOUT_ENTRY_QR = [
	'adriana-e-israel',
	'andrea',
	'camila-beltran',
	'daniela-y-david',
	'maripau-charles',
	'valeria-hernandez',
	'yireh-ana',
];

function hasEntryQr(definition: InvitationDefinition): boolean {
	const content = definition.buildPublishedContent({} as UploadedAssetMap) as {
		rsvp?: { personalizedAccess?: { presentationOptions?: { checkInQr?: boolean } } };
	};
	return content.rsvp?.personalizedAccess?.presentationOptions?.checkInQr === true;
}

const withoutEntryQr = CLIENT_INVITATION_DEFINITIONS.filter(
	(definition) => !hasEntryQr(definition),
).map((definition) => definition.slug);

describe('entry QR in new invitations', () => {
	it('ships every invitation with the entry QR, except the ones sold before it', () => {
		// A new slug here needs `personalizedAccess.presentationOptions.checkInQr: true`.
		expect(withoutEntryQr.filter((slug) => !SOLD_WITHOUT_ENTRY_QR.includes(slug))).toEqual([]);
	});

	it('drops an invitation from the list once it carries the QR or leaves the repository', () => {
		expect(SOLD_WITHOUT_ENTRY_QR.filter((slug) => !withoutEntryQr.includes(slug))).toEqual([]);
	});
});

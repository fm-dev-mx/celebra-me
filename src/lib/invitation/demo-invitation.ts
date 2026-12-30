import type {
	DemoShowroomItem,
	DemoShowroomThumbnail,
} from '@/interfaces/ui/sections/demo-showroom.interface';
import type { DemoEntryId } from '@/lib/invitation/demo-entry-catalog';
import type { EventType } from '@/lib/theme/theme-contract';

/** A showroom image of the demo itself; the asset slug is always the demo slug. */
type DemoInvitationThumbnail = Omit<DemoShowroomThumbnail, 'assetSlug'>;

/** Showroom card fields a demo declares; slug, route and public slug are derived. */
type DemoShowroomCard = Omit<
	DemoShowroomItem,
	'eventType' | 'publicSlug' | 'slug' | 'href' | 'thumbnail' | 'selectorThumbnail'
> & {
	thumbnail: DemoInvitationThumbnail;
	selectorThumbnail?: DemoInvitationThumbnail;
};

/**
 * A demo invitation folder, `src/invitations/demos/<slug>/`:
 * - `invitation.ts`: this document (slug, event type, showroom card);
 * - `content.json`: the event content the `event-demos` collection loads;
 * - `assets.ts` + `assets/`: the image manifest and its files;
 * - `profile.scss` (optional): the token-only visual profile named by `visualProfileId`.
 */
export interface DemoInvitationDocument {
	slug: string;
	eventType: EventType;
	/** Optional short public route, distinct from the internal demo asset identity. */
	routeSlug?: string;
	/**
	 * Photographs of the two sales panels. With them the gallery panel stands after the gallery and
	 * every gallery photo stays; without them it takes the place of the last gallery photo.
	 */
	conversionPhotos?: {
		gallery: DemoInvitationThumbnail;
		closing: DemoInvitationThumbnail;
	};
	/** Openings the visitor can try in this demo, its own first; absent, the demo offers none. */
	entries?: readonly DemoEntryId[];
	/** Envelope fields an opening says differently in this demo, such as the cover lines. */
	entryContent?: Partial<Record<DemoEntryId, Record<string, unknown>>>;
	/**
	 * The invented celebrant. A visitor who typed a name on a sales page sees it in place of each of
	 * `forms`, the longest first. `unnamedClips` says from and to which second the clip of an opening
	 * shows no name; an opening left out rests on its still. Leave 0.03 s after the first clean frame
	 * and about 0.25 s before the name, or its initials, come back: a browser may
	 * start a hair early and stop late.
	 */
	sampleName?: {
		forms: readonly [string, ...string[]];
		unnamedClips?: Partial<Record<DemoEntryId, readonly [from: number, to: number]>>;
	};
	/** Optional alt text for the generated social preview when it differs from the showroom card. */
	ogImageAlt?: string;
	showroom: DemoShowroomCard;
}

export function defineDemoInvitation<const T extends DemoInvitationDocument>(document: T): T {
	return document;
}

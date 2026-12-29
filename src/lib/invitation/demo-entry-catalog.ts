import type { InvitationContentDocument } from '@/lib/content/events';
import type { EnvelopeRevealVariant } from '@/lib/schemas/content/envelope.schema';

/** The ways an invitation can open that a visitor may try inside a demo (`?entrada=<id>`). */
export const DEMO_ENTRY_IDS = [
	'carta',
	'cuento',
	'directo',
	'estuche',
	'foto',
	'hilo',
	'pista',
	'revista',
	'rosas',
	'velo',
] as const;
export type DemoEntryId = (typeof DEMO_ENTRY_IDS)[number];

interface DemoEntryRecipe {
	name: string;
	/** Absent, the invitation shows at once, with nothing to open. */
	revealVariant?: EnvelopeRevealVariant;
	/** Envelope fields this opening needs and the demo's own opening may not carry. */
	envelope?: Record<string, unknown>;
	/** Demo whose images `envelope` names, when the opening is a set of pictures of another demo. */
	assetSlug?: string;
}

const TAP_TO_OPEN = 'Toque para abrir la invitación';

export const DEMO_ENTRY_CATALOG: Record<DemoEntryId, DemoEntryRecipe> = {
	carta: { name: 'Carta celestial', revealVariant: 'celestial-letter' },
	cuento: { name: 'Cuento', revealVariant: 'storybook-butterflies' },
	directo: { name: 'Directo a la invitación' },
	estuche: {
		name: 'Estuche de joyas',
		revealVariant: 'jewel-case',
		envelope: {
			jewelCase: {
				scene: { type: 'internal', key: 'jewelCaseScene' },
				lid: { type: 'internal', key: 'jewelCaseLid' },
				lidInside: { type: 'internal', key: 'jewelCaseLidInside' },
			},
		},
		assetSlug: 'demo-xv-joyero',
	},
	foto: { name: 'Sobre con foto', revealVariant: 'night-envelope' },
	hilo: { name: 'Hilo de plata', revealVariant: 'silver-thread' },
	pista: { name: 'Pista de baile', revealVariant: 'disco-night' },
	revista: { name: 'Portada de revista', revealVariant: 'editorial-cover' },
	rosas: {
		name: 'Sobre con rosas',
		revealVariant: 'filmed-letter',
		envelope: {
			microcopy: 'Toque el sello',
			guestLabel: 'Para',
			reducedMotionLetter: true,
			openingVideo: {
				webm: '/videos/demo-xv-enchanted-rose/opening.webm',
				mp4: '/videos/demo-xv-enchanted-rose/opening.mp4',
				poster: '/videos/demo-xv-enchanted-rose/opening-closed.webp',
				lastFrame: '/videos/demo-xv-enchanted-rose/opening-letter.webp',
				wide: {
					webm: '/videos/demo-xv-enchanted-rose/opening-wide.webm',
					mp4: '/videos/demo-xv-enchanted-rose/opening-wide.mp4',
					poster: '/videos/demo-xv-enchanted-rose/opening-wide-closed.webp',
					lastFrame: '/videos/demo-xv-enchanted-rose/opening-wide-letter.webp',
				},
			},
		},
	},
	velo: { name: 'Velo al viento', revealVariant: 'veil' },
};

/** What belongs to the demo's own opening: left in place it would cover or contradict another. */
const OWN_OPENING_FIELDS = [
	'backdropImage',
	'coverExperience',
	'coverOrnament',
	'guestLabel',
	'guestPlacement',
	'jewelCase',
	'microcopy',
	'openingVideo',
	'reducedMotionLetter',
	'spreadOrnaments',
	'tooltipText',
	'veil',
] as const;

/** Another opening, with what it says differently in this demo. */
export interface DemoEntryChoice {
	id: DemoEntryId;
	envelope?: Record<string, unknown>;
}

/** The same demo (names, date, photographs, colours) behind another opening. */
export function applyDemoEntry(
	document: InvitationContentDocument,
	entry: DemoEntryChoice,
): InvitationContentDocument {
	const recipe = DEMO_ENTRY_CATALOG[entry.id];
	const envelope = { ...(document.content.envelope as Record<string, unknown> | undefined) };
	for (const field of OWN_OPENING_FIELDS) delete envelope[field];

	return {
		...document,
		openingAssetSlug: recipe.assetSlug,
		content: {
			...document.content,
			envelope: {
				...envelope,
				microcopy: TAP_TO_OPEN,
				...recipe.envelope,
				...entry.envelope,
				disabled: !recipe.revealVariant,
				revealVariant: recipe.revealVariant,
			},
		},
	};
}

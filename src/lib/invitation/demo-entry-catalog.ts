import type { InvitationContentDocument } from '@/lib/content/events';
import type {
	EnvelopeOpeningVideo,
	EnvelopeRevealVariant,
} from '@/lib/schemas/content/envelope.schema';

/** The ways an invitation can open that a visitor may try inside a demo (`?entrada=<id>`). */
export const DEMO_ENTRY_IDS = [
	'carta',
	'estuche',
	'hilo',
	'pista',
	'puerta',
	'revista',
	'velo',
] as const;
export type DemoEntryId = (typeof DEMO_ENTRY_IDS)[number];

interface DemoEntryRecipe {
	name: string;
	/** The name in one word, for its tab in the showcase. */
	label: string;
	/** What the visitor will see happen, in one line. */
	description: string;
	revealVariant: EnvelopeRevealVariant;
	/** Name of the film this opening plays; every demo that offers it has its own cut. */
	film?: 'opening' | 'ball' | 'door';
	/** Envelope fields this opening needs and the demo's own opening may not carry. */
	envelope?: Record<string, unknown>;
}

const TAP_TO_OPEN = 'Toque para abrir la invitación';

export const DEMO_ENTRY_CATALOG: Record<DemoEntryId, DemoEntryRecipe> = {
	carta: {
		name: 'Carta lacrada',
		label: 'Carta',
		description: 'Se rompe el sello y la carta sale entre pétalos',
		revealVariant: 'filmed-letter',
		film: 'opening',
		envelope: { microcopy: 'Toque el sello', guestLabel: 'Para', reducedMotionLetter: true },
	},
	estuche: {
		name: 'Estuche de joyas',
		label: 'Estuche',
		description: 'Se levanta la tapa y aparece la corona',
		revealVariant: 'jewel-case',
		envelope: {
			jewelCase: {
				scene: { type: 'internal', key: 'jewelCaseScene' },
				lid: { type: 'internal', key: 'jewelCaseLid' },
				lidInside: { type: 'internal', key: 'jewelCaseLidInside' },
			},
		},
	},
	hilo: {
		name: 'Hilo de plata',
		label: 'Hilo',
		description: 'Un hilo escribe sus iniciales y corre hasta la portada',
		revealVariant: 'silver-thread',
	},
	pista: {
		name: 'Bola de espejos',
		label: 'Bola',
		description: 'Gira y llena de luz el salón',
		revealVariant: 'mirror-ball',
		film: 'ball',
	},
	puerta: {
		name: 'Puerta de la capilla',
		label: 'Puerta',
		description: 'Se abre la puerta y se entra hasta la portada',
		revealVariant: 'chapel-door',
		film: 'door',
		envelope: { microcopy: 'Toque la puerta' },
	},
	revista: {
		name: 'Portada de revista',
		label: 'Revista',
		description: 'Su foto es la portada y la hoja se dobla',
		revealVariant: 'editorial-cover',
		envelope: { coverExperience: 'collector' },
	},
	velo: {
		name: 'Velo al viento',
		label: 'Velo',
		description: 'El velo se levanta y descubre la invitación',
		revealVariant: 'veil',
	},
};

/** The two cuts of a demo's film and their stills, as `public/videos/<slug>/` names them. */
export function buildDemoFilm(
	slug: string,
	film: 'opening' | 'ball' | 'door',
): EnvelopeOpeningVideo {
	const cut = (name: string) => ({
		webm: `/videos/${slug}/${name}.webm`,
		mp4: `/videos/${slug}/${name}.mp4`,
		poster: `/videos/${slug}/${name}-closed.webp`,
		// Only a letter ends on a sheet the page shows by itself.
		...(film === 'opening' && { lastFrame: `/videos/${slug}/${name}-letter.webp` }),
	});
	return { ...cut(film), wide: cut(`${film}-wide`) };
}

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
		content: {
			...document.content,
			envelope: {
				...envelope,
				microcopy: TAP_TO_OPEN,
				...(recipe.film ? { openingVideo: buildDemoFilm(document.slug, recipe.film) } : {}),
				...recipe.envelope,
				...entry.envelope,
				disabled: false,
				revealVariant: recipe.revealVariant,
			},
		},
	};
}

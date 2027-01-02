import { z } from 'zod';
import { AssetSchema, ColorTokenSchema } from '@/lib/schemas/content/shared.schema';
import { ENVELOPE_SEAL_COLORS } from '@/lib/invitation/reveal-card';
import { THEME_PRESETS } from '@/lib/theme/theme-contract';

export const envelopeRevealVariantSchema = z.enum([
	'celestial-blue',
	'celestial-letter',
	'chapel-door',
	'disco-night',
	'editorial-cover',
	'filmed-letter',
	'ivory-medallion',
	'jewel-case',
	'mirror-ball',
	'night-envelope',
	'pocket-fold',
	'satin-filigree',
	'seaside-lineart',
	'silver-thread',
	'storybook-lanterns',
	'storybook-butterflies',
	'tied-ribbons',
	'veil',
]);
export type EnvelopeRevealVariant = z.infer<typeof envelopeRevealVariantSchema>;

/** Editorial cover experience: 'collector' adds the drag-to-open bending magazine. */
const editorialCoverExperienceSchema = z.enum(['standard', 'collector']);
export type EditorialCoverExperience = z.infer<typeof editorialCoverExperienceSchema>;

const openingCutFields = {
	webm: z.string().startsWith('/'),
	mp4: z.string().startsWith('/').optional(),
	poster: z.string().startsWith('/'),
	// The finished letter or tied ribbons as a still, for reduced motion and for a film that cannot play.
	lastFrame: z.string().startsWith('/').optional(),
};

/**
 * A pre-rendered opening clip served from `public/`; the poster is its first frame. The
 * `filmed-letter`, `mirror-ball`, `chapel-door` and `tied-ribbons` reveals also take a second cut
 * for wide screens.
 */
export const envelopeOpeningVideoSchema = z
	.object({ ...openingCutFields, wide: z.object(openingCutFields).strict().optional() })
	.strict();
export type EnvelopeOpeningVideo = z.infer<typeof envelopeOpeningVideoSchema>;

/** A point of the cover photograph, as fractions of its width and height. */
const photoPointSchema = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);

/** The part of the bride's veil that keeps waving after the opening: still at `head`, free at `tail`. */
const veilRippleSchema = z
	.object({
		head: photoPointSchema,
		tail: photoPointSchema,
		outline: z.array(photoPointSchema).min(3).max(16),
	})
	.strict();

/**
 * Geometry of the `veil` opening over the hero photographs (phone and, with `Wide`, desktop):
 * where the sun stands and which part of the photograph waves. The opening works without it.
 */
export const envelopeVeilSchema = z
	.object({
		sun: photoPointSchema.optional(),
		sunWide: photoPointSchema.optional(),
		ripple: veilRippleSchema.optional(),
		rippleWide: veilRippleSchema.optional(),
	})
	.strict();
export type EnvelopeVeil = z.infer<typeof envelopeVeilSchema>;

export const envelopeSchema = z
	.object({
		disabled: z.boolean().optional().default(false),
		variant: z.enum(THEME_PRESETS).optional(),
		sealStyle: z.enum(['wax', 'ribbon', 'flower', 'monogram']).default('wax'),
		sealIcon: z
			.enum([
				'boot',
				'heart',
				'monogram',
				'wax-monogram',
				'wax-organic',
				'wax-medallion',
				'flower',
				'shell',
				'sunburst',
				'special-edition',
			])
			.optional(),
		sealInitials: z.string().max(4).optional(),
		sealColor: z.enum(ENVELOPE_SEAL_COLORS).optional(),
		sealVariant: z.enum(['wax-organic', 'wax-medallion', 'premium-rose']).optional(),
		sealImage: AssetSchema.optional(),
		backdropImage: AssetSchema.optional(),
		// The three pictures of the `jewel-case` opening: the open case, the lid and its inside.
		jewelCase: z
			.object({ scene: AssetSchema, lid: AssetSchema, lidInside: AssetSchema })
			.strict()
			.optional(),
		veil: envelopeVeilSchema.optional(),
		// A pre-rendered opening clip played behind the live envelope; the poster is its first frame.
		openingVideo: envelopeOpeningVideoSchema.optional(),
		cardLabel: z.string().trim().max(60).optional(),
		envelopeName: z.string().trim().max(200).optional(),
		cardName: z.string().trim().max(200).optional(),
		cardSecondaryName: z.string().trim().max(200).optional(),
		cardTagline: z.string().trim().max(120).optional(),
		guestLabel: z.string().trim().max(80).optional(),
		guestNameFallback: z.string().trim().max(200).optional(),
		guestPlacement: z.enum(['inside-envelope', 'outside-envelope']).optional(),
		microcopy: z.string().default('Toca para abrir mi invitación'),
		documentLabel: z.string().optional(),
		stampText: z.string().optional(),
		stampYear: z.string().optional(),
		tooltipText: z.string().optional(),
		teaserDetails: z.string().trim().max(500).optional(),
		// With reduced motion the opening is skipped; true still shows the card, still and held,
		// before the page, so the guest never lands on the hero without seeing it.
		reducedMotionLetter: z.boolean().optional(),
		closedPalette: z
			.object({
				primary: ColorTokenSchema.optional(),
				accent: ColorTokenSchema.optional(),
				background: ColorTokenSchema.optional(),
			})
			.optional(),
		revealVariant: envelopeRevealVariantSchema.optional(),
		coverEdition: z.string().optional(),
		// Collector rail label printed before coverEdition ("NÚM." when omitted); an empty string
		// prints the edition alone, e.g. "3 años".
		coverEditionLabel: z.string().trim().max(16).optional(),
		coverVolume: z.string().optional(),
		coverIssue: z.string().optional(),
		// Editorial cover: one or two short cover lines; the reveal keeps its defaults when omitted.
		coverLines: z.array(z.string().trim().min(1).max(60)).min(1).max(2).optional(),
		// Collector edition: a short handwritten note on the inside front cover, addressed to the
		// guest when the link carries one; no note is printed when omitted.
		coverNote: z.string().trim().min(1).max(180).optional(),
		coverExperience: editorialCoverExperienceSchema.optional(),
		// Collector edition cutouts: one on the printed cover face, up to two on the first inner
		// page. Transparent images in token-sized contained boxes; absent, nothing renders.
		coverOrnament: AssetSchema.optional(),
		spreadOrnaments: z.array(AssetSchema).min(1).max(2).optional(),
	})
	.loose() // Preserva campos desconocidos del envelope (defensivo para datos DB legacy)
	.optional();

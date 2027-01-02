import { z } from 'zod';
import { AssetSchema, focalPointSchema } from '@/lib/schemas/content/shared.schema';
import {
	GALLERY_LAYOUT_ROLES,
	GALLERY_MOBILE_BROWSE_MODES,
	GALLERY_PAIRED_ARRANGEMENTS,
	GALLERY_PRESENTATIONS,
	assertSupportedGalleryPresentation,
} from '@/lib/invitation/gallery-presentation';
import { GALLERY_VARIANTS } from '@/lib/invitation/section-variants';

interface GalleryItemRefinement {
	caption?: string;
	aspectRatio?: string;
}

function validateAlbumAssemble(
	items: readonly GalleryItemRefinement[],
	context: z.RefinementCtx,
): void {
	if (items.length >= 3 && items.length <= 8) return;
	context.addIssue({
		code: 'custom',
		path: ['items'],
		message: 'gallery.variant=album-assemble requires three to eight gallery items',
	});
}

function validateNarrativeStack(
	items: readonly GalleryItemRefinement[],
	context: z.RefinementCtx,
): void {
	if (items.length === 0) {
		context.addIssue({
			code: 'custom',
			path: ['items'],
			message: 'narrative-stack requires at least one photograph',
		});
	}
	items.forEach((item, index) => {
		if (!item.caption?.trim()) {
			context.addIssue({
				code: 'custom',
				path: ['items', index, 'caption'],
				message: 'narrative-stack requires a caption for every photograph',
			});
		}
		if (item.aspectRatio !== undefined) {
			context.addIssue({
				code: 'custom',
				path: ['items', index, 'aspectRatio'],
				message:
					'narrative-stack preserves the complete photograph without aspect-ratio cropping',
			});
		}
	});
}

/** Variants whose layout needs at least three photos. */
const MIN_THREE_ITEM_VARIANTS: ReadonlySet<string> = new Set([
	'mirrored-mosaic',
	'feature-stack',
	'rising-stack',
	'pinned-track',
]);

function validatePairedFeatureBand(
	items: readonly { layoutRole?: string }[],
	context: z.RefinementCtx,
): void {
	const hasFeatureRole = items.some((item) => item.layoutRole === 'feature');
	if (!hasFeatureRole) {
		context.addIssue({
			code: 'custom',
			path: ['items'],
			message:
				'gallery.variant=paired-feature-band requires at least one item with layoutRole=feature',
		});
	}
	if (items.length < 3) {
		context.addIssue({
			code: 'custom',
			path: ['items'],
			message: 'gallery.variant=paired-feature-band requires at least three gallery items',
		});
	}
}

export const gallerySchema = z
	.object({
		eyebrow: z.string().max(200).default('Galería'),
		title: z.string().default('Galería'),
		subtitle: z.string().optional(),
		variant: z.enum(GALLERY_VARIANTS),
		presentation: z.enum(GALLERY_PRESENTATIONS).optional(),
		variantOptions: z
			.object({
				mobileBrowse: z.enum(GALLERY_MOBILE_BROWSE_MODES).optional(),
				arrangement: z.enum(GALLERY_PAIRED_ARRANGEMENTS).optional(),
			})
			.strict()
			.optional(),
		items: z.array(
			z.object({
				key: z.string().min(1).max(120).optional(),
				layoutRole: z.enum(GALLERY_LAYOUT_ROLES).optional(),
				aspectRatio: z.string().min(1).max(32).optional(),
				image: AssetSchema,
				// Its own frame of the same scene for phones held upright, in the grid and enlarged.
				imageMobile: AssetSchema.optional(),
				alt: z.string().min(1).max(500).optional(),
				caption: z.string().optional(),
				focalPoint: focalPointSchema.optional(),
				focalPointMobile: focalPointSchema.optional(),
				focalPointTablet: focalPointSchema.optional(),
				focalPointDesktop: focalPointSchema.optional(),
			}),
		),
	})
	.strict()
	.superRefine((gallery, context) => {
		if (gallery.variant === 'paired-portraits' && gallery.items.length !== 2) {
			context.addIssue({
				code: 'custom',
				path: ['items'],
				message: 'paired-portraits requires exactly two photographs',
			});
		}
		if (gallery.variant === 'narrative-stack') {
			validateNarrativeStack(gallery.items, context);
		}
		if (
			gallery.variant !== 'magazine-spread' &&
			gallery.variantOptions?.mobileBrowse !== undefined
		) {
			context.addIssue({
				code: 'custom',
				path: ['variantOptions', 'mobileBrowse'],
				message: 'gallery.variantOptions.mobileBrowse is only valid for magazine-spread',
			});
		}
		if (
			gallery.variant !== 'paired-portraits' &&
			gallery.variantOptions?.arrangement !== undefined
		) {
			context.addIssue({
				code: 'custom',
				path: ['variantOptions', 'arrangement'],
				message: 'gallery.variantOptions.arrangement is only valid for paired-portraits',
			});
		}
		try {
			assertSupportedGalleryPresentation(gallery.presentation, gallery.items);
		} catch (error) {
			context.addIssue({
				code: 'custom',
				path: ['presentation'],
				message:
					error instanceof Error
						? error.message
						: 'Presentación de galería no compatible.',
			});
		}

		if (gallery.variant === 'single-keepsake' && gallery.items.length !== 1) {
			context.addIssue({
				code: 'custom',
				path: ['items'],
				message: 'gallery.variant=single-keepsake requires exactly one gallery item',
			});
		}

		// Two film strips of four prints each.
		if (gallery.variant === 'photo-booth' && gallery.items.length !== 8) {
			context.addIssue({
				code: 'custom',
				path: ['items'],
				message: 'gallery.variant=photo-booth requires exactly eight gallery items',
			});
		}

		if (MIN_THREE_ITEM_VARIANTS.has(gallery.variant) && gallery.items.length < 3) {
			context.addIssue({
				code: 'custom',
				path: ['items'],
				message: `gallery.variant=${gallery.variant} requires at least three gallery items`,
			});
		}

		if (gallery.variant === 'album-assemble') {
			validateAlbumAssemble(gallery.items, context);
		}

		if (gallery.variant === 'paired-feature-band') {
			validatePairedFeatureBand(gallery.items, context);
		}
	})
	.optional();

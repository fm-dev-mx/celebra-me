import { ImageDeliverySchema } from '@/lib/assets/image-delivery';
import { z } from 'zod';
import { ALL_ASSET_KEYS } from '@/lib/assets/asset-keys';
import {
	COUNTDOWN_CALENDAR_MARKS,
	COUNTDOWN_DAY_UNITS,
	COUNTDOWN_UNITS,
} from '@/lib/invitation/countdown-presentation';
import {
	EVENT_TYPES,
	INVITATION_RENDER_SECTION_KEYS,
	THEME_MOTION_MODES,
	THEME_PRESETS,
} from '@/lib/theme/theme-contract';
import { COLOR_TOKENS } from '@/lib/theme/color-tokens';
import { UUID_PATTERN } from '@/lib/intake/constants';
import { invitationCompositionSchema } from '@/lib/invitation/composition-contract';
import {
	THANK_YOU_VARIANTS,
	COUNTDOWN_VARIANTS,
	QUOTE_VARIANTS,
} from '@/lib/invitation/section-variants';

const secureUrlSchema = z
	.url()
	.refine((value) => value.startsWith('https://'), 'External asset URLs must use HTTPS.');

const publicPathSchema = z.string().startsWith('/', 'Public asset paths must start with "/".');

/**
 * Image focal point — CSS object-position compatible string.
 * Supports: "50% 40%" | "center top" | "left" | etc.
 * Used by hero images to keep subjects (e.g., baby's face) visible across viewports.
 *
 * Responsive focal points are handled by inline CSS custom properties
 * (--hero-focal-point-{default,mobile,tablet,desktop}) combined with
 * media-query-driven resolution in _hero.scss.
 */
export const focalPointSchema = z
	.string()
	.regex(
		/^(?:\d+(?:\.\d+)?%|left|center|right)(?:\s+(?:\d+(?:\.\d+)?%|top|center|bottom))?$/,
		'focalPoint must be a CSS position such as "50% 40%", "center top", or "left"',
	);

const normalizedImageCoordinateSchema = z.number().min(0).max(1);

export const overlayAnchorSchema = z.enum(['left', 'right', 'top', 'bottom']);

export const overlaySafeAreaSchema = z
	.object({
		x: normalizedImageCoordinateSchema,
		y: normalizedImageCoordinateSchema,
		width: normalizedImageCoordinateSchema.min(0.01),
		height: normalizedImageCoordinateSchema.min(0.01),
	})
	.refine((area) => area.x + area.width <= 1 + Number.EPSILON, {
		message: 'overlaySafeArea x + width must stay within the image bounds.',
		path: ['width'],
	})
	.refine((area) => area.y + area.height <= 1 + Number.EPSILON, {
		message: 'overlaySafeArea y + height must stay within the image bounds.',
		path: ['height'],
	})
	.strict();

const internalAssetSchema = z
	.object({
		type: z.literal('internal'),
		delivery: ImageDeliverySchema.optional(),
		key: z.enum(ALL_ASSET_KEYS),
	})
	.strict();

const externalAssetSchema = z
	.object({
		type: z.literal('external'),
		delivery: ImageDeliverySchema.optional(),
		src: z.union([secureUrlSchema, publicPathSchema]),
	})
	.strict();

const uploadedAssetSchema = z
	.object({
		type: z.literal('uploaded'),
		delivery: ImageDeliverySchema.optional(),
		assetId: z.union([z.uuid(), z.string().startsWith('__INVITATION_ASSET_KEY__:')]),
		src: z.string().optional(),
	})
	.strict();

export const AssetSchema = z.preprocess(
	(value) => {
		if (typeof value !== 'string') return value;
		if ((ALL_ASSET_KEYS as readonly string[]).includes(value)) {
			return { type: 'internal', key: value };
		}
		if (value.startsWith('https://') || value.startsWith('/')) {
			return { type: 'external', src: value };
		}
		if (UUID_PATTERN.test(value)) {
			return { type: 'uploaded', assetId: value };
		}
		return value;
	},
	z.discriminatedUnion('type', [internalAssetSchema, externalAssetSchema, uploadedAssetSchema]),
);
export const ColorTokenSchema = z
	.enum(COLOR_TOKENS, {
		error: 'Must be a recognized semantic color role.',
	})
	.describe('A semantic color role such as "surfacePrimary" or "actionAccent".');

const themeSchema = z
	.object({
		/** Superseded; read only from rows published before it stopped being written. */
		fontFamily: z.enum(['serif', 'sans']).optional(),
		preset: z.enum(THEME_PRESETS),
		/** Opt-in motion mode; absent keeps the per-section reveal recipes. */
		motion: z.enum(THEME_MOTION_MODES).optional(),
	})
	.strict();

export const quoteSchema = z
	.object({
		text: z.string(),
		author: z.string().optional(),
		/** Final line set apart from the text, entering after it. */
		closingLine: z.string().trim().min(1).optional(),
		variant: z.enum(QUOTE_VARIANTS).optional(),
	})
	.strict();

/** A muted, seamless decorative loop (site-relative paths); it plays only after the envelope opens. */
export const ambientVideoSchema = z
	.object({
		webm: z.string().startsWith('/'),
		mp4: z.string().startsWith('/').optional(),
		poster: z.string().startsWith('/'),
	})
	.strict();

/** Leading words of `closingName` set as the display line; presentation only. */
export const closingNameLeadWordsSchema = z.number().int().min(1).max(4).optional();

const memoriesLinkCopySchema = z.string().trim().min(1).max(240);

export const thankYouSchema = z
	.object({
		variant: z.enum(THANK_YOU_VARIANTS),
		message: z.string(),
		closingName: z.string(),
		closingNameLeadWords: closingNameLeadWordsSchema,
		/** Footer closing phrase; falls back to product default when omitted. */
		closingPhrase: z.string().optional(),
		date: z.string().optional(),
		image: AssetSchema.optional(),
		/** `portrait` requests a sharp 2:3 photo for frames taller than wide; omitted keeps the 400px request. */
		imageAspect: z.enum(['portrait']).optional(),
		/** Decorative cutout (transparent image) printed below the signature; contained, never cropped. */
		ornament: AssetSchema.optional(),
		/** A muted loop layered over the closing portrait while it is on screen. */
		ambientVideo: ambientVideoSchema.optional(),
		focalPoint: focalPointSchema.optional(),
		overlayAnchor: overlayAnchorSchema.optional(),
		overlaySafeArea: overlaySafeAreaSchema.optional(),
		/** Quiet button to the memory space of `memories.publicSlug`, below the signature. */
		memoriesLink: z
			.object({
				prompt: memoriesLinkCopySchema,
				actionLabel: memoriesLinkCopySchema,
				note: memoriesLinkCopySchema.optional(),
			})
			.strict()
			.optional(),
	})
	.strict()
	.superRefine((thankYou, context) => {
		// Only these two farewells style the button.
		if (
			thankYou.memoriesLink &&
			thankYou.variant !== 'inked-letter' &&
			thankYou.variant !== 'portrait-keepsake'
		) {
			context.addIssue({
				code: 'custom',
				path: ['memoriesLink'],
				message:
					'thankYou.memoriesLink requires thankYou.variant=inked-letter or portrait-keepsake',
			});
		}
		if (
			(thankYou.variant === 'full-bleed-photo' ||
				thankYou.variant === 'veiled-photo' ||
				thankYou.variant === 'portrait-letter' ||
				thankYou.variant === 'inked-letter' ||
				thankYou.variant === 'portrait-keepsake' ||
				thankYou.variant === 'last-song') &&
			!thankYou.image
		) {
			context.addIssue({
				code: 'custom',
				path: ['image'],
				message: `thankYou.variant=${thankYou.variant} requires thankYou.image`,
			});
		}
	})
	.optional();

export const musicSchema = z
	.object({
		url: z.string(),
		autoPlay: z.boolean().default(false),
		title: z.string().optional(),
		/** Performer shown next to the title by the `track` control. */
		artist: z.string().optional(),
		/** Optional same-site credit page for licensed demonstration tracks. */
		creditsUrl: z
			.string()
			.regex(/^\/music\/[a-z0-9-]+\.html$/)
			.optional(),
		/** Second at which playback starts (and loops back to), e.g. to skip an intro. */
		startAt: z.number().min(0).optional(),
		/** Seconds of volume ramp when playback starts or loops back (default 1.2). */
		fadeInSeconds: z.number().min(0).max(10).optional(),
		/**
		 * Floating control: the round play/pause button (default), a quieter equalizer that
		 * moves while the song plays and dims after a few seconds without interaction, or a
		 * `track` line («title · artist») that sits in the hero and fades out while the hero is out
		 * of view.
		 */
		control: z.enum(['button', 'equalizer', 'track']).optional(),
	})
	.optional();

export const countdownSchema = z
	.object({
		title: z.string().default('¡Falta muy poco!'),
		footerText: z.string().default('Prepárate para una noche inolvidable'),
		variant: z.enum(COUNTDOWN_VARIANTS),
		ornament: AssetSchema.optional(),
		presentationOptions: z
			.object({
				visibleUnits: z.array(z.enum(COUNTDOWN_UNITS)).min(1).max(4).optional(),
				dayUnit: z.enum(COUNTDOWN_DAY_UNITS).optional(),
				/** Month calendar of the event, its day circled by the mark; replaces the written date. */
				calendar: z
					.object({
						mark: z.enum(COUNTDOWN_CALENDAR_MARKS),
						/** Opt-in "Agendar en el calendario" links under the calendar. */
						addToCalendar: z.boolean().optional(),
					})
					.strict()
					.optional(),
			})
			.strict()
			.optional(),
	})
	.strict()
	.optional();

const eventTimingSchema = z
	.object({
		localDateTime: z
			.string()
			.regex(
				/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/,
				'eventTiming.localDateTime must be an event-local datetime like 2026-08-01T20:00',
			)
			.optional(),
		timeZone: z.string().min(1).optional(),
		startsAtUtc: z.iso.datetime().optional(),
	})
	.strict()
	.optional();

const rsvpResponseMessageSchema = z
	.object({
		title: z.string().trim().max(500).optional(),
		subtitle: z.string().trim().max(500).optional(),
	})
	.strict()
	.optional();

/** Host-authored RSVP confirmation copy, shared by the published schema and the draft editor. */
export const rsvpResponseMessagesSchema = z
	.object({
		confirmed: rsvpResponseMessageSchema,
		declined: rsvpResponseMessageSchema,
	})
	.strict()
	.optional();

export const navigationSchema = z
	.array(
		z.object({
			label: z.string(),
			href: z.string(),
		}),
	)
	.optional();

const shareMessagesSchema = z
	.object({
		invitation: z.string().min(1).max(500),
		reminder: z.string().min(1).max(500),
	})
	.strict();

export const reminderSettingsSchema = z
	.object({
		enabled: z.boolean(),
		showWhenDaysBeforeEvent: z.number().int().min(0).max(365),
		audience: z.enum(['unconfirmed', 'all-shared']),
	})
	.strict();

export const sharingSchema = z
	.object({
		whatsappTemplate: z.string().optional(),
		shareMessages: shareMessagesSchema.optional(),
		reminderSettings: reminderSettingsSchema.optional(),
		ogImage: AssetSchema.optional(),
		ogDescription: z.string().min(1).max(200).optional(),
	})
	.optional();

const sectionOrderSchema = z.array(z.enum(INVITATION_RENDER_SECTION_KEYS)).min(1);

export const baseEventFieldsSchema = z.object({
	eventType: z.enum(EVENT_TYPES),
	isDemo: z.boolean().default(false),
	templateId: z
		.string()
		.regex(
			/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
			'templateId must be a valid slug (lowercase, hyphens allowed)',
		)
		.describe(
			'Identifies the visual template SKU this content implements. ' +
				'Both real invitations and demos sharing the same templateId ' +
				'must also share the same theme.preset for visual consistency. ' +
				'Template SKU format: {eventType}-{themePreset} (e.g. xv-celestial-blue).',
		)
		.optional(),
	visualProfileId: z
		.string()
		.regex(
			/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
			'visualProfileId must be a valid slug (lowercase, hyphens allowed)',
		)
		.describe(
			'Identifies the visual profile (CSS scope class) for custom ' +
				'SCSS overrides. Real invitations and their demo counterparts ' +
				'sharing the same visualProfileId will use the same CSS scope ' +
				'class, enabling shared custom styling. ' +
				'Typically matches the route slug of the real invitation ' +
				'(e.g. "valentina-hernandez" for xv-valentina-hernandez).',
		)
		.optional(),
	title: z.string(),
	description: z.string().optional(),
	theme: themeSchema,
	eventTiming: eventTimingSchema,
	sectionOrder: sectionOrderSchema,
	composition: invitationCompositionSchema,
	/**
	 * Explicit, documented structural section exemptions granted to an invitation
	 * (e.g. ['gallery'] for an XV celebrant requesting no personal photographs).
	 */
	structuralExemptions: z.array(z.enum(INVITATION_RENDER_SECTION_KEYS)).optional(),
	_assetSlug: z
		.string()
		.regex(
			/^[a-z0-9]+(?:-[a-z0-9]+)*$/,
			'_assetSlug must be a valid slug (lowercase, hyphens allowed)',
		)
		.optional(),
});

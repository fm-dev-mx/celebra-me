import { getCommonAsset, getEventAsset, type ImageAsset } from '@/lib/assets/asset-registry';
import { isCommonAssetKey, isEventAssetKey, isAssetRegistryKey } from '@/lib/assets/asset-keys';
import type { AssetSource } from '@/lib/assets/asset-source';
import { buildCanonicalNavigation } from '@/lib/invitation/canonical-navigation';
import { THEME_PRESETS, type ThemePreset, themeSupportsPortrait } from '@/lib/theme/theme-contract';
import type { ItineraryVariant } from '@/lib/invitation/section-variants';
import type { InvitationContentDocument } from '@/lib/content/events';
import type {
	InvitationViewModel,
	HeroViewModel,
	EnvelopeViewModel,
	Interlude,
	VenueEntry,
} from '@/lib/adapters/types';
import type { InterludeInput } from '@/lib/schemas/content/interludes.schema';
import type { VenueEntryInput } from '@/lib/schemas/content/location.schema';
import { resolveColorRole } from '@/lib/theme/color-tokens';
import { buildOpeningViewModel } from '@/lib/invitation/reveal-card';
import { formatSpanishLongDate } from '@/lib/invitation/venue-datetime';
import { DEFAULT_BRANDING_VISIBILITY } from '@/lib/adapters/branding';
import { resolveCountdownTarget } from '@/lib/time/event-time';
import { COUNTDOWN_DEFAULTS } from '@/lib/intake/constants';
import { MEMORIES_SECTION_DEFAULTS } from '@/lib/memories/copy';
import {
	resolveCountdownVisibleUnits,
	type CountdownCalendarMark,
} from '@/lib/invitation/countdown-presentation';
import { buildEventCalendarMonth, type EventCalendarMonth } from '@/lib/invitation/event-calendar';
import { buildCalendarLinks, type VenueCalendarLinks } from '@/lib/calendar/venue-calendar-links';
import { resolveEventEndsAt } from '@/lib/calendar/venue-span';
import { resolveGiftsPresentation } from '@/lib/invitation/gifts-presentation';
import {
	resolvePersonalizedAccessCheckInQr,
	resolvePersonalizedAccessPassStyle,
} from '@/lib/invitation/personalized-access-presentation';
import { resolvePortraitEnabled } from '@/lib/invitation/hero-presentation';
import { hasPlayableMusicUrl } from '@/lib/invitation/local-preview-config';
import {
	resolveLocationIndicationsStyle,
	resolveLocationShowFlourishes,
	resolveLocationShowNavigationButtons,
} from '@/lib/invitation/location-presentation';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';
import type { z } from 'zod';

type CanonicalEventContent = z.output<typeof eventContentSchema>;

interface AdaptationContext {
	data: CanonicalEventContent;
	eventSlug: string;
	normalizedPreset: ThemePreset;
}

function pickVenueValue(
	location: CanonicalEventContent['location'] | undefined,
	key: 'venueName' | 'city' | 'address' | 'googleMapsUrl',
): string | undefined {
	if (!location) return undefined;
	const venues = location.venues;
	const reception = venues.find((v) => v.type === 'reception' && v.isVisible !== false);
	if (reception?.[key]) return reception[key];
	const ceremony = venues.find((v) => v.type === 'ceremony' && v.isVisible !== false);
	if (ceremony?.[key]) return ceremony[key];
	const fallback = venues.find((v) => v.isVisible !== false) ?? venues[0];
	return fallback?.[key];
}

function normalizeAssetSource(source: AssetSource | string | undefined): AssetSource | undefined {
	if (!source) return undefined;
	if (typeof source !== 'string') return source;

	if (isAssetRegistryKey(source)) {
		return { type: 'internal', key: source };
	}

	if (source.startsWith('https://') || source.startsWith('/')) {
		return { type: 'external', src: source };
	}

	throw new Error(`[AssetRegistry] Invalid asset reference "${source}".`);
}

function resolveAsset(
	eventSlug: string,
	source: AssetSource | string | undefined,
	eventTitle: string,
): ImageAsset | undefined {
	const normalizedSource = normalizeAssetSource(source);
	if (!normalizedSource) return undefined;

	if (normalizedSource.type === 'external') {
		return {
			src: normalizedSource.src,
			delivery: normalizedSource.delivery,
			alt: `Recurso de ${eventTitle}`,
		};
	}

	if (normalizedSource.type === 'uploaded') {
		if ('src' in normalizedSource) {
			return {
				src: normalizedSource.src,
				delivery: normalizedSource.delivery,
				alt: `Imagen de ${eventTitle}`,
			};
		}
		return undefined;
	}

	if (isCommonAssetKey(normalizedSource.key)) {
		return {
			...getCommonAsset(normalizedSource.key),
			...(normalizedSource.delivery ? { delivery: normalizedSource.delivery } : {}),
		};
	}

	if (!isEventAssetKey(normalizedSource.key)) {
		return undefined;
	}

	const metadata = getEventAsset(eventSlug, normalizedSource.key);
	if (!metadata) return undefined;

	let alt = `Imagen de ${eventTitle}`;
	if (normalizedSource.key === 'hero') alt = `Portada de ${eventTitle}`;
	else if (normalizedSource.key === 'portrait') alt = `Retrato de ${eventTitle}`;
	else if (normalizedSource.key.startsWith('gallery')) {
		const num = normalizedSource.key.replace('gallery', '');
		alt = `Galería ${num} de ${eventTitle}`;
	} else if (normalizedSource.key.startsWith('interlude')) {
		alt = `Interludio de ${eventTitle}`;
	}

	return {
		src: metadata,
		alt,
		...(normalizedSource.delivery ? { delivery: normalizedSource.delivery } : {}),
	};
}

function resolveAssetSrc(eventSlug: string, source: AssetSource | string | undefined): string {
	const asset = resolveAsset(eventSlug, source, '');
	if (!asset) {
		throw new Error(
			`[AssetRegistry] Required asset source is missing for event "${eventSlug}".`,
		);
	}
	return typeof asset.src === 'string' ? asset.src : asset.src.src;
}

function requireAsset(
	eventSlug: string,
	source: AssetSource | string,
	eventTitle: string,
): ImageAsset {
	const asset = resolveAsset(eventSlug, source, eventTitle);
	if (!asset) {
		throw new Error(`[AssetRegistry] Required asset is missing for event "${eventSlug}".`);
	}
	return asset;
}

function pickPreset(candidate: string): ThemePreset {
	if ((THEME_PRESETS as readonly string[]).includes(candidate)) return candidate as ThemePreset;
	throw new Error(
		`[ThemePreset] Invalid preset "${candidate}". Expected one of: ${THEME_PRESETS.join(', ')}.`,
	);
}

function buildHero(context: AdaptationContext): HeroViewModel {
	const { data, eventSlug, normalizedPreset: preset } = context;
	return {
		ornament: resolveAsset(eventSlug, data.hero.ornament, ''),
		accentOrnament: resolveAsset(eventSlug, data.hero.accentOrnament, ''),
		ambience: resolveAsset(eventSlug, data.hero.ambience, ''),
		name: data.hero.name,
		venueIndex: data.hero.presentation?.venueIndex,
		nameLeadWords: data.hero.presentation?.nameLeadWords,
		timeFormat: data.hero.presentation?.timeFormat,
		coverMark: data.hero.presentation?.coverMark,
		coverPage: data.hero.presentation?.coverPage,
		designCredit: data.hero.presentation?.designCredit,
		scene: data.hero.presentation?.scene,
		secondaryName: data.hero.secondaryName,
		label: data.hero.label || 'Invitación Especial',
		nickname: data.hero.nickname,
		date: data.hero.date,
		venueName: pickVenueValue(data.location, 'venueName'),
		backgroundImage: requireAsset(eventSlug, data.hero.backgroundImage, data.title),
		backgroundImageDesktop: data.hero.backgroundImageDesktop
			? {
					src: resolveAssetSrc(eventSlug, data.hero.backgroundImageDesktop),
					delivery: resolveAsset(eventSlug, data.hero.backgroundImageDesktop, data.title)
						?.delivery,
				}
			: undefined,
		backgroundImageMobile: resolveAsset(eventSlug, data.hero.backgroundImageMobile, data.title),
		backgroundImageMobileLandscape: data.hero.backgroundImageMobileLandscape
			? {
					src: resolveAssetSrc(eventSlug, data.hero.backgroundImageMobileLandscape),
					delivery: resolveAsset(
						eventSlug,
						data.hero.backgroundImageMobileLandscape,
						data.title,
					)?.delivery,
				}
			: undefined,
		portrait: resolvePortraitEnabled(data.hero.presentation, themeSupportsPortrait(preset))
			? resolveAsset(eventSlug, data.hero.portrait, data.title)
			: undefined,
		variant: data.hero.variant,
		focalPoint: data.hero.focalPoint,
		focalPointMobile: data.hero.focalPointMobile,
		focalPointTablet: data.hero.focalPointTablet,
		focalPointDesktop: data.hero.focalPointDesktop,
		scrollLabel: data.hero.scrollLabel,
		scrollCue: data.hero.scrollCue,
		ambientVideo: data.hero.ambientVideo,
		tagline: data.hero.tagline,
		photoCredit: data.hero.photoCredit,
	};
}

/** The three pictures of the `jewel-case` opening; without all three the theme's own opening stays. */
function resolveJewelCase(context: AdaptationContext) {
	const { data, eventSlug } = context;
	const source = data.envelope?.jewelCase;
	if (!source) return undefined;

	const scene = resolveAsset(eventSlug, source.scene, data.title);
	const lid = resolveAsset(eventSlug, source.lid, data.title);
	const lidInside = resolveAsset(eventSlug, source.lidInside, data.title);
	return scene && lid && lidInside ? { scene, lid, lidInside } : undefined;
}

/** These openings are nothing without their media: the gate would have no button to open it. */
function resolveRevealVariant(
	{
		revealVariant,
		openingVideo,
	}: Pick<NonNullable<AdaptationContext['data']['envelope']>, 'revealVariant' | 'openingVideo'>,
	hasJewelCase: boolean,
) {
	if (revealVariant === 'jewel-case' && !hasJewelCase) return undefined;
	const isFilm = ['chapel-door', 'filmed-letter', 'mirror-ball'].includes(revealVariant ?? '');
	if (isFilm && !openingVideo) return undefined;
	// The ribbons end on their open still, with or without the film.
	if (revealVariant === 'tied-ribbons' && !openingVideo?.lastFrame) return undefined;
	return revealVariant;
}

function buildEnvelope(context: AdaptationContext): EnvelopeViewModel {
	const { data, eventSlug, normalizedPreset } = context;

	if (!data.envelope || data.envelope.disabled) return { enabled: false };
	// Demos follow the no-abbreviated-month standard; client invitations keep their accepted look.
	const dateStyle = data.isDemo ? 'long' : 'short';
	const opening = buildOpeningViewModel({
		hero: data.hero,
		envelope: data.envelope,
		dateStyle,
	});

	const jewelCase = resolveJewelCase(context);
	const venueName = pickVenueValue(data.location, 'venueName');
	const venueCity = pickVenueValue(data.location, 'city');
	// Teaser uses lowercase `es-MX` date ("25 abr 2026 • Venue") intentionally
	// distinct from the reveal-card's uppercase dot-separated format ("25 · ABR · 2026").
	const teaserDate =
		dateStyle === 'long'
			? formatSpanishLongDate(data.hero.date)
			: new Intl.DateTimeFormat('es-MX', {
					day: 'numeric',
					month: 'short',
					year: 'numeric',
					timeZone: 'UTC',
				}).format(new Date(data.hero.date));
	const derivedTeaser = venueName
		? `${teaserDate} • ${venueName}`
		: venueCity
			? `${teaserDate} • ${venueCity}`
			: teaserDate;
	// Explicit `teaserDetails`, including '', is authorial. Empty omits the
	// closed date/venue line the same way `microcopy: ''` omits the CTA.
	const teaserDetails =
		typeof data.envelope.teaserDetails === 'string'
			? data.envelope.teaserDetails.trim()
			: derivedTeaser;

	return {
		enabled: true,
		data: {
			teaserDetails,
			sealStyle: data.envelope.sealStyle,
			backdropImage: resolveAsset(eventSlug, data.envelope.backdropImage, ''),
			jewelCase,
			veil: data.envelope.veil,
			openingVideo: data.envelope.openingVideo,
			sealIcon: data.envelope.sealIcon,
			sealInitials: data.envelope.sealInitials,
			sealVariant: data.envelope.sealVariant,
			sealColor: data.envelope.sealColor,
			sealImage: data.envelope.sealImage
				? resolveAsset(eventSlug, data.envelope.sealImage, data.title)
				: undefined,
			microcopy: data.envelope.microcopy,
			documentLabel: data.envelope.documentLabel,
			stampText: data.envelope.stampText,
			stampYear: data.envelope.stampYear,
			tooltipText: data.envelope.tooltipText,
			variant: data.envelope.variant ?? normalizedPreset,
			name: opening.envelope.name,
			guestPlacement: data.envelope.guestPlacement,
			reducedMotionLetter: data.envelope.reducedMotionLetter,
			card: opening.card,
			colors: {
				background: data.envelope.closedPalette?.background
					? resolveColorRole(data.envelope.closedPalette.background)
					: undefined,
				primary: data.envelope.closedPalette?.primary
					? resolveColorRole(data.envelope.closedPalette.primary)
					: undefined,
				accent: data.envelope.closedPalette?.accent
					? resolveColorRole(data.envelope.closedPalette.accent)
					: undefined,
			},
			coverEdition: data.envelope.coverEdition,
			coverEditionLabel: data.envelope.coverEditionLabel,
			coverVolume: data.envelope.coverVolume,
			coverIssue: data.envelope.coverIssue,
			coverLines: data.envelope.coverLines,
			coverNote: data.envelope.coverNote,
			coverExperience: data.envelope.coverExperience,
			coverOrnament: data.envelope.coverOrnament
				? resolveAsset(eventSlug, data.envelope.coverOrnament, data.title)
				: undefined,
			spreadOrnaments: data.envelope.spreadOrnaments
				?.map((asset) => resolveAsset(eventSlug, asset, data.title))
				.filter((asset): asset is ImageAsset => Boolean(asset)),
			revealVariant: resolveRevealVariant(data.envelope, Boolean(jewelCase)),
		},
	};
}

function buildInterludes(context: AdaptationContext): Interlude[] {
	const { data, eventSlug } = context;
	if (!data.interludes) return [];

	return data.interludes
		.map((interlude: InterludeInput): Interlude | null => {
			const resolvedImage = resolveAsset(eventSlug, interlude.image, data.title);
			if (!resolvedImage) {
				console.warn(
					`[Interlude] Failed to resolve image "${interlude.image}" for event "${eventSlug}". skipping interludes.`,
				);
				return null;
			}
			return {
				afterSection: interlude.afterSection,
				alt: interlude.alt,
				height: interlude.height,
				presentation: interlude.presentation,
				focalPoint: interlude.focalPoint,
				focalPointDesktop: interlude.focalPointDesktop,
				lightX: interlude.lightX,
				lightY: interlude.lightY,
				overlayOpacity: interlude.overlayOpacity,
				image: resolvedImage,
			};
		})
		.filter((i: Interlude | null): i is Interlude => i !== null);
}

function buildQuoteSectionData(context: AdaptationContext) {
	const { data } = context;
	if (!data.quote) return undefined;
	return {
		...data.quote,
		variant: data.quote.variant ?? 'standard',
	};
}

function buildCountdownSectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.sectionOrder?.includes('countdown')) return undefined;

	const variant = data.countdown?.variant;
	if (variant === undefined) {
		throw new Error(
			'Canonical content requires countdown.variant when sectionOrder includes countdown.',
		);
	}

	const target = resolveCountdownTarget(data.eventTiming, data.hero.date);
	if (!target) return undefined;

	const title = data.countdown?.title ?? COUNTDOWN_DEFAULTS.title;
	const footerText =
		data.countdown?.footerText ??
		formatVenueLocation(data.location) ??
		COUNTDOWN_DEFAULTS.footerText;

	return {
		title,
		footerText,
		ornament: data.countdown?.ornament
			? resolveAsset(eventSlug, data.countdown.ornament, data.title)
			: undefined,
		targetIso: target.targetIso,
		targetSource: target.source,
		eventTimeZone: data.eventTiming?.timeZone,
		visibleUnits: resolveCountdownVisibleUnits(data.countdown?.presentationOptions),
		dayUnit: data.countdown?.presentationOptions?.dayUnit,
		calendar: buildCountdownCalendar(
			data,
			target.source === 'eventTiming' ? target.targetIso : undefined,
		),
		variant,
		isDemo: data.isDemo,
	};
}

// Only a public location may put its address and map link in the page; a gated one keeps the name.
function buildCountdownCalendarLocation(
	data: CanonicalEventContent,
): { venueName?: string; address?: string; mapsUrl?: string } | undefined {
	const venueName = pickVenueValue(data.location, 'venueName');
	const locationVisibility = data.location?.accessPolicy?.visibility ?? data.location?.visibility;
	const isPublicLocation = locationVisibility === 'public';
	const address = isPublicLocation ? pickVenueValue(data.location, 'address') : undefined;
	const mapsUrl = isPublicLocation ? pickVenueValue(data.location, 'googleMapsUrl') : undefined;
	const location = {
		...(venueName ? { venueName } : {}),
		...(address ? { address } : {}),
		...(mapsUrl ? { mapsUrl } : {}),
	};
	return Object.keys(location).length > 0 ? location : undefined;
}

function buildCountdownCalendar(
	data: CanonicalEventContent,
	startsAt: string | undefined,
):
	| { mark: CountdownCalendarMark; month: EventCalendarMonth; links?: VenueCalendarLinks }
	| undefined {
	const calendarOptions = data.countdown?.presentationOptions?.calendar;
	const mark = calendarOptions?.mark;
	const localDateTime = data.eventTiming?.localDateTime;
	if (!mark || !localDateTime) return undefined;
	const month = buildEventCalendarMonth(localDateTime);
	if (!month) return undefined;
	// The save-the-date links are opt-in and need a real instant and a known zone, so the entry
	// never lands at a guessed time (a legacy hero date is a floating day, not an instant).
	const timeZone = data.eventTiming?.timeZone;
	if (!calendarOptions?.addToCalendar || !timeZone || !startsAt) return { mark, month };
	const location = buildCountdownCalendarLocation(data);
	const links = buildCalendarLinks(
		{
			title: data.title,
			startsAt,
			timezone: timeZone,
			...(location ? { location } : {}),
		},
		data.title,
	);
	return { mark, month, links };
}

function formatVenueLocation(
	location: CanonicalEventContent['location'] | undefined,
): string | undefined {
	const venueName = pickVenueValue(location, 'venueName');
	const city = pickVenueValue(location, 'city');
	if (venueName && city) return `${venueName} · ${city}`;
	if (city) return city;
	return undefined;
}

function toVenueEntry(v: VenueEntryInput, eventSlug: string, eventTitle: string): VenueEntry {
	return {
		id: v.id,
		type: v.type,
		label: v.label,
		isVisible: v.isVisible,
		sortOrder: v.sortOrder,
		venueEvent: v.venueEvent,
		venueName: v.venueName,
		address: v.address,
		city: v.city,
		date: v.date,
		time: v.time,
		...(v.durationMinutes ? { durationMinutes: v.durationMinutes } : {}),
		mapUrl: v.mapUrl,
		appleMapsUrl: v.appleMapsUrl,
		googleMapsUrl: v.googleMapsUrl,
		wazeUrl: v.wazeUrl,
		coordinates: v.coordinates,
		image: resolveAsset(eventSlug, v.image, eventTitle),
	};
}

interface DressShowcaseInput {
	lead: string;
	fabric: AssetSource | string;
	looks: { image: AssetSource | string; alt: string; title: string; audience: string }[];
}

/** The showcase needs every picture; with one missing the section keeps its note rows. */
function resolveDressShowcase(eventSlug: string, showcase: DressShowcaseInput | undefined) {
	if (!showcase) return undefined;
	const fabric = resolveAsset(eventSlug, showcase.fabric, '');
	const looks = showcase.looks.flatMap(({ image, alt, title, audience }) => {
		const picture = resolveAsset(eventSlug, image, alt);
		return picture ? [{ ...picture, alt, title, audience }] : [];
	});
	if (!fabric || looks.length !== showcase.looks.length) return undefined;
	return { lead: showcase.lead, fabric: { ...fabric, alt: '' }, looks };
}

function resolveIndicationsScene(
	eventSlug: string,
	scene: { image: AssetSource | string; alt: string } | undefined,
): ImageAsset | undefined {
	const image = resolveAsset(eventSlug, scene?.image, '');
	return scene && image ? { ...image, alt: scene.alt } : undefined;
}

function resolveIndicationsReference(
	eventSlug: string,
	reference:
		| {
				image: AssetSource | string;
				label: string;
				alt: string;
				note?: string;
				heading?: string;
				eyebrow?: string;
				caption?: string;
				gallery?: {
					image: AssetSource | string;
					alt: string;
					eyebrow?: string;
					caption?: string;
				}[];
				avoid?: { label: string; color: string; note?: string };
				showcase?: DressShowcaseInput;
		  }
		| undefined,
) {
	if (!reference) return undefined;
	const asset = resolveAsset(eventSlug, reference.image, reference.alt);
	if (!asset) return undefined;
	const showcase = resolveDressShowcase(eventSlug, reference.showcase);
	return {
		image: { ...asset, alt: reference.alt },
		label: reference.label,
		note: reference.note,
		...(reference.heading && { heading: reference.heading }),
		...(reference.eyebrow && { eyebrow: reference.eyebrow }),
		...(reference.caption && { caption: reference.caption }),
		...(reference.avoid && { avoid: reference.avoid }),
		...(showcase && { showcase }),
		...(reference.gallery && {
			gallery: reference.gallery.flatMap((entry) => {
				const picture = resolveAsset(eventSlug, entry.image, entry.alt);
				return picture
					? [
							{
								...picture,
								alt: entry.alt,
								eyebrow: entry.eyebrow,
								caption: entry.caption,
							},
						]
					: [];
			}),
		}),
	};
}

function buildLocationSectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.location) return undefined;

	const venues: VenueEntry[] = data.location.venues.map((v: VenueEntryInput) =>
		toVenueEntry(v, eventSlug, data.title),
	);

	return {
		visibility: data.location.visibility,
		accessPolicy: data.location.accessPolicy,
		presentation: data.location.presentation,
		mapStyle: data.location.mapStyle,
		variant: data.location.variant,
		presentationOptions: data.location.presentationOptions,
		venues,
		indications: data.location.indications,
		showFlourishes: resolveLocationShowFlourishes(
			data.location.presentationOptions,
			data.location.variant,
		),
		showNavigationButtons: resolveLocationShowNavigationButtons(
			data.location.presentationOptions,
		),
		indicationsStyle: resolveLocationIndicationsStyle(data.location.presentationOptions),
		introEyebrow: data.location.introEyebrow,
		introHeading: data.location.introHeading,
		introLede: data.location.introLede,
		ornament: data.location.ornament
			? resolveAsset(eventSlug, data.location.ornament, data.title)
			: undefined,
		indicationsHeading: data.location.indicationsHeading ?? '',
		indicationsReference: resolveIndicationsReference(
			eventSlug,
			data.location.indicationsReference,
		),
		indicationsScene: resolveIndicationsScene(eventSlug, data.location.indicationsScene),
		// No default: an explicit `list` selects the dress code card list, an unset layout does not.
		indicationsLayout: data.location.presentationOptions?.indicationsLayout,
		showCalendarLinks: data.location.presentationOptions?.showCalendarLinks ?? false,
		scene: data.location.presentationOptions?.scene,
		venueCard: data.location.presentationOptions?.venueCard,
		calendarEventTitle: data.title,
		eventTimeZone: data.eventTiming?.timeZone,
	};
}

function buildFamilySectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.family) return undefined;
	const featuredImage = data.family.featuredImage
		? resolveAsset(eventSlug, data.family.featuredImage, data.title)
		: undefined;
	return {
		...data.family,
		featuredImage: featuredImage
			? { ...featuredImage, alt: data.family.featuredImageAlt ?? data.hero.name }
			: undefined,
		celebrantName: data.hero.name,
		variant: data.family.variant,
	};
}

function buildGallerySectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.gallery) return undefined;
	const items = data.gallery.items
		.map(
			(item: {
				image: string | AssetSource;
				imageMobile?: string | AssetSource;
				alt?: string;
				caption?: string;
				key?: string;
				layoutRole?: 'feature' | 'wide' | 'standard';
				aspectRatio?: string;
				focalPoint?: string;
				focalPointMobile?: string;
				focalPointTablet?: string;
				focalPointDesktop?: string;
			}) => {
				const resolved = resolveAsset(eventSlug, item.image, data.title);
				if (!resolved) {
					console.warn(
						`[AssetRegistry] Gallery image not resolvable for event "${eventSlug}", skipping item.`,
					);
					return null;
				}
				const stableKey =
					item.key ?? (typeof item.image === 'string' ? item.image : undefined);
				return {
					...item,
					key: stableKey,
					image: resolved,
					imageMobile: resolveAsset(eventSlug, item.imageMobile, data.title),
				};
			},
		)
		.filter(<T>(i: T | null): i is T => i !== null);
	if (items.length === 0) return undefined;
	return {
		...data.gallery,
		items,
		variant: data.gallery.variant,
	};
}

function buildItinerarySectionData(
	context: AdaptationContext,
): (CanonicalEventContent['itinerary'] & { variant: ItineraryVariant }) | undefined {
	const { data } = context;
	if (!data.itinerary) return undefined;

	return {
		...data.itinerary,
		variant: data.itinerary.variant,
	};
}

function buildRsvpSectionData(context: AdaptationContext, entrySlug: string) {
	const { data } = context;
	if (!data.rsvp) return undefined;
	const { calendar, ...rsvpRest } = data.rsvp;
	const eventStartsAt = calendar?.startsAt ?? data.eventTiming?.startsAtUtc ?? data.hero.date;
	return {
		...rsvpRest,
		personalizedAccess: {
			...data.rsvp.personalizedAccess,
			variant: data.rsvp.personalizedAccess.variant,
			passStyle: resolvePersonalizedAccessPassStyle(
				data.rsvp.personalizedAccess.presentationOptions,
			),
			checkInQr: resolvePersonalizedAccessCheckInQr(
				data.rsvp.personalizedAccess.presentationOptions,
			),
			celebrantLeadWords:
				data.rsvp.personalizedAccess.presentationOptions?.celebrantLeadWords,
			showAllVenues: data.rsvp.personalizedAccess.presentationOptions?.showAllVenues,
		},
		eventSlug: entrySlug,
		eventType: data.eventType,
		variant: data.rsvp.variant,
		labels: data.rsvp.labels,
		eventStartsAt,
		eventEndsAt: resolveEventEndsAt(data.location?.venues, {
			startsAt: eventStartsAt,
			timeZone: data.eventTiming?.timeZone,
		}),
		eventTimeZone: data.eventTiming?.timeZone,
		locationVisibility: data.location?.accessPolicy?.visibility ?? data.location?.visibility,
		calendarTitle: calendar?.title,
		calendarDescription: calendar?.description,
	};
}

function buildMusic(
	music: CanonicalEventContent['music'],
	playableMusicUrl: string,
	envelopeEnabled: boolean,
): InvitationViewModel['music'] {
	if (!hasPlayableMusicUrl(playableMusicUrl)) return undefined;
	return {
		url: playableMusicUrl,
		autoPlay: music?.autoPlay ?? false,
		title: music?.title,
		artist: music?.artist,
		creditsUrl: music?.creditsUrl,
		startAt: music?.startAt,
		fadeInSeconds: music?.fadeInSeconds,
		revealMode: envelopeEnabled ? 'envelope' : 'immediate',
		control: music?.control,
	};
}

function buildGiftsSectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.gifts) return undefined;
	const presentation = resolveGiftsPresentation(data.gifts.presentation);
	return {
		...data.gifts,
		ornament: data.gifts.ornament
			? resolveAsset(eventSlug, data.gifts.ornament, data.title)
			: undefined,
		presentation,
		items: presentation === 'legend-only' ? [] : (data.gifts.items ?? []),
		variant: data.gifts.variant,
	};
}

function buildThankYouSectionData(context: AdaptationContext) {
	const { data, eventSlug } = context;
	if (!data.thankYou) return undefined;
	return {
		...data.thankYou,
		image: data.thankYou.image
			? resolveAsset(eventSlug, data.thankYou.image, data.title)
			: undefined,
		ornament: data.thankYou.ornament
			? resolveAsset(eventSlug, data.thankYou.ornament, data.title)
			: undefined,
		memoriesLink:
			data.thankYou.memoriesLink && data.memories
				? { ...data.thankYou.memoriesLink, publicSlug: data.memories.publicSlug }
				: undefined,
		variant: data.thankYou.variant,
	};
}

function buildMemoriesSectionData(context: AdaptationContext) {
	const { data } = context;
	// sectionOrder is the visibility authority: hidden memories data loads no CSS.
	if (!data.memories || !data.sectionOrder.includes('memories')) return undefined;
	const { variant, publicSlug, ...copy } = data.memories;
	return {
		publicSlug,
		title: copy.title ?? MEMORIES_SECTION_DEFAULTS.title,
		description: copy.description ?? MEMORIES_SECTION_DEFAULTS.description,
		actionLabel: copy.actionLabel ?? MEMORIES_SECTION_DEFAULTS.actionLabel,
		footerText: copy.footerText ?? MEMORIES_SECTION_DEFAULTS.footerText,
		downloadLabel: copy.downloadLabel ?? MEMORIES_SECTION_DEFAULTS.downloadLabel,
		qrAlt: copy.qrAlt ?? MEMORIES_SECTION_DEFAULTS.qrAlt,
		variant,
	};
}

export function adaptEvent(document: InvitationContentDocument): InvitationViewModel {
	// Astro content and publication validate the full canonical schema before adaptation.
	const originalData = document.content as unknown as CanonicalEventContent;
	const entrySlug = document.slug;
	const contentAssetSlug =
		typeof originalData._assetSlug === 'string' ? originalData._assetSlug : undefined;
	const eventSlug = document.assetSlug ?? contentAssetSlug ?? entrySlug;

	const normalizedPreset = pickPreset(originalData.theme.preset);
	const context: AdaptationContext = {
		data: originalData,
		eventSlug,
		normalizedPreset,
	};

	const envelope = buildEnvelope(context);
	const isDemo = originalData.isDemo ?? false;

	const sections = {
		quote: buildQuoteSectionData(context),
		countdown: buildCountdownSectionData(context),
		location: buildLocationSectionData(context),
		family: buildFamilySectionData(context),
		gallery: buildGallerySectionData(context),
		itinerary: buildItinerarySectionData(context),
		rsvp: buildRsvpSectionData(context, entrySlug),
		gifts: buildGiftsSectionData(context),
		thankYou: buildThankYouSectionData(context),
		memories: buildMemoriesSectionData(context),
	};

	// An explicit sectionOrder is the publication visibility authority. The
	// canonical schema requires it; derived section data must never opt a section
	// back into an explicit configuration.

	const playableMusicUrl = originalData.music?.url?.trim() ?? '';

	return {
		id: entrySlug,
		isDemo,
		visualProfileId: originalData.visualProfileId,
		title: originalData.title,
		description: originalData.description,
		theme: {
			preset: normalizedPreset,
			themeClass: `theme-preset--${normalizedPreset}`,
			...(originalData.theme.motion ? { motion: originalData.theme.motion } : {}),
		},
		hero: buildHero(context),
		envelope,
		brandingVisibility: DEFAULT_BRANDING_VISIBILITY,
		sectionOrder: originalData.sectionOrder,
		composition: originalData.composition,
		sections,
		music: buildMusic(originalData.music, playableMusicUrl, envelope.enabled),
		interludes: buildInterludes(context),
		navigation: buildCanonicalNavigation(sections, originalData.navigation),
		sharing: originalData.sharing
			? {
					whatsappTemplate: originalData.sharing.whatsappTemplate,
					shareMessages: originalData.sharing.shareMessages,
					ogImage: originalData.sharing.ogImage
						? resolveAsset(eventSlug, originalData.sharing.ogImage, originalData.title)
						: undefined,
					ogDescription:
						typeof originalData.sharing.ogDescription === 'string'
							? originalData.sharing.ogDescription
							: undefined,
				}
			: undefined,
	};
}

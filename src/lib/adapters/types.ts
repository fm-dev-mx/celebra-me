import type { RsvpFlow } from '@/lib/invitation/rsvp-flow';
import type { ImageAsset } from '@/lib/assets/asset-registry';
import type { VenueCalendarLinks } from '@/lib/calendar/venue-calendar-links';
import type {
	IndicationStyleVariant,
	InvitationRenderSectionKey,
	EventType,
	ThemeMotionMode,
	ThemePreset,
} from '@/lib/theme/theme-contract';
import type { ParentsOrder } from '@/lib/invitation/family-contract';
import type { ItineraryScene } from '@/lib/schemas/content/itinerary.schema';
import type { HeroScene } from '@/lib/schemas/content/hero.schema';
import type { IconName } from '@/lib/icons/icon-catalog';
import type { EnvelopeSealIcon, RevealCardData } from '@/lib/invitation/reveal-card';
import type { RsvpResponseMessages } from '@/lib/invitation/rsvp-messages';
import type { CountdownTargetSource } from '@/lib/time/event-time';
import type {
	CountdownCalendarMark,
	CountdownDayUnit,
	CountdownUnit,
} from '@/lib/invitation/countdown-presentation';
import type { EventCalendarMonth } from '@/lib/invitation/event-calendar';
import type {
	FamilyGodparentsLayout,
	FamilyPresentation,
} from '@/lib/invitation/family-presentation';
import type {
	GalleryLayoutRole,
	GalleryMobileBrowseMode,
	GalleryPairedArrangement,
	GalleryPresentation,
} from '@/lib/invitation/gallery-presentation';
import type { GiftsPresentation } from '@/lib/invitation/gifts-presentation';
import type { PersonalizedAccessPassStyle } from '@/lib/invitation/personalized-access-presentation';
import type {
	LocationPresentation,
	LocationIndicationsStyle,
	LocationVenueCard,
	LocationMapStyle,
	LocationIndicationsLayout,
	LocationScene,
} from '@/lib/invitation/location-presentation';
import type { HeroTimeFormat } from '@/lib/invitation/hero-presentation';
import type { z } from 'zod';
import type {
	EnvelopeOpeningVideo,
	EnvelopeRevealVariant,
	EnvelopeVeil,
} from '@/lib/schemas/content/envelope.schema';
import type { giftItemSchema } from '@/lib/schemas/content/gifts.schema';
import type {
	FamilyVariant,
	GalleryVariant,
	GiftsVariant,
	HeroVariant,
	LocationVariant,
	PersonalizedAccessVariant,
	RsvpVariant,
	ThankYouVariant,
	ItineraryVariant,
	MemoriesVariant,
	CountdownVariant,
	QuoteVariant,
} from '@/lib/invitation/section-variants';
import type { InvitationComposition } from '@/lib/invitation/composition-contract';

export interface ThemeConfig {
	preset: ThemePreset;
	// Derived CSS class for the body/wrapper
	themeClass: string;
	/** Opt-in motion mode (`theme.motion`); absent keeps the per-section recipes. */
	motion?: ThemeMotionMode;
}

export interface HeroViewModel {
	ornament?: ImageAsset;
	accentOrnament?: ImageAsset;
	ambience?: ImageAsset;
	venueIndex?: number;
	nameLeadWords?: number;
	/** Clock format of the cover time line (`hero.presentation.timeFormat`). */
	timeFormat?: HeroTimeFormat;
	/** Editorial-cover folio marks; the renderer falls back to its XV defaults. */
	coverMark?: string;
	coverPage?: string;
	/** Editorial-cover design credit; shown when omitted. */
	designCredit?: boolean;
	/** Standard-cover scroll scene. */
	scene?: HeroScene;
	name: string;
	secondaryName?: string;
	label: string;
	nickname?: string;
	date: string;
	venueName?: string;
	backgroundImage: ImageAsset;
	backgroundImageDesktop?: {
		src: string;
		delivery?: import('@/lib/assets/image-delivery').ImageDelivery;
	};
	backgroundImageMobile?: ImageAsset;
	backgroundImageMobileLandscape?: {
		src: string;
		delivery?: import('@/lib/assets/image-delivery').ImageDelivery;
	};
	portrait?: ImageAsset;
	variant: HeroVariant;
	focalPoint?: string;
	focalPointMobile?: string;
	focalPointTablet?: string;
	focalPointDesktop?: string;
	scrollLabel?: string;
	scrollCue?: 'chevron' | 'constellation';
	ambientVideo?: { webm: string; mp4?: string; poster: string };
	tagline?: string;
	photoCredit?: string;
}

export type LocationVisibility = 'public' | 'after-rsvp';

interface Coordinate {
	lat: number;
	lng: number;
}

export interface VenueBase {
	venueEvent: string;
	venueName: string;
	address: string;
	city?: string;
	date: string;
	time: string;
	durationMinutes?: number;
	mapUrl?: string;
	appleMapsUrl?: string;
	googleMapsUrl?: string;
	wazeUrl?: string;
	image?: ImageAsset;
	coordinates?: Coordinate;
}

export interface ItineraryItem {
	iconName: IconName;
	label: string;
	description?: string;
	time: string;
}

export interface VenueEntry extends VenueBase {
	id?: string;
	type?: string;
	label?: string;
	isVisible?: boolean;
	sortOrder?: number;
}

interface Indication {
	iconName: IconName;
	styleVariant: IndicationStyleVariant;
	text: string;
	title?: string;
}

interface Parents {
	father?: string;
	mother?: string;
	fatherDeceased?: boolean;
	motherDeceased?: boolean;
}

interface FamilyLabels {
	sectionTitle?: string;
	sectionSubtitle?: string;
	spouseTitle?: string;
	spouseRole?: string;
	childrenTitle?: string;
	parentsTitle?: string;
	godparentsTitle?: string;
	sectionMessage?: string;
}

interface FamilyMember {
	name: string;
	role?: string;
	deceased?: boolean;
}

interface GodparentGroup {
	honoreeName: string;
	label?: string;
	godparents: FamilyMember[];
}

interface FamilyGroup {
	title: string;
	items: FamilyMember[];
}

export interface WhatsAppConfig {
	phone: string;
	confirmedTemplate?: string;
	declinedTemplate?: string;
	omitTitle?: boolean;
}

type GiftItem = z.infer<typeof giftItemSchema>;

export interface EnvelopeViewModel {
	enabled: boolean;
	data?: {
		sealStyle: 'wax' | 'ribbon' | 'flower' | 'monogram';
		sealIcon?: EnvelopeSealIcon;
		sealInitials?: string;
		sealVariant?: 'wax-organic' | 'wax-medallion' | 'premium-rose' | string;
		sealColor?: string;
		sealImage?: ImageAsset;
		backdropImage?: ImageAsset;
		/** Pictures of the `jewel-case` opening; all three or none. */
		jewelCase?: { scene: ImageAsset; lid: ImageAsset; lidInside: ImageAsset };
		openingVideo?: EnvelopeOpeningVideo;
		/** Sun and waving region of the `veil` opening. */
		veil?: EnvelopeVeil;
		microcopy: string;
		documentLabel?: string;
		stampText?: string;
		stampYear?: string;
		tooltipText?: string;
		variant?: ThemePreset;
		name: string;
		teaserDetails: string;
		guestPlacement?: 'inside-envelope' | 'outside-envelope';
		/** Reduced motion still shows the card, still and held, instead of skipping to the page. */
		reducedMotionLetter?: boolean;
		card: RevealCardData;
		colors: {
			background?: string;
			primary?: string;
			accent?: string;
			sealAccent?: string;
		};
		/** Editorial cover reveal: edition label (e.g. "XV"). When set, triggers editorial-cover reveal instead of envelope. */
		coverEdition?: string;
		/** Collector rail label before the edition; "NÚM." when omitted, '' prints the edition alone. */
		coverEditionLabel?: string;
		/** Editorial cover reveal: volume number (e.g. "1"). */
		coverVolume?: string;
		/** Editorial cover reveal: issue year (e.g. "2027"). */
		coverIssue?: string;
		/** Editorial cover reveal: one or two cover lines; defaults are the XV edition lines. */
		coverLines?: string[];
		/** Collector edition: handwritten note on the inside front cover, addressed to the guest. */
		coverNote?: string;
		/** Editorial cover reveal: 'collector' enables the drag-to-open bending magazine. */
		coverExperience?: 'standard' | 'collector';
		/** Collector edition: decorative cutout on the printed cover face. */
		coverOrnament?: ImageAsset;
		/** Collector edition: up to two decorative cutouts on the first inner page. */
		spreadOrnaments?: ImageAsset[];
		/** Explicit content reveal variant. Only 'editorial-cover' replaces the standard envelope. */
		revealVariant?: EnvelopeRevealVariant;
	};
}

export interface Interlude {
	image: ImageAsset;
	afterSection: InvitationRenderSectionKey;
	alt?: string;
	height: 'screen' | 'tall' | 'medium';
	presentation?: 'bleed' | 'framed';
	focalPoint?: string;
	focalPointDesktop?: string;
	lightX?: string;
	lightY?: string;
	overlayOpacity?: string;
}

interface InvitationViewModelBrandingVisibility {
	showFooterBranding: boolean;
	showContactCta: boolean;
}

export interface LocationSection {
	visibility?: LocationVisibility;
	accessPolicy?: { visibility: LocationVisibility; revealPlacement?: 'section' | 'rsvp' };
	presentation?: LocationPresentation;
	mapStyle: LocationMapStyle;
	variant: LocationVariant;
	presentationOptions?: {
		showFlourishes?: boolean;
		showNavigationButtons?: boolean;
		revealSurface?: 'section' | 'rsvp';
		indicationsLayout?: LocationIndicationsLayout;
		indicationsStyle?: LocationIndicationsStyle;
		showCalendarLinks?: boolean;
		scene?: LocationScene;
		venueCard?: LocationVenueCard;
	};
	isLocked?: boolean;
	lockedTitle?: string;
	lockedMessage?: string;
	lockedCtaLabel?: string;
	venues: VenueEntry[];
	indications?: Indication[];
	showFlourishes?: boolean;
	showNavigationButtons?: boolean;
	indicationsStyle?: LocationIndicationsStyle;
	introEyebrow?: string;
	introHeading?: string;
	introLede?: string;
	/** Decorative cutout after the intro. */
	ornament?: ImageAsset;
	indicationsHeading?: string;
	/** Reference picture opened from the indications enclosure, with optional further pictures. */
	indicationsReference?: {
		image: ImageAsset;
		label: string;
		note?: string;
		heading?: string;
		eyebrow?: string;
		caption?: string;
		gallery?: (ImageAsset & { eyebrow?: string; caption?: string })[];
		avoid?: { label: string; color: string; note?: string };
		/** Star route only: three looks and the reserved fabric in place of the note rows. */
		showcase?: {
			lead: string;
			fabric: ImageAsset;
			looks: (ImageAsset & { title: string; audience: string })[];
		};
	};
	/** Cutout of the suggested outfits, shown with the list and band notes. */
	indicationsScene?: ImageAsset;
	indicationsLayout?: LocationIndicationsLayout;
	showCalendarLinks?: boolean;
	scene?: LocationScene;
	venueCard?: LocationVenueCard;
	calendarEventTitle?: string;
	eventTimeZone?: string;
}

export interface InvitationViewModel {
	id: string; // The event's slug/id
	isDemo: boolean;
	visualProfileId?: string;
	title: string;
	description?: string;
	theme: ThemeConfig;
	hero: HeroViewModel;
	envelope: EnvelopeViewModel;
	brandingVisibility: InvitationViewModelBrandingVisibility;
	sectionOrder: InvitationRenderSectionKey[];
	composition: InvitationComposition;

	// Sections (Normalized and resolved)
	sections: {
		quote?: {
			text: string;
			author?: string;
			closingLine?: string;
			variant: QuoteVariant;
		};
		countdown?: {
			targetIso: string;
			targetSource: CountdownTargetSource;
			eventTimeZone?: string;
			title: string;
			footerText?: string;
			ornament?: ImageAsset;
			visibleUnits: CountdownUnit[];
			dayUnit?: CountdownDayUnit;
			/** `links`: save-the-date destinations, present when the event time zone is known. */
			calendar?: {
				mark: CountdownCalendarMark;
				month: EventCalendarMonth;
				links?: VenueCalendarLinks;
			};
			variant: CountdownVariant;
			/** Demo-only: if true, countdown uses a random target 30-60 days ahead */
			isDemo?: boolean;
		};
		location?: LocationSection;
		family?: {
			parents?: Parents;
			parentsOrder?: ParentsOrder;
			spouse?: string;
			children?: FamilyMember[];
			godparents?: FamilyMember[];
			godparentGroups?: GodparentGroup[];
			groups?: FamilyGroup[];
			featuredImage?: ImageAsset;
			presentation?: FamilyPresentation;
			godparentsLayout?: FamilyGodparentsLayout;
			variant: FamilyVariant;
			focalPoint?: string;
			labels?: FamilyLabels;
			celebrantName: string;
		};
		gallery?: {
			eyebrow?: string;
			title: string;
			subtitle?: string;
			items: Array<{
				image: ImageAsset;
				alt?: string;
				caption?: string;
				layoutRole?: GalleryLayoutRole;
				focalPoint?: string;
				focalPointMobile?: string;
				focalPointTablet?: string;
				focalPointDesktop?: string;
			}>;
			variant: GalleryVariant;
			presentation?: GalleryPresentation;
			variantOptions?: {
				mobileBrowse?: GalleryMobileBrowseMode;
				arrangement?: GalleryPairedArrangement;
			};
		};
		itinerary?: {
			title: string;
			subtitle?: string;
			items: ItineraryItem[];
			variant: ItineraryVariant;
			closingNote?: string;
			scene?: ItineraryScene;
			timeFormat?: '12h' | '12h-es';
		};
		rsvp?: {
			eventSlug: string;
			eventType: EventType;
			subcopy?: string;
			lockedMessage?: string;
			title: string;
			guestCap: number;
			demoMaxChildren?: number;
			locationVisibility?: LocationVisibility;
			accessMode: 'personalized-only' | 'hybrid';
			confirmationMessage: string;
			confirmationMode: 'api' | 'whatsapp' | 'both';
			flow?: RsvpFlow;
			holdPosition?: boolean;
			whatsappConfig?: WhatsAppConfig;
			responseMessages?: RsvpResponseMessages;
			variant: RsvpVariant;
			revealedLocation?: LocationSection;
			/**
			 * Controls whether the guest can change their RSVP response after
			 * submission:
			 * - `undefined` → uses the platform default (currently enabled).
			 * - `true` → explicitly enables response editing.
			 * - `false` → explicitly disables response editing.
			 */
			allowResponseEditing?: boolean;
			eventStartsAt?: string;
			eventEndsAt?: string;
			eventTimeZone?: string;
			labels?: {
				name?: string;
				guestCount?: string;
				attendance?: string;
				confirmButton?: string;
				notesPlaceholder?: string;
				guestHint?: string;
				stepAttendance?: string;
				stepDetails?: string;
			};
			personalizedAccess: {
				variant: PersonalizedAccessVariant;
				ticket?: { signature: string; monogram: string };
				title?: string;
				subtitle?: string;
				footerText?: string;
				noteText?: string;
				passStyle: PersonalizedAccessPassStyle;
				checkInQr: boolean;
				celebrantLeadWords?: number;
				showAllVenues?: boolean;
			};
		};
		gifts?: {
			title?: string;
			subtitle?: string;
			folioMark?: string;
			/** Decorative cutout above the heading. */
			ornament?: ImageAsset;
			presentation: GiftsPresentation;
			items: GiftItem[];
			variant: GiftsVariant;
			/** Closing note printed below the gift cards. */
			note?: string;
		};
		thankYou?: {
			message: string;
			closingName: string;
			closingNameLeadWords?: number;
			closingPhrase?: string;
			date?: string;
			image?: ImageAsset;
			/** `portrait` requests a sharp 2:3 photo. */
			imageAspect?: 'portrait';
			/** Decorative cutout below the signature. */
			ornament?: ImageAsset;
			ambientVideo?: { webm: string; mp4?: string; poster: string };
			focalPoint?: string;
			overlayAnchor?: 'left' | 'right' | 'top' | 'bottom';
			overlaySafeArea?: {
				x: number;
				y: number;
				width: number;
				height: number;
			};
			/** Quiet button to the memory space, below the signature. */
			memoriesLink?: {
				publicSlug: string;
				prompt: string;
				actionLabel: string;
				note?: string;
			};
			variant: ThankYouVariant;
		};
		/** Guest entry point to the event memory space; copy is fully resolved. */
		memories?: {
			publicSlug: string;
			title: string;
			description: string;
			actionLabel: string;
			footerText: string;
			downloadLabel: string;
			qrAlt: string;
			variant: MemoriesVariant;
		};
	};

	music?: {
		url: string;
		autoPlay: boolean;
		title?: string;
		creditsUrl?: string;
		/** Second at which playback starts and loops back to. */
		startAt?: number;
		/** Seconds of volume ramp when playback starts or loops back. */
		fadeInSeconds?: number;
		revealMode: 'envelope' | 'immediate';
		artist?: string;
		/** Floating control style; the round button unless the content asks for another. */
		control?: 'button' | 'equalizer' | 'track';
	};
	interludes?: Interlude[];
	navigation?: Array<{ label: string; href: string }>;
	sharing?: {
		whatsappTemplate?: string;
		shareMessages?: {
			invitation: string;
			reminder: string;
		};
		ogImage?: ImageAsset;
		ogDescription?: string;
	};
}

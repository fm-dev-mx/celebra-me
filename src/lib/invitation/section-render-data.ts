import type { InvitationPageContext } from '@/lib/invitation/page-data';
import type { InvitationRenderPlanItem } from '@/lib/invitation/render-plan';
import type { ContentSectionKey } from '@/lib/theme/theme-contract';
import type {
	InvitationRevealRecipe,
	SectionIntersectionFamily,
	ThemeMotionMode,
} from '@/lib/theme/theme-contract';
import type { PersonalizedAccessVariant } from '@/lib/invitation/section-variants';
import type { PersonalizedAccessPassStyle } from '@/lib/invitation/personalized-access-presentation';
import { getContactPhone, isPlaceholderContactPhone } from '@/utils/whatsapp';
import { getLatestMessage } from '@/lib/rsvp/core/guest-message';
import { DEMO_GUEST_NAME, type RsvpDefaultCopy } from '@/components/invitation/rsvp-logic';
import { keepsLegacyRsvpDefaults } from '@/lib/invitation/legacy-rsvp-defaults';
import { hasRouteScene } from '@/lib/invitation/location-helper';
import { formatVenueTimeForDisplay } from '@/lib/invitation/venue-datetime';

type Sections = InvitationPageContext['viewModel']['sections'];
type SectionData<K extends keyof Sections> = NonNullable<Sections[K]>;
type RenderableSectionKey = Extract<InvitationRenderPlanItem, { type: 'section' }>['section'];
type InterludeBlock = Extract<InvitationRenderPlanItem, { type: 'interlude' }>;

/** Dress-code content lives in its own section; the location section never receives it. */
type DressCodeFields =
	| 'indications'
	| 'indicationsHeading'
	| 'indicationsReference'
	| 'indicationsScene'
	| 'indicationsStyle'
	| 'indicationsLayout';

type LocationProps = Omit<SectionData<'location'>, DressCodeFields> & {
	nextSectionLink?: {
		href: string;
		label?: string;
	};
};

export type DressCodeProps = {
	heading?: string;
	indications: NonNullable<SectionData<'location'>['indications']>;
	reference?: SectionData<'location'>['indicationsReference'];
	/** Cutout of the suggested outfits, shown with the list and band notes. */
	scene?: SectionData<'location'>['indicationsScene'];
	/** The location variant and presentation, which the notes designs are styled by. */
	variant: SectionData<'location'>['variant'];
	presentation?: SectionData<'location'>['presentation'];
	style?: SectionData<'location'>['indicationsStyle'];
	/** Unset when the invitation declares none; only an explicit `list` picks the card list. */
	layout?: SectionData<'location'>['indicationsLayout'];
	/** The location's next-section cue, shown here when these notes close the location chapter. */
	nextSectionLink?: LocationProps['nextSectionLink'];
	/** The location runs a route scene, which words and styles that cue its own way. */
	routeScene?: boolean;
	/** The star route's footnote, printed after these notes when they close the location chapter. */
	footnote?: string;
};

type GiftsProps = Omit<SectionData<'gifts'>, 'items'> & {
	gifts: SectionData<'gifts'>['items'];
	editionLabel?: string;
};

type PersonalizedAccessProps = {
	ticket?: { signature: string; monogram: string };
	guestName: string;
	maxAllowedAttendees: number;
	maxAllowedChildren?: number;
	eventYear?: string;
	editionMark?: string;
	isDemoPreview?: boolean;
	variant: PersonalizedAccessVariant;
	title?: string;
	subtitle?: string;
	footerText?: string;
	noteText?: string;
	passStyle?: PersonalizedAccessPassStyle;
	checkInQr?: boolean;
	/** Real guest passes only: the guest whose door check-in QR the pass prints. */
	checkInInviteId?: string;
	/** Keepsake passes: who is celebrated, the occasion and when and where it happens. */
	celebrant?: string;
	celebrantLeadWords?: number;
	showAllVenues?: boolean;
	eventLabel?: string;
	eventDate?: string;
	venues?: PassVenue[];
};

/** One venue line on a keepsake pass (`Misa · 5:00 p. m. · Parroquia …`). */
export type PassVenue = { event: string; time?: string; name: string };

const DEFAULT_DEMO_GUEST_CAP = 2;

const SECTION_NAV_TARGETS: Partial<Record<ContentSectionKey, { href: string; label: string }>> = {
	quote: { href: '#quote-section', label: 'Mensaje' },
	family: { href: '#family-section', label: 'Familia' },
	gallery: { href: '#galeria', label: 'Galería' },
	countdown: { href: '#countdown', label: 'Cuenta regresiva' },
	location: { href: '#event-location', label: 'Ubicación' },
	itinerary: { href: '#itinerary', label: 'Itinerario' },
	rsvp: { href: '#rsvp', label: 'Pases y Confirmación' },
	gifts: { href: '#regalos', label: 'Regalos' },
	memories: { href: '#memories', label: 'Recuerdos' },
	thankYou: { href: '#thank-you-section', label: 'Despedida' },
};

type DescriptorData =
	| {
			component: 'interlude';
			props: {
				image: InterludeBlock['image'];
				alt: InterludeBlock['alt'];
				height: InterludeBlock['height'];
				presentation?: InterludeBlock['presentation'];
				focalPoint?: string;
				focalPointDesktop?: string;
				lightX?: string;
				lightY?: string;
				overlayOpacity?: string;
				interludeIndex?: number;
			};
	  }
	| { component: 'quote'; props: SectionData<'quote'> }
	| { component: 'family'; props: SectionData<'family'> }
	| {
			component: 'gallery';
			props: SectionData<'gallery'>;
	  }
	| { component: 'countdown'; props: SectionData<'countdown'> }
	| { component: 'location'; props: LocationProps }
	| {
			component: 'itinerary';
			props: SectionData<'itinerary'> & {
				monogram: string;
			};
	  }
	| {
			component: 'rsvp';
			props: SectionData<'rsvp'> & {
				celebrantName: string;
				guestCap: number;
				initialGuestData?: {
					fullName: string;
					maxAllowedAttendees: number;
					maxAllowedChildren?: number;
					inviteId: string;
					attendanceStatus: 'pending' | 'confirmed' | 'declined';
					attendeeCount: number;
					childrenCount?: number;
					guestComment: string;
				};
				isDemoPreview?: boolean;
				defaultCopy?: RsvpDefaultCopy;
				rsvpDeadlineLabel?: string;
				rsvpClosed?: boolean;
			};
	  }
	| { component: 'gifts'; props: GiftsProps }
	| {
			component: 'thankYou';
			props: Omit<SectionData<'thankYou'>, 'closingPhrase'>;
	  }
	| { component: 'personalized-access'; props: PersonalizedAccessProps }
	| { component: 'dress-code'; props: DressCodeProps }
	| { component: 'memories'; props: SectionData<'memories'> };

export type InvitationSectionRenderDescriptor = {
	afterInterlude: boolean;
	intersection: SectionIntersectionFamily;
	intersectionSource: string;
	reveal: InvitationRevealRecipe;
	renderMode?: 'interactive' | 'locked';
} & DescriptorData;

const REVEAL_RECIPES: Record<DescriptorData['component'], InvitationRevealRecipe> = {
	interlude: 'media-scale',
	quote: 'fade-up',
	family: 'stagger-group',
	gallery: 'stagger-group',
	countdown: 'stagger-group',
	location: 'stagger-group',
	itinerary: 'stagger-group',
	rsvp: 'fade',
	gifts: 'stagger-group',
	thankYou: 'fade-up',
	'personalized-access': 'fade-up',
	'dress-code': 'stagger-group',
	memories: 'fade-up',
};

function resolvePersonalizedAccessConfig(pageContext: InvitationPageContext): {
	isDemoPreview: boolean;
	variant: PersonalizedAccessVariant;
} | null {
	const isDemoPreview = pageContext.isDemoPreview ?? false;
	if (!isDemoPreview && !pageContext.guestContext) return null;

	const variant = pageContext.viewModel.sections.rsvp?.personalizedAccess.variant;
	return variant ? { isDemoPreview, variant } : null;
}

function renderInterlude(block: InterludeBlock) {
	return {
		component: 'interlude' as const,
		props: {
			image: block.image,
			alt: block.alt,
			height: block.height,
			presentation: block.presentation,
			focalPoint: block.focalPoint,
			focalPointDesktop: block.focalPointDesktop,
			lightX: block.lightX,
			lightY: block.lightY,
			overlayOpacity: block.overlayOpacity,
		},
	};
}

/** A real guest's child places; a demo preview's configured ones; none otherwise. */
function resolvePassChildren(
	guestChildren: number | undefined,
	hasGuest: boolean,
	isDemoPreview: boolean,
	demoChildren: number | undefined,
): number {
	if (hasGuest) return guestChildren ?? 0;
	return isDemoPreview ? (demoChildren ?? 0) : 0;
}

/** `Sábado 12 de septiembre de 2027`, read in UTC like the cover date. */
function formatPassDate(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const date = new Date(value);
	if (isNaN(date.getTime())) return undefined;
	const text = date.toLocaleDateString('es-MX', {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	});
	return text.charAt(0).toUpperCase() + text.slice(1).replace(',', '');
}

/** The first two venues, unless the location is held back until the guest confirms. */
function resolvePassVenues(location: Sections['location']): PassVenue[] {
	if (!location || location.isLocked) return [];
	return location.venues.slice(0, 2).map((venue) => ({
		event: venue.venueEvent,
		time: formatVenueTimeForDisplay(venue.time) ?? undefined,
		name: venue.venueName,
	}));
}

/**
 * Places on the guest's pass: the guest's own cap, else the RSVP cap (or the demo default) with
 * the demo's children, so every surface that shows the pass agrees on the count.
 */
export function resolveGuestPass(
	pageContext: InvitationPageContext,
	isDemoPreview: boolean,
): { maxAllowedAttendees: number; maxAllowedChildren: number } {
	const guestContext = pageContext.guestContext;
	const rsvpSection = pageContext.viewModel.sections.rsvp;
	return {
		maxAllowedAttendees:
			guestContext?.guest.maxAllowedAttendees ??
			rsvpSection?.guestCap ??
			DEFAULT_DEMO_GUEST_CAP,
		maxAllowedChildren: resolvePassChildren(
			guestContext?.guest.maxAllowedChildren,
			Boolean(guestContext),
			isDemoPreview,
			rsvpSection?.demoMaxChildren,
		),
	};
}

type PersonalizedAccessContent = NonNullable<
	NonNullable<InvitationPageContext['viewModel']['sections']['rsvp']>['personalizedAccess']
>;

/** Copy and presentation options the pass takes as-is from its content. */
function pickPassPresentation(access: PersonalizedAccessContent | undefined) {
	return {
		title: access?.title,
		subtitle: access?.subtitle,
		footerText: access?.footerText,
		noteText: access?.noteText,
		passStyle: access?.passStyle,
		checkInQr: access?.checkInQr,
		celebrantLeadWords: access?.celebrantLeadWords,
		showAllVenues: access?.showAllVenues,
	};
}

function renderPersonalizedAccess(pageContext: InvitationPageContext): DescriptorData | null {
	const config = resolvePersonalizedAccessConfig(pageContext);
	if (!config) return null;

	const { isDemoPreview, variant } = config;
	const guestContext = pageContext.guestContext;
	const eventYear = pageContext.viewModel.hero.date
		? new Date(pageContext.viewModel.hero.date).getUTCFullYear().toString()
		: undefined;

	const rsvpSection = pageContext.viewModel.sections.rsvp;
	const access = rsvpSection?.personalizedAccess;

	return {
		component: 'personalized-access' as const,
		props: {
			ticket: access?.ticket,
			guestName: guestContext?.guest.fullName ?? DEMO_GUEST_NAME,
			...resolveGuestPass(pageContext, isDemoPreview),
			eventYear,
			editionMark: pageContext.edition?.mark,
			isDemoPreview,
			variant,
			...pickPassPresentation(access),
			// A client invitation shows the QR only on a guest's own pass: its previews and
			// captures stay as published. Demos keep the decorative code.
			checkInQr:
				Boolean(access?.checkInQr) &&
				(Boolean(pageContext.viewModel.isDemo) || Boolean(guestContext)),
			checkInInviteId: isDemoPreview ? undefined : guestContext?.inviteId,
			celebrant: [pageContext.viewModel.hero.name, pageContext.viewModel.hero.secondaryName]
				.filter(Boolean)
				.join(' & '),
			eventLabel: pageContext.viewModel.hero.label,
			eventDate: formatPassDate(pageContext.viewModel.hero.date),
			venues: resolvePassVenues(pageContext.viewModel.sections.location),
		},
	};
}

function renderRsvpSection(pageContext: InvitationPageContext): DescriptorData | null {
	const { sections, hero } = pageContext.viewModel;

	if (!sections.rsvp) return null;

	const guestContext = pageContext.guestContext;
	const isDemo = pageContext.viewModel.isDemo;
	const rsvpProps = { ...sections.rsvp };

	if (isDemo) {
		const businessPhone = getContactPhone();
		const hasRealBusinessPhone = !isPlaceholderContactPhone(businessPhone);
		if (hasRealBusinessPhone) {
			if (rsvpProps.whatsappConfig) {
				rsvpProps.whatsappConfig = {
					...rsvpProps.whatsappConfig,
					phone: businessPhone,
				};
			}
		} else {
			// No real business contact configured, change RSVP mode to pure API/screen confirmation
			rsvpProps.confirmationMode = 'api';
		}
	}

	return {
		component: 'rsvp' as const,
		props: {
			...rsvpProps,
			celebrantName: hero.name,
			guestCap: guestContext?.guest.maxAllowedAttendees ?? rsvpProps.guestCap,
			initialGuestData: guestContext
				? {
						fullName: guestContext.guest.fullName,
						maxAllowedAttendees: guestContext.guest.maxAllowedAttendees,
						maxAllowedChildren: guestContext.guest.maxAllowedChildren ?? 0,
						inviteId: guestContext.inviteId,
						attendanceStatus: guestContext.guest.attendanceStatus,
						attendeeCount: guestContext.guest.attendeeCount,
						childrenCount: guestContext.guest.childrenCount ?? 0,
						// Only the latest message: resubmitting it unchanged must not append history.
						guestComment: getLatestMessage(guestContext.guest.guestComment),
					}
				: undefined,
			isDemoPreview: pageContext.isDemoPreview ?? false,
			...(pageContext.rsvpWindow
				? {
						rsvpDeadlineLabel: pageContext.rsvpWindow.label,
						rsvpClosed: pageContext.rsvpWindow.closed,
					}
				: {}),
			// Only new invitations carry it, so a legacy one's island props stay as they were.
			...(keepsLegacyRsvpDefaults(pageContext.viewModel.id)
				? {}
				: { defaultCopy: 'usted' as const }),
		},
	};
}

function renderGiftsSection(
	sections: Sections,
	edition: InvitationPageContext['edition'],
): DescriptorData | null {
	if (!sections.gifts) return null;

	const { items: gifts, ...rest } = sections.gifts;

	return {
		component: 'gifts' as const,
		props: {
			...rest,
			gifts,
			editionLabel: edition?.label,
		},
	};
}

/** The only home of `location.indications`; the render plan places it after the location. */
function renderDressCode(
	pageContext: InvitationPageContext,
	closesChapter: boolean,
	nextSectionLink?: LocationProps['nextSectionLink'],
): DescriptorData | null {
	const location = pageContext.viewModel.sections.location;
	if (!location?.indications?.length) return null;
	return {
		component: 'dress-code' as const,
		props: {
			heading: location.indicationsHeading,
			indications: location.indications,
			reference: location.indicationsReference,
			scene: location.indicationsScene,
			variant: location.variant,
			presentation: location.presentation,
			style: location.indicationsStyle,
			layout: location.indicationsLayout,
			nextSectionLink,
			routeScene: hasRouteScene(location),
			footnote: closesChapter && hasStarFootnote(location) ? location.introLede : undefined,
		},
	};
}

/** The star route prints its intro lede as a footnote at the foot of the location chapter. */
function hasStarFootnote(location: SectionData<'location'>): boolean {
	return location.variant === 'star-route' && Boolean(location.introLede);
}

function withoutDressCode(
	location: SectionData<'location'>,
): Omit<SectionData<'location'>, DressCodeFields> {
	const {
		indications: _indications,
		indicationsHeading: _heading,
		indicationsReference: _reference,
		indicationsScene: _scene,
		indicationsStyle: _style,
		indicationsLayout: _layout,
		...rest
	} = location;
	return rest;
}

function locationProps(
	location: SectionData<'location'>,
	dressCodeClosesChapter: boolean,
): Omit<SectionData<'location'>, DressCodeFields> {
	const props = withoutDressCode(location);
	// The footnote moves to the dress code when that section closes the chapter.
	if (dressCodeClosesChapter && hasStarFootnote(location)) {
		return { ...props, introLede: undefined };
	}
	return props;
}

function getMonogram(name: string): string {
	return name
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((n) => n[0])
		.join('')
		.toUpperCase();
}

function renderSection(
	pageContext: InvitationPageContext,
	section: RenderableSectionKey,
	nextSectionLink?: LocationProps['nextSectionLink'],
	dressCodeClosesChapter = false,
): DescriptorData | null {
	const { sections, hero } = pageContext.viewModel;

	switch (section) {
		case 'quote':
			return sections.quote
				? {
						component: 'quote' as const,
						props: sections.quote,
					}
				: null;

		case 'family':
			return sections.family
				? {
						component: 'family' as const,
						props: {
							...sections.family,
							celebrantName: hero.name,
						},
					}
				: null;

		case 'gallery':
			return sections.gallery
				? {
						component: 'gallery' as const,
						props: sections.gallery,
					}
				: null;

		case 'countdown':
			return sections.countdown
				? {
						component: 'countdown' as const,
						props: sections.countdown,
					}
				: null;

		case 'location':
			return sections.location
				? {
						component: 'location' as const,
						props: {
							...locationProps(sections.location, dressCodeClosesChapter),
							nextSectionLink,
						},
					}
				: null;

		case 'itinerary': {
			return sections.itinerary
				? {
						component: 'itinerary' as const,
						props: {
							...sections.itinerary,
							monogram: getMonogram(hero.name),
						},
					}
				: null;
		}

		case 'rsvp':
			return renderRsvpSection(pageContext);

		case 'gifts':
			return renderGiftsSection(sections, pageContext.edition);

		case 'thankYou':
			if (!sections.thankYou) return null;
			{
				const { closingPhrase: _closingPhrase, ...thankYouProps } = sections.thankYou;
				return {
					component: 'thankYou' as const,
					props: thankYouProps,
				};
			}

		case 'memories':
			return sections.memories
				? {
						component: 'memories' as const,
						props: sections.memories,
					}
				: null;
	}
}

function renderBlock(
	pageContext: InvitationPageContext,
	block: InvitationRenderPlanItem,
	index: number,
	renderPlan: InvitationRenderPlanItem[],
): InvitationSectionRenderDescriptor | null {
	const afterInterlude = index > 0 && renderPlan[index - 1].type === 'interlude';
	const metadata = {
		afterInterlude,
		intersection: block.intersection.family,
		intersectionSource: block.intersection.source,
	};
	const motion = pageContext.viewModel.theme.motion;

	switch (block.type) {
		case 'interlude':
			return {
				...renderInterlude(block),
				...metadata,
				reveal: REVEAL_RECIPES.interlude,
			};

		case 'personalized-access':
			return withRenderMetadata(renderPersonalizedAccess(pageContext), metadata, motion);

		case 'dress-code': {
			const closesChapter = closesLocationChapter(pageContext, renderPlan, index);
			return withRenderMetadata(
				renderDressCode(
					pageContext,
					closesChapter,
					closesChapter ? findNextSectionLink(renderPlan, index) : undefined,
				),
				metadata,
				motion,
			);
		}

		case 'section': {
			const handsOverChapter = closesLocationChapter(pageContext, renderPlan, index + 1);
			const nextSectionLink =
				block.section === 'location' && !handsOverChapter
					? findNextSectionLink(renderPlan, index)
					: undefined;

			return withRenderMetadata(
				renderSection(pageContext, block.section, nextSectionLink, handsOverChapter),
				metadata,
				motion,
			);
		}
	}
}

/**
 * The dress code notes were drawn as the end of the location chapter: when their section directly
 * follows the location, the chapter's next-section cue and star footnote close it from there. The card list and
 * the still life are sections of their own, so the cue stays in the location.
 */
function closesLocationChapter(
	pageContext: InvitationPageContext,
	renderPlan: InvitationRenderPlanItem[],
	dressCodeIndex: number,
): boolean {
	const dressCode = renderPlan[dressCodeIndex];
	const previous = renderPlan[dressCodeIndex - 1];
	const layout = pageContext.viewModel.sections.location?.indicationsLayout;
	return (
		dressCode?.type === 'dress-code' &&
		previous?.type === 'section' &&
		previous.section === 'location' &&
		layout !== 'list' &&
		layout !== 'still-life'
	);
}

function isLockedRsvpDescriptor(descriptor: DescriptorData): boolean {
	return (
		descriptor.component === 'rsvp' &&
		descriptor.props.accessMode === 'personalized-only' &&
		!descriptor.props.initialGuestData?.inviteId &&
		!descriptor.props.isDemoPreview
	);
}

function resolveSectionReveal(
	descriptor: DescriptorData,
	motion: ThemeMotionMode | undefined,
): InvitationRevealRecipe {
	if (isLockedRsvpDescriptor(descriptor)) return 'none';
	// Magazine-spread can be taller than the stagger observer threshold on mobile.
	if (descriptor.component === 'gallery' && descriptor.props.variant === 'magazine-spread') {
		return 'none';
	}
	if (motion === 'editorial') return 'editorial';
	if (descriptor.component === 'itinerary' && descriptor.props.variant === 'editorial-ledger') {
		return 'fade-up';
	}
	if (
		descriptor.component === 'family' &&
		(descriptor.props.variant === 'asymmetric-groups' ||
			descriptor.props.variant === 'framed-groups')
	) {
		return 'fade-up';
	}
	return REVEAL_RECIPES[descriptor.component];
}

function withRenderMetadata<T extends DescriptorData>(
	descriptor: T | null,
	metadata: Pick<
		InvitationSectionRenderDescriptor,
		'afterInterlude' | 'intersection' | 'intersectionSource'
	>,
	motion?: ThemeMotionMode,
): InvitationSectionRenderDescriptor | null {
	if (!descriptor) return null;

	const isLockedRsvp = isLockedRsvpDescriptor(descriptor);

	return {
		...descriptor,
		...metadata,
		reveal: resolveSectionReveal(descriptor, motion),
		...(descriptor.component === 'rsvp'
			? { renderMode: isLockedRsvp ? ('locked' as const) : ('interactive' as const) }
			: {}),
	};
}

export function buildInvitationSectionRenderDescriptors(
	pageContext: InvitationPageContext,
): InvitationSectionRenderDescriptor[] {
	return pageContext.renderPlan
		.map((block, index) => renderBlock(pageContext, block, index, pageContext.renderPlan))
		.filter((block): block is InvitationSectionRenderDescriptor => block !== null);
}

function findNextSectionLink(
	renderPlan: InvitationRenderPlanItem[],
	index: number,
): LocationProps['nextSectionLink'] {
	const immediateNext = renderPlan[index + 1];
	if (immediateNext?.type === 'interlude') {
		return undefined;
	}

	for (let nextIndex = index + 1; nextIndex < renderPlan.length; nextIndex += 1) {
		const block = renderPlan[nextIndex];
		if (block.type !== 'section') continue;

		const target = SECTION_NAV_TARGETS[block.section];
		if (target) return target;
	}

	return undefined;
}

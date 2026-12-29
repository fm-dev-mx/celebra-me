import { DEMO_GUEST_NAME } from '@/components/invitation/rsvp-logic';
import { adaptEvent } from '@/lib/adapters/event';
import { resolveBrandingVisibility } from '@/lib/adapters/branding';
import type { InvitationViewModel } from '@/lib/adapters/types';
import { contentDocumentFromEntry, type EventContentEntry } from '@/lib/content/events';
import type { RevealCardData } from '@/lib/invitation/reveal-card';
import type { getInvitationContextByInviteId } from '@/lib/rsvp/services/invitation-context.service';
import { resolveShareDescription } from '@/lib/rsvp/services/shared/share-message-defaults';
import { generateThemeScopedStyles } from '@/lib/invitation/theme-styles.utils';
import {
	resolveInvitationMusicPlayer,
	shouldShowLocalPersonalizedAccessPreview,
	type InvitationMusicPlayerProps,
} from '@/lib/invitation/local-preview-config';
import { buildInvitationRenderPlan } from './render-plan';
import { applyDemoEntry, type DemoEntryChoice } from './demo-entry-catalog';
import { resolveEventEdition } from './event-type-contract';
import type { InvitationRenderPlanItem } from './render-plan';
import { formatHeroTime } from '@/lib/invitation/hero-presentation';
import {
	applyLocationPolicy,
	shouldRedactEnvelopeTeaser,
	redactEnvelopeTeaserWhenLocationLocked,
} from './location-policy';

export type InvitationGuestContext = Awaited<ReturnType<typeof getInvitationContextByInviteId>>;

export interface InvitationPageContext {
	viewModel: InvitationViewModel;
	guestContext?: InvitationGuestContext | null;
	isDemoPreview?: boolean;
	renderPlan: InvitationRenderPlanItem[];
	layout: {
		title: string;
		description: string;
		image: string;
		className?: string;
	};
	wrapper: {
		className: string;
		showEnvelope: boolean;
		dataAttributes: Record<string, string>;
		scopedStyles: string;
	};
	guestName?: string;
	/** Host-set RSVP deadline (client invitations only); absent = no deadline. */
	rsvpWindow?: { label: string; closed: boolean };
	heroTime?: string;
	heroVenueName?: string;
	heroVenueEvent?: string;
	envelope?:
		| (NonNullable<InvitationViewModel['envelope']['data']> & {
				eventSlug: string;
				guestName?: string;
				isDemo: boolean;
				name: string;
				card: RevealCardData;
		  })
		| undefined;
	/** Footer closing phrase; defaults to product phrase. */
	footerClosingPhrase: string;
	/** Edition wording of the event type for editorial variants (absent keeps the XV edition). */
	edition?: { label: string; mark: string };
	musicPlayer?: InvitationMusicPlayerProps;
}

const DEFAULT_FOOTER_CLOSING_PHRASE = 'Con cariño';

export function buildLayoutData(viewModel: InvitationViewModel, guestName: string | undefined) {
	const image = viewModel.sharing?.ogImage ?? viewModel.hero.backgroundImage;
	const imageSrc = typeof image.src === 'string' ? image.src : image.src.src;

	const resolvedDescription =
		viewModel.sharing?.ogDescription?.trim() ||
		viewModel.description?.trim() ||
		resolveShareDescription(undefined, viewModel.title);

	return {
		title: guestName ? `Invitación para ${guestName}` : viewModel.title,
		description: resolvedDescription,
		image: imageSrc,
		className: `layout--${viewModel.theme.preset}`,
	};
}

function buildEnvelopeData(
	showEnvelope: boolean,
	envelope: InvitationViewModel['envelope'],
	eventSlug: string,
	guestName: string | undefined,
	isDemo: boolean,
) {
	if (!showEnvelope || !envelope.data) return undefined;

	return {
		...envelope.data,
		eventSlug,
		isDemo,
		card: {
			...envelope.data.card,
			guestName:
				guestName ?? envelope.data.card.guestName ?? (isDemo ? DEMO_GUEST_NAME : undefined),
		},
	};
}

function pickHeroValue(
	sections: InvitationPageContext['viewModel']['sections'] | undefined,
	field: 'time' | 'venueName' | 'venueEvent',
	venueIndex?: number,
): string | undefined {
	const venues = sections?.location?.venues;
	const venue =
		venueIndex === undefined
			? venues?.find((entry) => entry.isVisible !== false && entry[field])
			: venues?.[venueIndex];
	const val = venue?.isVisible === false ? undefined : venue?.[field];

	if (typeof val === 'string' && val.startsWith('[[PENDIENTE:')) {
		return undefined;
	}

	return val;
}

export function buildPageContextFromViewModel(input: {
	viewModel: InvitationViewModel;
	guestContext?: InvitationGuestContext | null;
	eventType: string;
	screenshotMode?: boolean;
}): InvitationPageContext {
	const { viewModel, guestContext, screenshotMode = false } = input;
	const renderViewModel = applyLocationPolicy({
		viewModel,
		isConfirmedGuest: guestContext?.guest.attendanceStatus === 'confirmed',
	});

	renderViewModel.brandingVisibility = resolveBrandingVisibility({
		isDemo: renderViewModel.isDemo,
		guest: guestContext?.guest ?? null,
		isEventEligibleForGuestBrandingRemoval: guestContext?.brandingRemovalEnabled ?? false,
	});

	const { theme, envelope, sections } = renderViewModel;
	const eventScopeClass = renderViewModel.visualProfileId
		? `event--${renderViewModel.visualProfileId.toLowerCase().replace(/[^a-z0-9-]/g, '-')}`
		: undefined;
	const isDemo = renderViewModel.isDemo;

	const styles = generateThemeScopedStyles(theme, envelope, renderViewModel.id, isDemo);
	const ornamentSetClass = renderViewModel.composition?.ornaments
		? `ornament-set--${renderViewModel.composition.ornaments}`
		: undefined;
	const wrapperClassName = [
		'event-theme-wrapper',
		eventScopeClass,
		theme.themeClass,
		ornamentSetClass,
	]
		.filter(Boolean)
		.join(' ');

	const guestName = guestContext?.guest.fullName;
	const heroTime = formatHeroTime(
		pickHeroValue(sections, 'time', renderViewModel.hero.venueIndex),
		renderViewModel.hero.timeFormat,
	);
	const heroVenueName = pickHeroValue(sections, 'venueName', renderViewModel.hero.venueIndex);
	const heroVenueEvent = pickHeroValue(sections, 'venueEvent', renderViewModel.hero.venueIndex);

	const localAccessPreview = shouldShowLocalPersonalizedAccessPreview();
	const isDemoPreview = (isDemo || screenshotMode || localAccessPreview) && !guestContext;
	const confirmed = guestContext?.guest.attendanceStatus === 'confirmed';
	const shouldRedactEnvelopeLocationTeaser = shouldRedactEnvelopeTeaser({
		originalLocation: viewModel.sections.location,
		postPolicyLocation: sections.location,
		isConfirmed: confirmed,
	});
	const envelopeData = redactEnvelopeTeaserWhenLocationLocked(
		buildEnvelopeData(styles.showEnvelope, envelope, renderViewModel.id, guestName, isDemo),
		shouldRedactEnvelopeLocationTeaser,
	);
	const musicPlayer = resolveInvitationMusicPlayer({
		music: renderViewModel.music,
		envelopeEnabled: renderViewModel.envelope.enabled,
	});

	return {
		guestContext,
		isDemoPreview,
		layout: buildLayoutData(renderViewModel, guestName),
		wrapper: {
			className: wrapperClassName,
			showEnvelope: styles.showEnvelope,
			// The event type lets shared CSS print the edition wording (`_edition-labels.scss`).
			dataAttributes: { ...styles.dataAttributes, 'data-event-type': input.eventType },
			scopedStyles: styles.scopedStyles,
		},
		edition: resolveEventEdition(input.eventType),
		guestName,
		heroTime,
		heroVenueName,
		heroVenueEvent,
		envelope: envelopeData,
		footerClosingPhrase:
			renderViewModel.sections.thankYou?.closingPhrase?.trim() ||
			DEFAULT_FOOTER_CLOSING_PHRASE,
		musicPlayer,
		viewModel: renderViewModel,
		renderPlan: buildInvitationRenderPlan(renderViewModel),
	};
}

export function prepareInvitationPageContext(input: {
	eventEntry: EventContentEntry;
	guestContext?: InvitationGuestContext | null;
	/** Opening a visitor chose inside a demo; absent, the demo keeps its own. */
	demoEntry?: DemoEntryChoice;
}): InvitationPageContext {
	const document = contentDocumentFromEntry(input.eventEntry);
	const viewModel = adaptEvent(
		input.demoEntry ? applyDemoEntry(document, input.demoEntry) : document,
	);

	return buildPageContextFromViewModel({
		viewModel,
		guestContext: input.guestContext,
		eventType: input.eventEntry.data.eventType,
	});
}

export type { InvitationRenderPlanItem };
export { buildInvitationRenderPlan } from './render-plan';

import type { InvitationViewModel } from '@/lib/adapters/types';
import type { InvitationPageContext } from '@/lib/invitation/page-data';
import { resolveEnvelopeDataVariant } from '@/lib/invitation/reveal-card';
import type {
	InvitationCssLoadItem,
	InvitationCssResolverInput,
} from '@/lib/invitation/section-css-resolver-map';

export const DEFERRED_INVITATION_CSS_MEDIA = 'not all';

export interface InvitationStylesheetHeadLink {
	rel: 'stylesheet';
	href: string;
	media?: string;
	deferredCss?: boolean;
	canonicalPath?: string;
}

/** Determine whether the RSVP section renders in locked mode. */
function isLockedRsvpPage(page: InvitationPageContext, viewModel: InvitationViewModel): boolean {
	const rsvp = viewModel.sections.rsvp;
	if (!rsvp) return false;
	return (
		rsvp.accessMode === 'personalized-only' &&
		!page.guestContext?.inviteId &&
		!page.isDemoPreview
	);
}

/** Stylesheets the opening brings; the veil replaces the envelope, so no envelope skin loads. */
function openingCssInput(
	envelope: InvitationPageContext['envelope'],
): Pick<InvitationCssResolverInput, 'envelopeVariant' | 'editorialCover' | 'veilReveal'> {
	const revealVariant = envelope?.revealVariant;
	if (revealVariant === 'veil') return { veilReveal: true };
	return {
		envelopeVariant: resolveEnvelopeDataVariant(revealVariant, envelope?.variant),
		editorialCover:
			revealVariant === 'editorial-cover'
				? (envelope?.coverExperience ?? 'standard')
				: undefined,
	};
}

/** Build the single CSS resolver input shared by Public and Preview routes. */
export function buildInvitationCssResolverInput(input: {
	page: InvitationPageContext;
	viewModel: InvitationViewModel;
}): InvitationCssResolverInput {
	const { page, viewModel } = input;
	return {
		themePreset: viewModel.theme.preset,
		sectionVariants: {
			hero: viewModel.hero.variant,
			thankYou: viewModel.sections.thankYou?.variant,
			gifts: viewModel.sections.gifts?.variant,
			rsvp: viewModel.sections.rsvp?.variant,
			personalizedAccess: viewModel.sections.rsvp?.personalizedAccess?.variant,
			family: viewModel.sections.family?.variant,
			location: viewModel.sections.location?.variant,
			itinerary: viewModel.sections.itinerary?.variant,
			gallery: viewModel.sections.gallery?.variant,
			countdown: viewModel.sections.countdown?.variant,
			quote: viewModel.sections.quote?.variant,
			memories: viewModel.sections.memories?.variant,
		},
		...openingCssInput(page.envelope),
		visualProfileId: viewModel.visualProfileId,
		ornamentSet: viewModel.composition?.ornaments,
		footerVariant: viewModel.composition?.footerVariant,
		isLockedRsvp: isLockedRsvpPage(page, viewModel),
	};
}

export function buildInvitationStylesheetHeadLinks(input: {
	presetUrl?: string;
	plan: readonly InvitationCssLoadItem[];
	forceBlocking?: boolean;
}): InvitationStylesheetHeadLink[] {
	const forceBlocking = Boolean(input.forceBlocking);
	const links: InvitationStylesheetHeadLink[] = [];

	if (input.presetUrl) {
		links.push({ rel: 'stylesheet', href: input.presetUrl });
	}

	for (const item of input.plan) {
		const deferred = !forceBlocking && !item.blocking;
		links.push(
			deferred
				? {
						rel: 'stylesheet',
						href: item.href,
						media: DEFERRED_INVITATION_CSS_MEDIA,
						deferredCss: true,
						canonicalPath: item.canonicalPath,
					}
				: { rel: 'stylesheet', href: item.href, canonicalPath: item.canonicalPath },
		);
	}
	return links;
}

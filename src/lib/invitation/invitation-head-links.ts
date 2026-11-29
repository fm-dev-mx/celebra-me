import type { InvitationPageContext } from '@/lib/invitation/page-data';
import { resolvePresetCssUrl } from '@/lib/invitation/preset-css-resolver';
import {
	resolveInvitationCssLoadPlan,
	resolveSectionBaseCssUrls,
} from '@/lib/invitation/section-css-resolver';
import { buildInvitationCssResolverInput } from '@/lib/invitation/invitation-css-input';
import {
	buildInvitationStylesheetHeadLinks,
	type InvitationStylesheetHeadLink,
} from '@/lib/invitation/invitation-css-head-links';

/** Blocking section base sheets of one invitation page, linked at the start of the body. */
export function buildInvitationSectionBaseHrefs(page: InvitationPageContext): string[] {
	return resolveSectionBaseCssUrls(
		buildInvitationCssResolverInput({ page, viewModel: page.viewModel }),
	);
}

/** Stylesheet head links of one invitation page: preset, section plan and visual profile. */
export function buildInvitationHeadLinks(input: {
	page: InvitationPageContext;
	forceBlocking: boolean;
}): InvitationStylesheetHeadLink[] {
	const { page } = input;
	return buildInvitationStylesheetHeadLinks({
		presetUrl: resolvePresetCssUrl(page.viewModel.theme.preset),
		plan: resolveInvitationCssLoadPlan(
			buildInvitationCssResolverInput({ page, viewModel: page.viewModel }),
		),
		forceBlocking: input.forceBlocking,
	});
}

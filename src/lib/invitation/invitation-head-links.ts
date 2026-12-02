import type { InvitationPageContext } from '@/lib/invitation/page-data';
import {
	buildInvitationFontPreloads,
	type InvitationFontPreloadLink,
} from '@/lib/invitation/font-preload';
import { resolvePresetCssUrl } from '@/lib/invitation/preset-css-resolver';
import { resolveInvitationCssLoadPlan } from '@/lib/invitation/section-css-resolver';
import { buildInvitationCssResolverInput } from '@/lib/invitation/invitation-css-input';
import {
	buildInvitationStylesheetHeadLinks,
	type InvitationStylesheetHeadLink,
} from '@/lib/invitation/invitation-css-head-links';

/**
 * Head links of one invitation page: font preloads for the preset and visual profile, then the
 * preset, section plan and profile stylesheets.
 */
export function buildInvitationHeadLinks(input: {
	page: InvitationPageContext;
	forceBlocking: boolean;
}): Array<InvitationFontPreloadLink | InvitationStylesheetHeadLink> {
	const { page } = input;
	const fonts = buildInvitationFontPreloads({
		preset: page.viewModel.theme.preset,
		visualProfileId: page.viewModel.visualProfileId,
	});
	const stylesheets = buildInvitationStylesheetHeadLinks({
		presetUrl: resolvePresetCssUrl(page.viewModel.theme.preset),
		plan: resolveInvitationCssLoadPlan(
			buildInvitationCssResolverInput({ page, viewModel: page.viewModel }),
		),
		forceBlocking: input.forceBlocking,
	});
	return [...fonts, ...stylesheets];
}

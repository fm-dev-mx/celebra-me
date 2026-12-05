import type { InvitationPageContext } from '@/lib/invitation/page-data';
import {
	buildInvitationFontPreloads,
	type InvitationFontPreloadLink,
} from '@/lib/invitation/font-preload';
import {
	buildInvitationCssResolverInput,
	buildInvitationStylesheetHeadLinks,
	type InvitationStylesheetHeadLink,
} from '@/lib/invitation/invitation-css-head-links';
import { THEME_PRESETS } from '@/lib/theme/theme-contract';
import {
	buildSectionUrlMap,
	buildInvitationProfileUrlMap,
	buildSectionBundleUrlMap,
	buildInvitationFeatureUrlMap,
	SECTION_CONTENT_FEATURE,
	resolveInvitationCssLoadPlan as resolveInvitationCssLoadPlanFromMaps,
	type InvitationCssLoadItem,
	type InvitationCssResolverInput,
} from '@/lib/invitation/section-css-resolver-map';

const presetModules = import.meta.glob('/src/styles/invitation-presets/*.scss', {
	query: '?url',
	eager: true,
}) as Record<string, { default: string }>;

const sectionVariantModules = import.meta.glob('/src/styles/themes/sections/*/_*.scss', {
	query: '?url',
	eager: true,
}) as Record<string, { default: string }>;

const sectionBundleModules = import.meta.glob('/src/styles/invitation-sections-by-preset/*.scss', {
	query: '?url',
	eager: true,
}) as Record<string, { default: string }>;

const invitationProfileModules = import.meta.glob(
	[
		'/src/styles/invitation-profiles/*.scss',
		'/src/invitations/demos/*/profile.scss',
		'/src/invitations/clients/*/profile.scss',
	],
	{
		query: '?url',
		eager: true,
	},
) as Record<string, { default: string }>;

const invitationFeatureModules = import.meta.glob('/src/styles/invitation-features/*.scss', {
	query: '?url',
	eager: true,
}) as Record<string, { default: string }>;

const presetUrlMap: Record<string, string> = {};
for (const [path, mod] of Object.entries(presetModules)) {
	const name =
		path
			.split('/')
			.pop()
			?.replace(/\.scss$/, '') ?? '';
	presetUrlMap[name] = mod.default;
}
const sectionVariantUrlMap = buildSectionUrlMap(sectionVariantModules);
const sectionBundleUrlMap = buildSectionBundleUrlMap(sectionBundleModules);
const invitationProfileUrlMap = buildInvitationProfileUrlMap(invitationProfileModules);
const invitationFeatureUrlMap = buildInvitationFeatureUrlMap(invitationFeatureModules);

// Section components no longer import their styles; without this sheet every section renders bare.
if (!invitationFeatureUrlMap[SECTION_CONTENT_FEATURE]) {
	throw new Error(`Missing invitation feature stylesheet: ${SECTION_CONTENT_FEATURE}`);
}

if (import.meta.env.DEV) {
	for (const preset of THEME_PRESETS) {
		if (!presetUrlMap[preset]) {
			console.warn(
				`[invitation-head-links] Missing entrypoint for preset "${preset}". No file found at src/styles/invitation-presets/${preset}.scss.`,
			);
		}
		if (!sectionBundleUrlMap[preset]) {
			console.warn(
				`[invitation-head-links] Missing section bundle for preset "${preset}". No file found at src/styles/invitation-sections-by-preset/${preset}.scss.`,
			);
		}
	}
}

export function resolvePresetCssUrl(preset: string): string {
	const url = presetUrlMap[preset];
	if (!url) throw new Error(`Missing preset stylesheet entrypoint for "${preset}".`);
	return url;
}

export function resolveInvitationCssLoadPlan(
	input: InvitationCssResolverInput,
): InvitationCssLoadItem[] {
	return resolveInvitationCssLoadPlanFromMaps(
		sectionBundleUrlMap,
		sectionVariantUrlMap,
		input,
		invitationProfileUrlMap,
		invitationFeatureUrlMap,
	);
}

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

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

const sectionVariantUrlMap = buildSectionUrlMap(sectionVariantModules);
const sectionBundleUrlMap = buildSectionBundleUrlMap(sectionBundleModules);
const invitationProfileUrlMap = buildInvitationProfileUrlMap(invitationProfileModules);
const invitationFeatureUrlMap = buildInvitationFeatureUrlMap(invitationFeatureModules);

// Section components no longer import their styles; without this sheet every section renders bare.
if (!invitationFeatureUrlMap[SECTION_CONTENT_FEATURE]) {
	throw new Error(`Missing invitation feature stylesheet: ${SECTION_CONTENT_FEATURE}`);
}

if (import.meta.env.DEV) {
	const map = new Map(Object.entries(sectionBundleUrlMap));
	for (const preset of THEME_PRESETS) {
		if (!map.has(preset)) {
			console.warn(
				`[section-css-resolver] Missing section bundle for preset "${preset}". No file found at src/styles/invitation-sections-by-preset/${preset}.scss.`,
			);
		}
	}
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

import cinzel from '@fontsource-variable/cinzel/files/cinzel-latin-wght-normal.woff2?url';
import bodoniModa from '@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-wght-normal.woff2?url';
import bodoniModaOpsz from '@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2?url';
import cormorantGaramond from '@fontsource-variable/cormorant-garamond/files/cormorant-garamond-latin-wght-normal.woff2?url';
import ebGaramond from '@fontsource-variable/eb-garamond/files/eb-garamond-latin-wght-normal.woff2?url';
import instrumentSans from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import montserrat from '@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?url';
import playfairDisplay from '@fontsource-variable/playfair-display/files/playfair-display-latin-wght-normal.woff2?url';
import parisienne from '@fontsource/parisienne/files/parisienne-latin-400-normal.woff2?url';
import pinyonScript from '@fontsource/pinyon-script/files/pinyon-script-latin-400-normal.woff2?url';
import specialElite from '@fontsource/special-elite/files/special-elite-latin-400-normal.woff2?url';
import theNautigal from '@fontsource/the-nautigal/files/the-nautigal-latin-400-normal.woff2?url';
import { collectFontKeys } from '@/lib/invitation/font-preload-keys';

/**
 * Latin subset of each upright face an invitation stylesheet can request, keyed by the
 * `@fontsource` stylesheet it imports. Italics and the other Unicode subsets are left out on
 * purpose: Spanish text is fully covered by `latin`, and the rest download on demand.
 */
const FONT_PRELOAD_REGISTRY: Readonly<Record<string, readonly string[]>> = {
	'@fontsource-variable/cinzel/index.css': [cinzel],
	'@fontsource-variable/bodoni-moda/index.css': [bodoniModa],
	'@fontsource-variable/bodoni-moda/opsz.css': [bodoniModaOpsz],
	'@fontsource-variable/cormorant-garamond/index.css': [cormorantGaramond],
	'@fontsource-variable/eb-garamond/index.css': [ebGaramond],
	'@fontsource-variable/instrument-sans/index.css': [instrumentSans],
	'@fontsource-variable/montserrat/index.css': [montserrat],
	'@fontsource-variable/playfair-display/index.css': [playfairDisplay],
	'@fontsource/parisienne/400.css': [parisienne],
	'@fontsource/pinyon-script/400.css': [pinyonScript],
	'@fontsource/pinyon-script/index.css': [pinyonScript],
	'@fontsource/special-elite/400.css': [specialElite],
	'@fontsource/the-nautigal/index.css': [theNautigal],
	// Local opt-in sheets in `src/styles/fonts/` that wrap the same files.
	'local:cinzel': [cinzel],
	'local:montserrat-latin': [montserrat],
	'local:parisienne': [parisienne],
	'local:cormorant-garamond': [cormorantGaramond],
	'local:instrument-sans': [instrumentSans],
	'local:pinyon-ampersand': [pinyonScript],
	'local:pinyon-script': [pinyonScript],
};

/** Italic sheets and unknown keys resolve to nothing; duplicates collapse. */
function resolveFontUrls(keys: readonly string[]): string[] {
	const urls = new Set<string>();
	for (const key of keys) for (const url of FONT_PRELOAD_REGISTRY[key] ?? []) urls.add(url);
	return [...urls];
}

const stylesheetSources = import.meta.glob(
	[
		'/src/styles/invitation-presets/*.scss',
		'/src/styles/invitation-profiles/*.scss',
		'/src/invitations/demos/*/profile.scss',
		'/src/invitations/clients/*/profile.scss',
		'/src/invitations/demos/*/composition.scss',
		'/src/invitations/clients/*/composition.scss',
	],
	{ query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

const fontKeysByStylesheet = new Map<string, string[]>();
for (const [path, source] of Object.entries(stylesheetSources)) {
	const segments = path.replace(/\.scss$/, '').split('/');
	// Per-invitation profiles are `<id>/profile.scss`; shared ones are `invitation-profiles/<id>`.
	const name =
		segments.at(-1) === 'profile' || segments.at(-1) === 'composition'
			? `invitation-profiles/${segments.at(-2)}`
			: segments.slice(-2).join('/');
	fontKeysByStylesheet.set(name, [
		...(fontKeysByStylesheet.get(name) ?? []),
		...collectFontKeys(source),
	]);
}

export interface InvitationFontPreloadLink {
	rel: 'preload';
	as: 'font';
	href: string;
	type: 'font/woff2';
	crossorigin: 'anonymous';
}

/** Preload links for the faces the preset and visual profile of an invitation use. */
export function buildInvitationFontPreloads(input: {
	preset: string;
	visualProfileId?: string;
}): InvitationFontPreloadLink[] {
	const keys = [
		...(fontKeysByStylesheet.get(`invitation-presets/${input.preset}`) ?? []),
		...(input.visualProfileId
			? (fontKeysByStylesheet.get(`invitation-profiles/${input.visualProfileId}`) ?? [])
			: []),
	];
	return resolveFontUrls(keys).map((href) => ({
		rel: 'preload',
		as: 'font',
		href,
		type: 'font/woff2',
		crossorigin: 'anonymous',
	}));
}

import { CANONICAL_VARIANT_REGISTRY, type CanonicalVariantSection } from './section-variants';

type CssModule = { default: string };

export type SectionUrlMap = Record<string, Record<string, string>> & {
	/** Exact source path to emitted URL for canonical variant ownership. */
	readonly __canonicalPaths?: Readonly<Record<string, string>>;
};
export type SectionBundleUrlMap = Record<string, string>;
export type InvitationProfileUrlMap = Record<string, string>;
/** Feature sheets by file name: `invitation-features/<name>.scss`. */
export type InvitationFeatureUrlMap = Record<string, string>;

export type InvitationCssResolverInput = {
	themePreset: string;
	sectionVariants?: Partial<Record<CanonicalVariantSection, string>>;
	envelopeVariant?: string;
	visualProfileId?: string;
	/** Edition of the editorial cover reveal; absent when the page opens with an envelope. */
	editorialCover?: 'standard' | 'collector';
	/** Ornament set from `composition.ornaments`. */
	ornamentSet?: string;
	/** Closing variant from `composition.footerVariant`; `standard` needs no sheet. */
	footerVariant?: string;
	/** True when the RSVP section renders in locked mode. */
	isLockedRsvp?: boolean;
};

type InvitationCssOwner =
	| 'section-bundle'
	| 'envelope-reveal'
	| 'section-variant'
	| 'visual-profile'
	| 'editorial-cover'
	| 'ornament-set';

export interface InvitationCssLoadItem {
	href: string;
	owner: InvitationCssOwner;
	/** True when the sheet is required to paint the sealed envelope or hero structural CSS. */
	blocking: boolean;
	/** Canonical source path when this item owns a section variant. */
	canonicalPath?: string;
}

const ENVELOPE_VARIANT_TO_ENTRYPOINT: Record<string, string> = {
	'celestial-letter': 'celestial-letter',
	'disco-night': 'disco-night',
	'ivory-medallion': 'ivory-medallion',
	'night-envelope': 'night-envelope',
	'pocket-fold': 'pocket-fold',
	'satin-filigree': 'satin-filigree',
	'seaside-lineart': 'seaside-lineart',
	'silver-thread': 'silver-thread',
	'storybook-lanterns': 'storybook-lanterns',
	'storybook-butterflies': 'storybook-lanterns',
	'sage-champagne': 'sage-champagne',
	'storybook-emerald': 'storybook-emerald',
	'premiere-floral': 'premiere-floral',
	'luxury-hacienda': 'luxury-hacienda',
	'jewelry-box': 'shared-light',
	'jewelry-box-wedding': 'shared-light',
	'celestial-blue': 'shared-light',
	'enchanted-rose': 'shared-light',
};

export function buildSectionUrlMap(modules: Record<string, CssModule>): SectionUrlMap {
	const sectionUrlMap: SectionUrlMap = {};
	const canonicalPaths: Record<string, string> = {};

	for (const [path, mod] of Object.entries(modules)) {
		const parts = path.split('/');
		const fileName = parts.at(-1);
		const sectionName = parts.at(-2);
		if (!fileName || !sectionName) continue;

		const entrypoint = fileName.replace(/^_/, '').replace(/\.scss$/, '');
		sectionUrlMap[sectionName] ??= {};
		sectionUrlMap[sectionName][entrypoint] = mod.default;
		canonicalPaths[path.replace(/^\/+/, '')] = mod.default;
	}

	Object.defineProperty(sectionUrlMap, '__canonicalPaths', {
		value: canonicalPaths,
		enumerable: false,
		writable: false,
	});
	return sectionUrlMap;
}

export function buildSectionBundleUrlMap(modules: Record<string, CssModule>): SectionBundleUrlMap {
	const sectionBundleUrlMap: SectionBundleUrlMap = {};

	for (const [path, mod] of Object.entries(modules)) {
		const fileName = path.split('/').at(-1);
		if (!fileName) continue;

		const preset = fileName.replace(/\.scss$/, '');
		sectionBundleUrlMap[preset] = mod.default;
	}

	return sectionBundleUrlMap;
}

/**
 * Visual profiles by id: `invitation-profiles/<id>.scss`, or `<id>/profile.scss` inside an
 * invitation folder.
 */
export function buildInvitationProfileUrlMap(
	modules: Record<string, CssModule>,
): SectionBundleUrlMap {
	const profileUrlMap: SectionBundleUrlMap = {};
	for (const [path, mod] of Object.entries(modules)) {
		const segments = path.split('/');
		const fileName = segments.at(-1);
		if (!fileName) continue;
		const profileId =
			fileName === 'profile.scss' ? segments.at(-2) : fileName.replace(/\.scss$/, '');
		if (profileId) profileUrlMap[profileId] = mod.default;
	}
	return profileUrlMap;
}

export function buildInvitationFeatureUrlMap(
	modules: Record<string, CssModule>,
): InvitationFeatureUrlMap {
	return buildSectionBundleUrlMap(modules);
}

/**
 * Sheets that only some pages need, in the order they held inside the shared invitation sheet:
 * the editorial cover (blocking, it paints the opening), its collector edition, then the ornament
 * set, which only dresses the sections and waits like the section bundle.
 */
function resolveFeatureLoadItems(
	featureUrlMap: InvitationFeatureUrlMap,
	input: InvitationCssResolverInput,
): InvitationCssLoadItem[] {
	const items: InvitationCssLoadItem[] = [];
	const add = (name: string, owner: InvitationCssOwner, blocking: boolean) => {
		const href = featureUrlMap[name];
		if (!href) throw new Error(`Missing invitation feature stylesheet: ${name}`);
		items.push({ href, owner, blocking });
	};
	if (input.editorialCover) {
		add('editorial-cover', 'editorial-cover', true);
		if (input.editorialCover === 'collector') {
			add('editorial-cover-collector', 'editorial-cover', true);
		}
	}
	if (input.ornamentSet) add(`ornaments-${input.ornamentSet}`, 'ornament-set', false);
	return items;
}

export function resolveSectionBundleCssUrl(
	sectionBundleUrlMap: SectionBundleUrlMap,
	preset: string,
): string | undefined {
	return sectionBundleUrlMap[preset];
}

export function resolveSectionCssUrl(
	sectionUrlMap: SectionUrlMap,
	section: string,
	presetToEntrypoint: Record<string, string>,
	preset: string,
): string | undefined {
	const entrypoint = presetToEntrypoint[preset];
	if (!entrypoint) return undefined;
	return sectionUrlMap[section]?.[entrypoint];
}

/** Only an explicitly declared visual profile loads; the slug is never an implicit profile. */
function resolveVisualProfileCssUrl(
	profileUrlMap: InvitationProfileUrlMap,
	input: InvitationCssResolverInput,
): string | undefined {
	return input.visualProfileId ? profileUrlMap[input.visualProfileId] : undefined;
}

function resolveSectionVariantLoadItems(
	sectionUrlMap: SectionUrlMap,
	input: InvitationCssResolverInput,
): InvitationCssLoadItem[] {
	return Object.entries(input.sectionVariants ?? {}).flatMap(([section, variant]) => {
		if (!variant) return [];
		const entry = CANONICAL_VARIANT_REGISTRY.find(
			(candidate) => candidate.section === section && candidate.variant === variant,
		);
		if (!entry) {
			throw new Error(`Unknown canonical section variant: ${section}.${variant}`);
		}
		if (entry.cssOwner.startsWith('section-base:')) return [];
		const exactUrl = sectionUrlMap.__canonicalPaths?.[entry.cssOwner];
		if (!exactUrl) {
			throw new Error(`Missing CSS delivery for ${section}.${variant}: ${entry.cssOwner}`);
		}
		return [
			{
				href: exactUrl,
				owner: 'section-variant' as const,
				blocking: section === 'hero' || (section === 'rsvp' && Boolean(input.isLockedRsvp)),
				canonicalPath: entry.cssOwner,
			},
		];
	});
}

/**
 * Section base sheets that carry CSS rules, in the order `themes/sections` forwarded them. Each one
 * loads only when the page has its section.
 */
const SECTION_BASE_SHEETS: ReadonlyArray<{
	section: CanonicalVariantSection;
	/** Set when the sheet belongs to one variant of the section. */
	variant?: string;
	canonicalPath: string;
}> = [
	{ section: 'gallery', canonicalPath: 'src/styles/themes/sections/gallery/_base.scss' },
	{ section: 'hero', canonicalPath: 'src/styles/themes/sections/hero/_base.scss' },
	{
		section: 'personalizedAccess',
		canonicalPath: 'src/styles/themes/sections/personalized-access/_base.scss',
	},
	{
		section: 'personalizedAccess',
		variant: 'ornamented',
		canonicalPath: 'src/styles/themes/sections/personalized-access/_ornamented.scss',
	},
	{ section: 'rsvp', canonicalPath: 'src/styles/themes/sections/rsvp/_base.scss' },
];

/**
 * Base sheets of the sections on the page. They stay out of the head load plan: they must cascade
 * after the preset and variant sheets, so the routes link them at the start of the body.
 */
export function resolveSectionBaseCssUrls(
	sectionUrlMap: SectionUrlMap,
	input: InvitationCssResolverInput,
): string[] {
	return SECTION_BASE_SHEETS.flatMap(({ section, variant, canonicalPath }) => {
		const selected = input.sectionVariants?.[section];
		if (!selected || (variant && selected !== variant)) return [];
		const href = sectionUrlMap.__canonicalPaths?.[canonicalPath];
		if (!href) throw new Error(`Missing CSS delivery for ${section} base: ${canonicalPath}`);
		return [href];
	});
}

/** The footer has no registry entry: its non-standard variants own `footer/_<variant>.scss`. */
function resolveFooterVariantLoadItem(
	sectionUrlMap: SectionUrlMap,
	input: InvitationCssResolverInput,
): InvitationCssLoadItem | undefined {
	const variant = input.footerVariant;
	if (!variant || variant === 'standard') return undefined;
	const canonicalPath = `src/styles/themes/sections/footer/_${variant}.scss`;
	const href = sectionUrlMap.__canonicalPaths?.[canonicalPath];
	if (!href) throw new Error(`Missing CSS delivery for footer.${variant}: ${canonicalPath}`);
	return { href, owner: 'section-variant', blocking: false, canonicalPath };
}

export function resolveInvitationCssLoadPlan(
	sectionBundleUrlMap: SectionBundleUrlMap,
	sectionUrlMap: SectionUrlMap,
	input: InvitationCssResolverInput,
	profileUrlMap: InvitationProfileUrlMap = {},
	featureUrlMap: InvitationFeatureUrlMap = {},
): InvitationCssLoadItem[] {
	const items: InvitationCssLoadItem[] = [];
	const seen = new Set<string>();
	const push = (item: InvitationCssLoadItem | undefined) => {
		if (!item?.href || seen.has(item.href)) return;
		seen.add(item.href);
		items.push(item);
	};

	const bundleUrl = resolveSectionBundleCssUrl(sectionBundleUrlMap, input.themePreset);
	push(bundleUrl ? { href: bundleUrl, owner: 'section-bundle', blocking: false } : undefined);

	if (input.envelopeVariant) {
		const revealUrl = resolveSectionCssUrl(
			sectionUrlMap,
			'reveal',
			ENVELOPE_VARIANT_TO_ENTRYPOINT,
			input.envelopeVariant,
		);
		push(revealUrl ? { href: revealUrl, owner: 'envelope-reveal', blocking: true } : undefined);
	}

	for (const item of resolveSectionVariantLoadItems(sectionUrlMap, input)) {
		push(item);
	}

	push(resolveFooterVariantLoadItem(sectionUrlMap, input));

	const profileUrl = resolveVisualProfileCssUrl(profileUrlMap, input);
	push(profileUrl ? { href: profileUrl, owner: 'visual-profile', blocking: true } : undefined);

	for (const item of resolveFeatureLoadItems(featureUrlMap, input)) {
		push(item);
	}

	return items;
}

import fs from 'node:fs';
import path from 'node:path';
import { compile } from 'sass-embedded';
import { THEME_PRESETS } from '@/lib/theme/theme-contract';

const projectRoot = process.cwd();
const presetsDir = 'src/styles/themes/presets';
const presetsPath = path.join(projectRoot, presetsDir);

// A style file built from a shared recipe in src/styles/tools keeps its declarations in the
// recipe's mixins, so its contracts are read from the CSS it compiles to.
function readStyleSource(relativePath: string): string {
	const absolutePath = path.join(projectRoot, relativePath);
	const source = fs.readFileSync(absolutePath, 'utf8');
	return /@use '(?:\.\.\/)+tools\//.test(source) ? compile(absolutePath).css : source;
}

const interludeContractVariables = [
	'--interlude-bg',
	'--interlude-image-filter',
	'--interlude-overlay-opacity',
	'--interlude-overlay',
] as const;

const familyContractVariables = [
	'--family-bg',
	'--family-panel-bg',
	'--family-panel-border',
	'--family-panel-shadow',
	'--family-accent',
	'--family-text-primary',
	'--family-text-muted',
	'--family-divider',
	'--family-title-font',
	'--family-name-font',
	'--family-media-bg',
	'--family-media-border',
	'--family-media-shadow',
	'--family-media-filter',
] as const;

function expectInterludeContract(content: string): void {
	for (const variableName of interludeContractVariables) {
		expect(content).toContain(variableName);
	}
	expect(content).not.toContain('--interlude-image-scale');
	expect(content).not.toContain('--interlude-overlay-secondary');
	expect(content).not.toContain('src/styles/themes/sections/interlude');
}

function expectFamilyContract(content: string): void {
	for (const variableName of familyContractVariables) {
		expect(content).toContain(variableName);
	}
	expect(content).not.toContain('--family-ledger-display');
	expect(content).not.toContain('--family-container-max-width');
	expect(content).not.toContain('--family-panel-padding');
	expect(content).not.toContain('--family-media-column');
	expect(content).not.toContain('--family-content-column');
	expect(content).not.toContain('--family-connector-size');
	expect(content).not.toContain('src/styles/themes/sections/family');
}

function hasPresetReference(content: string, preset: string): boolean {
	const escapedPreset = preset.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const presetOnlyPattern = new RegExp(`\\b${escapedPreset}\\b`);

	const patterns = [
		new RegExp(`\\.theme-preset--${escapedPreset}\\b`),
		new RegExp(`\\[data-variant=['"]${escapedPreset}['"]\\]`),
		new RegExp(`@use\\s+['"]${escapedPreset}['"]`),
		new RegExp(`url\\([^)]*\\b${escapedPreset}\\b[^)]*\\)`),
	];

	return patterns.some((pattern) => pattern.test(content)) && presetOnlyPattern.test(content);
}

function getTopLevelSelectors(content: string): string[] {
	const withoutImports = content.replace(
		/^\s*@use\s+['"][^'"]+['"](?:\s+as\s+\S+)?\s*;\s*/gm,
		'',
	);
	const withoutComments = withoutImports.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

	const selectors: string[] = [];
	let depth = 0;
	let buffer = '';

	for (const char of withoutComments) {
		if (char === '{') {
			if (depth === 0) {
				const selector = buffer.trim();
				if (selector) selectors.push(selector);
			}
			depth += 1;
			buffer = '';
			continue;
		}

		if (char === '}') {
			depth -= 1;
			buffer = '';
			continue;
		}

		if (depth === 0) {
			buffer += char;
		}
	}

	return selectors;
}

describe('Theme preset token files', () => {
	it('exist for every registered preset', () => {
		for (const preset of THEME_PRESETS) {
			expect(fs.existsSync(path.join(presetsPath, `_${preset}.scss`))).toBe(true);
		}
	});
});

describe('Interlude section contract', () => {
	const interludeContent = fs.readFileSync(
		path.join(projectRoot, 'src/styles/invitation/_interlude.scss'),
		'utf8',
	);

	it('keeps the simplified four-variable visual contract explicit', () => {
		for (const variableName of [
			'--interlude-bg',
			'--interlude-image-filter',
			'--interlude-overlay-opacity',
			'--interlude-overlay',
		]) {
			expect(interludeContent).toContain(variableName);
		}
	});

	it('does not reintroduce retired interlude visual variables', () => {
		expect(interludeContent).not.toContain('--interlude-image-scale');
		expect(interludeContent).not.toContain('--interlude-overlay-secondary');
	});

	it('supports data-height tall variant with a min-height variable', () => {
		expect(interludeContent).toContain("&[data-height='tall']");
		expect(interludeContent).toContain('--interlude-min-height-tall');
	});

	it('defaults scroll-margin-top to the centralized header-offset value', () => {
		expect(interludeContent).toContain('scroll-margin-top: calc(');
		expect(interludeContent).toContain('var(--invitation-header-offset, calc(70px + 1.5rem))');
		expect(interludeContent).toContain('var(--preview-banner-height, 0px)');
		expect(interludeContent).not.toContain('--interlude-scroll-margin-top');
	});
});

describe('Angelic presence theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'angelic-presence');
	const angelicContent = fs.readFileSync(path.join(presetsDir, '_angelic-presence.scss'), 'utf8');

	it('defines the expected theme root scope', () => {
		expect(angelicContent).toContain('.theme-preset--angelic-presence');
	});

	it('does not define top-level selectors outside its theme scope', () => {
		const topLevelSelectors = getTopLevelSelectors(angelicContent);

		expect(topLevelSelectors).toEqual(['.theme-preset--angelic-presence']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(angelicContent, preset)).toBe(false);
		}
	});

	it('does not contain !important', () => {
		expect(angelicContent).not.toContain('!important');
	});

	it('does not reference event-specific content', () => {
		expect(angelicContent).not.toMatch(/\bana-sofia\b/i);
		expect(angelicContent).not.toMatch(/\bquince\b/i);
		expect(angelicContent).not.toMatch(/\bXV\b/);
		expect(angelicContent).not.toMatch(/events[/-]/i);
	});
});

describe('Angelic presence section coverage', () => {
	// Sections intentionally absent (use base section styles):
	//   - header, music (uses base music player contract and preset variables)
	//   - interlude (uses base interlude contract and preset variables)
	//   - location (uses base location contract and preset --location-* variables)
	//   - family (uses base family contract and preset --family-* variables)
	const sectionThemeFiles = [
		'src/styles/themes/sections/hero/_angelic-presence.scss',
		'src/styles/themes/sections/gallery/_angelic-presence.scss',
		'src/styles/themes/sections/countdown/_angelic-presence.scss',
		'src/styles/themes/sections/itinerary/_angelic-presence.scss',
		'src/styles/themes/sections/rsvp/_angelic-presence.scss',
		'src/styles/themes/sections/thank-you/_angelic-presence.scss',
		'src/styles/themes/sections/footer/_angelic-presence.scss',
	];

	it('styles every visible demo section through the shared sacramental mixins', () => {
		const read = (relativePath: string) =>
			fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');
		const mixins =
			read('src/styles/tools/_sacramental-sections.scss') +
			read('src/styles/tools/_sacramental-scenes.scss');
		expect(mixins).toContain('preset: angelic-presence,');
		expect(mixins).toContain('preset: eucharistic-grace,');
		for (const relativePath of sectionThemeFiles) {
			const section = relativePath.split('/').at(-2);
			const content = read(relativePath);
			expect(content).toContain(
				`@include sacramental.${section}(sacramental.$angelic-presence);`,
			);
			expect(read(relativePath.replace('angelic-presence', 'eucharistic-grace'))).toContain(
				`@include sacramental.${section}(sacramental.$eucharistic-grace);`,
			);
			expect(mixins).toContain(`@mixin ${section}($p) {`);
		}
		expect(mixins).toContain('.theme-preset--#{$preset}');
		expect(mixins).not.toContain("[data-variant='angelic-presence']");
	});

	it('styles location through the base location contract', () => {
		const angelicContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_angelic-presence.scss'),
			'utf8',
		);

		expect(angelicContent).toContain('--location-bg');
		expect(angelicContent).toContain('--location-card-bg');
		expect(angelicContent).toContain('--location-image-aspect-ratio');
		expect(angelicContent).toContain('--location-nav-bg');
		expect(angelicContent).toContain('--location-indications-grid-template');
	});

	it('styles interludes through the base interlude contract', () => {
		const angelicContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_angelic-presence.scss'),
			'utf8',
		);

		expectInterludeContract(angelicContent);
	});

	it('styles family through the base family contract', () => {
		const angelicContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_angelic-presence.scss'),
			'utf8',
		);

		expectFamilyContract(angelicContent);
	});

	it('does not duplicate the base scroll-margin default', () => {
		const angelicContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_angelic-presence.scss'),
			'utf8',
		);

		expect(angelicContent).not.toContain('--interlude-scroll-margin-top');
	});
});

describe('Celestial blue theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'celestial-blue');
	const celestialContent = fs.readFileSync(path.join(presetsDir, '_celestial-blue.scss'), 'utf8');

	it('defines the expected theme root scope', () => {
		expect(celestialContent).toContain('.theme-preset--celestial-blue');
	});

	it('does not define top-level selectors outside its theme scope', () => {
		const topLevelSelectors = getTopLevelSelectors(celestialContent);

		expect(topLevelSelectors).toEqual(['.theme-preset--celestial-blue']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(celestialContent, preset)).toBe(false);
		}
	});

	it('does not contain !important', () => {
		expect(celestialContent).not.toContain('!important');
	});
});

describe('Celestial blue section coverage', () => {
	// Sections intentionally absent (use base section styles):
	//   - location (uses base location contract and preset --location-* variables)
	//   - family (uses base family contract and preset --family-* variables)
	const sectionThemeFiles = [
		'src/styles/themes/sections/hero/_celestial-blue.scss',
		'src/styles/themes/sections/countdown/_celestial-blue.scss',
		'src/styles/themes/sections/rsvp/_celestial-blue.scss',
		'src/styles/themes/sections/thank-you/_celestial-blue.scss',
	];

	it('styles every visible section with celestial-blue selectors', () => {
		for (const relativePath of sectionThemeFiles) {
			const filePath = path.join(projectRoot, relativePath);
			const content = fs.readFileSync(filePath, 'utf8');
			expect(
				content.includes('.theme-preset--celestial-blue') ||
					content.includes("[data-theme-preset='celestial-blue']"),
			).toBe(true);
			expect(content).not.toContain("[data-variant='celestial-blue']");
		}
	});

	it('owns paper itinerary structure under the timeline-paper behavior module', () => {
		const behavior = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/sections/itinerary/_timeline-paper.scss'),
			'utf8',
		);
		expect(behavior).toContain("[data-variant='timeline-paper']");
		expect(behavior).not.toContain("[data-variant='celestial-blue']");
	});

	it('styles location through the base location contract', () => {
		const celestialContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_celestial-blue.scss'),
			'utf8',
		);

		expect(celestialContent).toContain('--location-bg');
		expect(celestialContent).toContain('--location-card-bg');
		expect(celestialContent).toContain('--location-image-aspect-ratio');
		expect(celestialContent).toContain('--location-nav-bg');
		expect(celestialContent).toContain('--location-indications-grid-template');
	});

	it('styles interludes through the base interlude contract', () => {
		const celestialContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_celestial-blue.scss'),
			'utf8',
		);

		expectInterludeContract(celestialContent);
	});

	it('styles family through the base family contract', () => {
		const celestialContent = fs.readFileSync(
			path.join(projectRoot, 'src/styles/themes/presets/_celestial-blue.scss'),
			'utf8',
		);

		expectFamilyContract(celestialContent);
	});
});

describe('Enchanted rose theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'enchanted-rose');
	const enchantedContent = fs.readFileSync(path.join(presetsDir, '_enchanted-rose.scss'), 'utf8');

	it('defines the expected theme root scope', () => {
		expect(enchantedContent).toContain('.theme-preset--enchanted-rose');
	});

	it('does not define top-level selectors outside its theme scope', () => {
		const topLevelSelectors = getTopLevelSelectors(enchantedContent);

		expect(topLevelSelectors).toEqual(['.theme-preset--enchanted-rose']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(enchantedContent, preset)).toBe(false);
		}
	});

	it('does not contain !important', () => {
		expect(enchantedContent).not.toContain('!important');
	});
});

describe('Enchanted rose section coverage', () => {
	// Sections intentionally absent (use base section styles and preset variables):
	//   - location, family, gifts, quote, interlude, music, personalized-access, footer
	//   - header, countdown, itinerary until concrete selector work is needed
	const sectionThemeFiles = [
		'src/styles/themes/sections/hero/_enchanted-rose.scss',
		'src/styles/themes/sections/rsvp/_enchanted-rose.scss',
	];
	const enchantedContent = fs.readFileSync(
		path.join(projectRoot, 'src/styles/themes/presets/_enchanted-rose.scss'),
		'utf8',
	);
	const enchantedHeroContent = fs.readFileSync(
		path.join(projectRoot, 'src/styles/themes/sections/hero/_enchanted-rose.scss'),
		'utf8',
	);

	it('styles every intentionally created section with enchanted-rose selectors', () => {
		for (const relativePath of sectionThemeFiles) {
			const filePath = path.join(projectRoot, relativePath);
			const content = fs.readFileSync(filePath, 'utf8');
			expect(content).toContain('.theme-preset--enchanted-rose');
			expect(content).not.toContain("[data-variant='enchanted-rose']");
		}
	});

	it('styles location through the base location contract', () => {
		expect(enchantedContent).toContain('--location-bg');
		expect(enchantedContent).toContain('--location-card-bg');
		expect(enchantedContent).toContain('--location-image-aspect-ratio');
		expect(enchantedContent).toContain('--location-nav-bg');
		expect(enchantedContent).toContain('--location-indications-grid-template');
	});

	it('styles interludes through the base interlude contract', () => {
		expectInterludeContract(enchantedContent);
	});

	it('styles family through the base family contract', () => {
		expectFamilyContract(enchantedContent);
	});

	it('keeps the hero image on the responsive focal-point contract', () => {
		expect(enchantedHeroContent).toContain(
			'object-position: var(--hero-focal-point, var(--hero-focal-point-default, center 32%))',
		);
		expect(enchantedHeroContent).not.toContain(
			'object-position: var(--hero-focal-point-default, center 32%)',
		);
	});

	it('does not re-introduce removed selectors/variables', () => {
		expect(enchantedContent).not.toContain('.enchanted-rose');
		expect(enchantedContent).not.toContain('.theme-enchanted-rose');
		expect(enchantedContent).not.toContain('--font-enchanted-display');
		expect(enchantedContent).not.toContain('--enchanted-navy');
		expect(enchantedContent).not.toContain('--enchanted-pink');
		expect(enchantedContent).not.toContain('--enchanted-gold');
	});
});

describe('Family section contract', () => {
	// editorial-magazine still styles Family from its own section partial instead of tokens.
	const presetsWithFamilyPartial = new Set(['editorial-magazine']);

	it('styles family through preset variables for all active presets', () => {
		for (const preset of THEME_PRESETS) {
			if (presetsWithFamilyPartial.has(preset)) {
				expect(
					fs.existsSync(
						path.join(projectRoot, `src/styles/themes/sections/family/_${preset}.scss`),
					),
				).toBe(true);
				continue;
			}
			const presetContent = readStyleSource(path.join(presetsDir, `_${preset}.scss`));
			expectFamilyContract(presetContent);
		}
	});
});

describe('Luxury hacienda interlude contract', () => {
	const luxuryContent = fs.readFileSync(
		path.join(projectRoot, 'src/styles/themes/presets/_luxury-hacienda.scss'),
		'utf8',
	);

	it('uses the standard --interlude-image-filter contract variable', () => {
		expect(luxuryContent).toContain('--interlude-image-filter');
	});

	it('does not use the disconnected legacy filter variable', () => {
		expect(luxuryContent).not.toContain('--theme-image-filter-interlude');
	});
});

describe('Storybook shared recipe', () => {
	const storybookPresets = ['storybook-emerald', 'storybook-lilac', 'storybook-blush'];
	const read = (relativePath: string) =>
		fs.readFileSync(path.join(projectRoot, relativePath), 'utf8');

	it('builds every storybook preset and theme shell from the shared storybook mixins', () => {
		const recipe = read('src/styles/tools/_storybook.scss');
		expect(recipe).toContain('@mixin preset($p) {');
		expect(recipe).toContain('@mixin theme-shell($p) {');
		expect(recipe).toContain('.theme-preset--#{$preset}');
		for (const preset of storybookPresets) {
			expect(recipe).toContain(`preset: ${preset},`);
			expect(read(`${presetsDir}/_${preset}.scss`)).toContain(
				`@include storybook.preset(storybook.$${preset}) {`,
			);
			expect(read(`src/styles/themes/sections/theme-shell/_${preset}.scss`)).toContain(
				`@include storybook.theme-shell(storybook.$${preset});`,
			);
		}
	});
});

describe('Storybook lilac theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'storybook-lilac');
	const storybookContent = readStyleSource(path.join(presetsDir, '_storybook-lilac.scss'));

	it('defines the expected theme root scope only', () => {
		expect(getTopLevelSelectors(storybookContent)).toEqual(['.theme-preset--storybook-lilac']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(storybookContent, preset)).toBe(false);
		}
	});

	it('does not contain !important or event-specific content', () => {
		expect(storybookContent).not.toContain('!important');
		expect(storybookContent).not.toMatch(/\bamerica\b/i);
		expect(storybookContent).not.toMatch(/\bXV\b/);
		expect(storybookContent).not.toMatch(/events[/-]/i);
	});

	it('styles interludes, family and location through the base contracts', () => {
		expectInterludeContract(storybookContent);
		expectFamilyContract(storybookContent);
		expect(storybookContent).toContain('--location-bg');
		expect(storybookContent).toContain('--location-indications-grid-template');
	});

	it('paints its night band through tokens on section kinds, never through geometry', () => {
		const shell = readStyleSource(
			'src/styles/themes/sections/theme-shell/_storybook-lilac.scss',
		);
		expect(shell).toMatch(/\[data-section-kind='?countdown'?\]/);
		expect(shell).toContain('--section-band-paper');
		const declarations = shell
			.replace(/\/\/.*$/gm, '')
			.split(/[;{}]/)
			.map((part) => part.trim())
			.filter((part) => /^[a-z-]+\s*:/.test(part));
		expect(declarations.filter((part) => !part.startsWith('--'))).toEqual([]);
	});

	it('ships an entrypoint and a section bundle without preset-named section rules', () => {
		const entry = fs.readFileSync(
			path.join(projectRoot, 'src/styles/invitation-presets/storybook-lilac.scss'),
			'utf8',
		);
		const bundle = fs.readFileSync(
			path.join(projectRoot, 'src/styles/invitation-sections-by-preset/storybook-lilac.scss'),
			'utf8',
		);
		expect(entry).toContain("@use '../themes/presets/storybook-lilac'");
		expect(bundle).not.toContain('.theme-preset--storybook-lilac');
	});
});

describe('Sage champagne theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'sage-champagne');
	const sageContent = fs.readFileSync(path.join(presetsDir, '_sage-champagne.scss'), 'utf8');
	const ownFiles = [
		`${presetsDir}/_sage-champagne.scss`,
		'src/styles/themes/sections/theme-shell/_sage-champagne.scss',
		'src/styles/themes/sections/reveal/_sage-champagne.scss',
		'src/styles/invitation-presets/sage-champagne.scss',
		'src/styles/invitation-sections-by-preset/sage-champagne.scss',
		'src/invitations/demos/demo-xv-serenata/profile.scss',
	];
	// America and the «Jardín de luz» demo keep their own preset; none of their files may learn
	// about the new one.
	const protectedFiles = [
		`${presetsDir}/_storybook-lilac.scss`,
		'src/styles/themes/sections/theme-shell/_storybook-lilac.scss',
		'src/styles/invitation-presets/storybook-lilac.scss',
		'src/styles/invitation-sections-by-preset/storybook-lilac.scss',
		'src/styles/invitation-profiles/america.scss',
		'src/invitations/demos/demo-xv-lantern-garden/profile.scss',
		'src/invitations/demos/demo-xv-lantern-garden/content.json',
		'src/invitations/demos/demo-xv-lantern-garden/invitation.ts',
	];
	const read = (file: string) => fs.readFileSync(path.join(projectRoot, file), 'utf8');

	it('defines the expected theme root scope only', () => {
		expect(getTopLevelSelectors(sageContent)).toEqual(['.theme-preset--sage-champagne']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(sageContent, preset)).toBe(false);
		}
	});

	it('does not contain !important or event-specific content', () => {
		expect(sageContent).not.toContain('!important');
		expect(sageContent).not.toMatch(/\bXV\b/);
		expect(sageContent).not.toMatch(/events[/-]/i);
	});

	it('styles interludes, family and location through the base contracts', () => {
		expectInterludeContract(sageContent);
		expectFamilyContract(sageContent);
		expect(sageContent).toContain('--location-bg');
		expect(sageContent).toContain('--location-indications-grid-template');
	});

	it('paints its night band through tokens on section kinds, never through geometry', () => {
		const shell = read('src/styles/themes/sections/theme-shell/_sage-champagne.scss');
		expect(shell).toMatch(/\[data-section-kind='?countdown'?\]/);
		const declarations = shell
			.replace(/\/\/.*$/gm, '')
			.split(/[;{}]/)
			.map((part) => part.trim())
			.filter((part) => /^[a-z-]+\s*:/.test(part));
		expect(declarations.filter((part) => !part.startsWith('--'))).toEqual([]);
	});

	it('scopes its envelope skin to its own variant', () => {
		const reveal = read('src/styles/themes/sections/reveal/_sage-champagne.scss');
		expect(getTopLevelSelectors(reveal)).toEqual([
			".envelope-wrapper[data-variant='sage-champagne']",
		]);
	});

	it('borrows no identity from America or the lantern garden demo', () => {
		for (const file of ownFiles) {
			const source = read(file);
			expect({
				file,
				match:
					source.match(
						/america|storybook|lilac|lantern-garden|braid|tower|corona/i,
					)?.[0] ?? null,
			}).toEqual({ file, match: null });
		}
	});

	it('leaves the storybook lilac preset, America and the lantern garden demo unaware of it', () => {
		for (const file of protectedFiles) {
			const source = read(file);
			expect({ file, match: source.match(/sage-champagne|serenata/i)?.[0] ?? null }).toEqual({
				file,
				match: null,
			});
		}
	});
});

describe('Storybook emerald theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'storybook-emerald');
	const emeraldContent = readStyleSource(path.join(presetsDir, '_storybook-emerald.scss'));
	const ownFiles = [
		`${presetsDir}/_storybook-emerald.scss`,
		'src/styles/themes/sections/theme-shell/_storybook-emerald.scss',
		'src/styles/themes/sections/reveal/_storybook-emerald.scss',
		'src/styles/invitation-presets/storybook-emerald.scss',
		'src/styles/invitation-sections-by-preset/storybook-emerald.scss',
		'src/invitations/clients/andrea/profile.scss',
	];
	// The emerald preset is a sibling of the lilac one, not a variant of it: the lilac preset and
	// America keep their files untouched.
	const protectedFiles = [
		`${presetsDir}/_storybook-lilac.scss`,
		'src/styles/themes/sections/theme-shell/_storybook-lilac.scss',
		'src/styles/invitation-presets/storybook-lilac.scss',
		'src/styles/invitation-sections-by-preset/storybook-lilac.scss',
		'src/styles/invitation-profiles/america.scss',
	];
	const read = (file: string) => fs.readFileSync(path.join(projectRoot, file), 'utf8');

	it('defines the expected theme root scope only', () => {
		expect(getTopLevelSelectors(emeraldContent)).toEqual(['.theme-preset--storybook-emerald']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(emeraldContent, preset)).toBe(false);
		}
	});

	it('does not contain !important or event-specific content', () => {
		expect(emeraldContent).not.toContain('!important');
		expect(emeraldContent).not.toMatch(/\bXV\b/);
		expect(emeraldContent).not.toMatch(/events[/-]/i);
	});

	it('styles interludes, family and location through the base contracts', () => {
		expectInterludeContract(emeraldContent);
		expectFamilyContract(emeraldContent);
		expect(emeraldContent).toContain('--location-bg');
		expect(emeraldContent).toContain('--location-indications-grid-template');
	});

	it('paints its night band through tokens on section kinds, never through geometry', () => {
		const shell = readStyleSource(
			'src/styles/themes/sections/theme-shell/_storybook-emerald.scss',
		);
		expect(shell).toMatch(/\[data-section-kind='?countdown'?\]/);
		const declarations = shell
			.replace(/\/\/.*$/gm, '')
			.split(/[;{}]/)
			.map((part) => part.trim())
			.filter((part) => /^[a-z-]+\s*:/.test(part));
		expect(declarations.filter((part) => !part.startsWith('--'))).toEqual([]);
	});

	it('scopes its envelope skin to its own variant', () => {
		const reveal = read('src/styles/themes/sections/reveal/_storybook-emerald.scss');
		expect(getTopLevelSelectors(reveal)).toEqual([
			".envelope-wrapper[data-variant='storybook-emerald']",
		]);
	});

	it('borrows no identity from the lilac preset or America', () => {
		for (const file of ownFiles) {
			const source = read(file);
			expect({
				file,
				match:
					source.match(/america|lilac|violet|lantern-garden|candle|blush/i)?.[0] ?? null,
			}).toEqual({ file, match: null });
		}
	});

	it('leaves the storybook lilac preset and America unaware of it', () => {
		for (const file of protectedFiles) {
			const source = read(file);
			expect({ file, match: source.match(/emerald|butterfl/i)?.[0] ?? null }).toEqual({
				file,
				match: null,
			});
		}
	});
});

describe('Storybook blush theme isolation', () => {
	const otherPresets = THEME_PRESETS.filter((preset) => preset !== 'storybook-blush');
	const blushContent = readStyleSource(path.join(presetsDir, '_storybook-blush.scss'));
	const read = (file: string) => fs.readFileSync(path.join(projectRoot, file), 'utf8');
	it('defines the expected theme root scope only', () => {
		expect(getTopLevelSelectors(blushContent)).toEqual(['.theme-preset--storybook-blush']);
	});

	it('does not reference other registered presets', () => {
		for (const preset of otherPresets) {
			expect(hasPresetReference(blushContent, preset)).toBe(false);
		}
	});

	it('does not contain !important or event-specific content', () => {
		expect(blushContent).not.toContain('!important');
		expect(blushContent).not.toMatch(/\bXV\b/);
		expect(blushContent).not.toMatch(/events[/-]/i);
	});

	it('styles interludes, family and location through the base contracts', () => {
		expectInterludeContract(blushContent);
		expectFamilyContract(blushContent);
		expect(blushContent).toContain('--location-bg');
		expect(blushContent).toContain('--location-indications-grid-template');
	});

	it('paints its night band through tokens on section kinds, never through geometry', () => {
		const shell = readStyleSource(
			'src/styles/themes/sections/theme-shell/_storybook-blush.scss',
		);
		expect(shell).toMatch(/\[data-section-kind='?countdown'?\]/);
		const declarations = shell
			.replace(/\/\/.*$/gm, '')
			.split(/[;{}]/)
			.map((part) => part.trim())
			.filter((part) => /^[a-z-]+\s*:/.test(part));
		expect(declarations.filter((part) => !part.startsWith('--'))).toEqual([]);
	});

	it('leaves the emerald preset and Andrea unaware of it', () => {
		for (const file of [
			`${presetsDir}/_storybook-emerald.scss`,
			'src/styles/themes/sections/theme-shell/_storybook-emerald.scss',
			'src/invitations/clients/andrea/profile.scss',
		]) {
			expect({ file, match: read(file).match(/blush/i)?.[0] ?? null }).toEqual({
				file,
				match: null,
			});
		}
	});
});

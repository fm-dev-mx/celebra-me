import fs from 'node:fs';
import path from 'node:path';
import { compile } from 'sass-embedded';

const INVITATIONS_DIR = path.join(process.cwd(), 'src/invitations');
const DEMO_DIR = path.join(INVITATIONS_DIR, 'demos/demo-boda-anil');
const css = compile(path.join(DEMO_DIR, 'composition.scss')).css;
const profile = compile(path.join(DEMO_DIR, 'profile.scss')).css;

/** Declarations of every rule whose selector ends in `suffix`. */
function declarations(suffix: string): string {
	return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
		.filter(([, selector]) => selector.trim().endsWith(suffix))
		.map(([, , body]) => body)
		.join('\n');
}

/** Value of a custom property declared in the demo profile. */
function token(name: string): string {
	return new RegExp(`${name}:\\s*([^;]+);`, 'u').exec(profile)?.[1] ?? '';
}

describe('talavera strip of the Añil demo', () => {
	it('heads the family page and the countdown with art that exists on disk', () => {
		expect(token('--framed-groups-sprig')).toBe('var(--anil-talavera-strip)');
		expect(token('--framed-scene-sprig')).toBe('var(--anil-talavera-stencil)');

		for (const name of ['--anil-talavera-strip', '--anil-talavera-stencil']) {
			const file = /url\(["']?([^"')]+)/u.exec(token(name))?.[1] ?? '';
			expect(fs.readFileSync(path.join(DEMO_DIR, file), 'utf8')).toContain(
				'viewBox="0 0 400 100"',
			);
		}
	});

	it.each(['.family__header-divider', '.countdown-container::before'])(
		'draws four square tiles on %s',
		(suffix) => {
			expect(declarations(suffix)).toMatch(/width: 9rem;\s*aspect-ratio: 4;/u);
		},
	);

	it('keeps the strip straight, also while it is being laid', () => {
		expect(declarations('.family__header-divider')).toContain('rotate: none');
		expect(css).toContain('animation-name: anil-lay-tiles');
		expect(/@keyframes anil-lay-tiles \{(?:[^{}]*\{[^{}]*\})+/u.exec(css)?.[0]).not.toContain(
			'rotate',
		);
	});

	it('only lays the tiles for visitors who accept motion', () => {
		const beforeAnimation = css.slice(0, css.indexOf('animation-name: anil-lay-tiles'));
		expect(beforeAnimation.slice(beforeAnimation.lastIndexOf('@media'))).toMatch(
			/^@media \(prefers-reduced-motion: no-preference\)/u,
		);
	});

	it.each(['adriana-e-israel', 'daniela-y-david'])('stays out of the published %s', (slug) => {
		for (const sheet of ['profile.scss', 'composition.scss']) {
			const file = path.join(INVITATIONS_DIR, 'clients', slug, sheet);
			expect(fs.readFileSync(file, 'utf8')).not.toContain('talavera');
		}
	});
});

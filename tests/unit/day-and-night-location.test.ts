import fs from 'node:fs';
import path from 'node:path';
import { compile } from 'sass-embedded';

const INVITATIONS_DIR = path.join(process.cwd(), 'src/invitations');
const css = compile(path.join(INVITATIONS_DIR, 'demos/demo-boda-anil/composition.scss')).css;

/** Declarations of the first rule whose selector ends in `suffix`. */
function declarations(suffix: string): string {
	const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)];
	return rules.find(([, selector]) => selector.trim().endsWith(suffix))?.[2] ?? '';
}

describe('day-and-night location of the Añil demo', () => {
	it('releases the pinned stretch so both venues share the screen', () => {
		expect(declarations('[data-section-kind=location]:has(#event-location)')).toContain(
			'height: auto',
		);
		expect(declarations('#event-location')).toContain('position: relative');
		expect(css).not.toContain('anil-pinned-ceremony');
	});

	it('stacks both venues in their own cell, always visible', () => {
		const entry = declarations('#event-location .event-location__program-entry');
		expect(entry).toContain('grid-area: auto');
		expect(entry).toContain('animation: none');
	});

	it('covers the countdown pinned underneath with the location and the dress code together', () => {
		expect(declarations('#event-location')).toContain('min-height: calc(100svh - 13rem)');
		expect(declarations('#codigo-vestimenta')).toContain('min-height: 13rem');
	});

	it('lets the city wrap below 360px instead of clipping it', () => {
		expect(declarations('#event-location .event-location__lede')).not.toContain('nowrap');
		expect(css).toMatch(
			/@media \(width >= 360px\) \{[^{}]*\.event-location__lede \{\s*white-space: nowrap/u,
		);
	});

	it.each(['adriana-e-israel', 'daniela-y-david'])(
		'leaves the published location of %s on its pinned program',
		(slug) => {
			const file = path.join(INVITATIONS_DIR, 'clients', slug, 'composition.scss');
			expect(fs.readFileSync(file, 'utf8')).not.toContain('day-and-night-location');
		},
	);
});

import fs from 'node:fs';
import path from 'node:path';

import { compile } from 'sass-embedded';

/**
 * The landing's swipe rows (the «Cómo funciona» steps and the testimonials) hide their scrollbar
 * through the shared `hide-scrollbar` mixin instead of repeating its declarations by hand.
 */
const SWIPE_ROWS = [
	{ file: 'src/styles/home/_landing-steps.scss', selector: '.landing-steps__list' },
	{ file: 'src/styles/home/_landing-testimonials.scss', selector: '.landing-quotes__list' },
];

describe.each(SWIPE_ROWS)('landing swipe row scrollbar in $file', ({ file, selector }) => {
	const fullPath = path.join(process.cwd(), file);
	const source = fs.readFileSync(fullPath, 'utf8');

	it('uses the shared mixin instead of hand-written declarations', () => {
		expect(source).not.toMatch(/scrollbar-width\s*:/u);
		expect(source).not.toMatch(/::-webkit-scrollbar/u);
		expect(source.match(/@include mixins\.hide-scrollbar;/gu)).toHaveLength(1);
	});

	it('still emits the hiding declarations for the row', () => {
		const { css } = compile(fullPath);
		const rules = (pattern: RegExp) =>
			[...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
				.filter((m) => pattern.test(m[2]))
				.map((m) => m[1].trim());
		expect(rules(/scrollbar-width: none;/u)).toEqual([selector]);
		expect(rules(/display: none;/u)).toContain(`${selector}::-webkit-scrollbar`);
	});
});

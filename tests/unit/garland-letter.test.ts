import fs from 'node:fs';
import path from 'node:path';
import { compile } from 'sass-embedded';

const INVITATIONS_DIR = path.join(process.cwd(), 'src/invitations');
const css = compile(path.join(INVITATIONS_DIR, 'demos/demo-xv-serenata/composition.scss')).css;

/** Declarations of the first rule whose selector ends in `suffix`. */
function declarations(suffix: string): string {
	const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)];
	return rules.find(([, selector]) => selector.trim().endsWith(suffix))?.[2] ?? '';
}

describe('garland letter of the Serenata envelope', () => {
	it('crops the photograph instead of scrolling it inside the letter', () => {
		expect(declarations('.invitation-reveal-card__inner')).toContain('overflow: hidden');
	});

	it("keeps the cover's proportions in the window the photograph flies from", () => {
		// Without it the photograph's own height wins over the aspect ratio set by EnvelopeReveal.
		expect(declarations('.night-envelope-window')).toContain('min-height: 0');
	});

	it('hides the guest name and keeps the night while the photograph grows', () => {
		expect(declarations('.is-handing-off .envelope-guest-external')).toContain('opacity: 0%');
		expect(declarations('.is-handing-off::before')).toContain('opacity: 100%');
	});

	it('stays inside the Serenata demo', () => {
		const users = fs
			.readdirSync(INVITATIONS_DIR, { recursive: true, encoding: 'utf8' })
			.filter((file) => file.endsWith('.scss'))
			.filter((file) =>
				fs
					.readFileSync(path.join(INVITATIONS_DIR, file), 'utf8')
					.includes('garland-letter'),
			)
			.map((file) => file.split(path.sep).join('/'));

		expect(users).toEqual(['demos/demo-xv-serenata/composition.scss']);
	});
});

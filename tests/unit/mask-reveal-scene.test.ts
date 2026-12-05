import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const scss = readFileSync(resolve(root, 'src/styles/invitation/scenes/_mask-reveal.scss'), 'utf8');
const markup = readFileSync(
	resolve(root, 'src/components/invitation/MaskRevealScene.astro'),
	'utf8',
);

describe('mask-reveal scene contract', () => {
	it('moves only through the allowed scene properties', () => {
		const keyframes = [...scss.matchAll(/@keyframes [\w-]+ \{([\s\S]*?)\n\}/g)].map(
			(match) => match[1],
		);
		const properties = new Set(
			keyframes.flatMap((body) => [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1])),
		);

		expect(keyframes).toHaveLength(3);
		expect([...properties].sort()).toEqual(['clip-path', 'opacity', 'scale', 'translate']);
	});

	it('uses svh and clip, never vh units or hidden overflow', () => {
		expect(scss).not.toMatch(/\d\s*vh\b/);
		expect(scss).not.toMatch(/overflow:\s*(hidden|auto)/);
	});

	it('animates only through the scene mixins that gate on motion preference and support', () => {
		expect(scss).toContain('scene.timeline');
		expect(scss).toContain('scene.scripted');
	});

	it('builds on ScrollScene and SplitWords without extra script', () => {
		expect(markup).toContain("import ScrollScene from './ScrollScene.astro'");
		expect(markup).toContain("import SplitWords from './SplitWords.astro'");
		expect(markup).not.toMatch(/<script/);
	});
});

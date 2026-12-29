import { existsSync, readFileSync } from 'node:fs';
import { adaptEvent } from '@/lib/adapters/event';
import { JEWEL_CASE_HANDOVER_MS, JEWEL_CASE_STILL_MS } from '@/lib/invitation/reveal-timing';
import { envelopeSchema } from '@/lib/schemas/content/envelope.schema';
import { resolveEnvelopeDataVariant } from '@/lib/invitation/reveal-card';
import { buildSectionUrlMap } from '@/lib/invitation/section-css-resolver-map';
import { resolveInvitationCssUrls } from '../helpers/invitation-css-urls';
import { loadFixture } from '../helpers/json-fixture';

const read = (path: string) => readFileSync(path, 'utf8');
const stylesheet = 'src/styles/themes/sections/reveal/_jewel-case.scss';
const pictures = { scene: 'jewelCaseScene', lid: 'jewelCaseLid', lidInside: 'jewelCaseLidInside' };

describe('jewel-case reveal contract', () => {
	it('accepts the variant only with its three pictures together', () => {
		const parse = (jewelCase: object) =>
			envelopeSchema.safeParse({ revealVariant: 'jewel-case', jewelCase }).success;
		expect(parse(pictures)).toBe(true);
		expect(parse({ scene: pictures.scene, lid: pictures.lid })).toBe(false);
		expect(envelopeSchema.safeParse({ revealVariant: 'jewel' }).success).toBe(false);
	});

	it('keeps the opening of the theme when a picture is not declared or not found', () => {
		const content = loadFixture('src/invitations/demos/demo-xv-joyero/content.json');
		const open = (jewelCase?: object) =>
			adaptEvent({
				slug: 'demo-xv-joyero',
				content: { ...content, envelope: { ...content.envelope, jewelCase } },
			}).envelope.data;

		expect(open(pictures)?.revealVariant).toBe('jewel-case');
		expect(open(pictures)?.jewelCase).toBeDefined();
		// An uploaded picture without a resolved `src` is one the adapter cannot find.
		const unresolvedLid = { ...pictures, lid: { type: 'uploaded' } };
		for (const fallback of [open(), open(unresolvedLid)]) {
			expect(fallback).toBeDefined();
			expect(fallback?.revealVariant).toBeUndefined();
			expect(fallback?.jewelCase).toBeUndefined();
		}
	});

	it('owns the envelope data-variant and loads its own stylesheet', () => {
		expect(resolveEnvelopeDataVariant('jewel-case', 'jewelry-box')).toBe('jewel-case');
		const sections = buildSectionUrlMap({
			[`/${stylesheet}`]: { default: '/_astro/reveal-jewel-case.css' },
		});
		expect(
			resolveInvitationCssUrls({}, sections, {
				themePreset: 'jewelry-box',
				envelopeVariant: 'jewel-case',
			}),
		).toContain('/_astro/reveal-jewel-case.css');
	});

	it('keeps the whole opening under four seconds, still or moving', () => {
		const fade = Number(
			/transition: opacity (\d+)ms/.exec(read(stylesheet).split('revealed')[1])?.[1],
		);
		expect(fade).toBeGreaterThan(0);
		expect(JEWEL_CASE_HANDOVER_MS + fade).toBeLessThanOrEqual(4000);
		expect(JEWEL_CASE_STILL_MS + fade).toBeLessThanOrEqual(4000);
	});

	it('turns and zooms only while opening, never in the reduced-motion hold', () => {
		const css = read(stylesheet);
		const held = css.slice(css.indexOf('&.is-letter-held'), css.indexOf('&.is-opening {'));
		expect(held).not.toMatch(/animation|transform/);
		const component = read('src/components/invitation/EnvelopeReveal.astro');
		const reduced = component.slice(component.indexOf("=== 'jewel-case';\n				if (getMotion"));
		expect(reduced.indexOf('JEWEL_CASE_STILL_MS')).toBeLessThan(
			reduced.indexOf("classList.add('is-opening')"),
		);
	});

	it('gives the Joyero demo its pictures from its own assets', () => {
		const { envelope } = JSON.parse(read('src/invitations/demos/demo-xv-joyero/content.json'));
		expect(envelope.revealVariant).toBe('jewel-case');
		const assets = read('src/invitations/demos/demo-xv-joyero/assets.ts');
		for (const key of Object.values(envelope.jewelCase)) {
			const file = new RegExp(`import ${key} from '\\./(.+?)'`).exec(assets)?.[1];
			expect(existsSync(`src/invitations/demos/demo-xv-joyero/${file}`)).toBe(true);
		}
	});
});

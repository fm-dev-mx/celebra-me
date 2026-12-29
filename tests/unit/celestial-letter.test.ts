import { readFileSync } from 'node:fs';
import { envelopeSchema } from '@/lib/schemas/content/envelope.schema';
import { resolveEnvelopeDataVariant } from '@/lib/invitation/reveal-card';
import {
	buildSectionBundleUrlMap,
	buildSectionUrlMap,
} from '@/lib/invitation/section-css-resolver-map';
import { resolveInvitationCssUrls } from '../helpers/invitation-css-urls';

describe('celestial-letter reveal contract', () => {
	it('accepts the celestial letter reveal variant and rejects look-alikes', () => {
		expect(envelopeSchema.safeParse({ revealVariant: 'celestial-letter' }).success).toBe(true);
		expect(envelopeSchema.safeParse({ revealVariant: 'celestial' }).success).toBe(false);
	});

	it('owns the envelope data-variant over the theme preset', () => {
		expect(resolveEnvelopeDataVariant('celestial-letter', 'celestial-blue')).toBe(
			'celestial-letter',
		);
	});

	it('loads the celestial letter stylesheet independently of the theme bundle', () => {
		const bundleUrlMap = buildSectionBundleUrlMap({
			'/src/styles/invitation-sections-by-preset/celestial-blue.scss': {
				default: '/_astro/celestial-bundle.css',
			},
		});
		const sectionUrlMap = buildSectionUrlMap({
			'/src/styles/themes/sections/reveal/_celestial-letter.scss': {
				default: '/_astro/reveal-celestial-letter.css',
			},
			'/src/styles/themes/sections/reveal/_shared-light.scss': {
				default: '/_astro/reveal-shared-light.css',
			},
		});

		expect(
			resolveInvitationCssUrls(bundleUrlMap, sectionUrlMap, {
				themePreset: 'celestial-blue',
				envelopeVariant: 'celestial-letter',
			}),
		).toEqual(['/_astro/celestial-bundle.css', '/_astro/reveal-celestial-letter.css']);
	});

	it('keeps the card-rise hook and puts the letter inside the pocket', () => {
		const skin = readFileSync(
			'src/styles/themes/sections/reveal/_celestial-letter.scss',
			'utf8',
		);
		// EnvelopeReveal hands over on the `envCardRise*` animationend.
		expect(skin).toMatch(/@keyframes envCardRise\w+/);
		const reveal = readFileSync('src/components/invitation/EnvelopeReveal.astro', 'utf8');
		expect(reveal).toMatch(/letterInPocket = [^;]*isCelestialLetter/);
	});

	it('keeps the Celestial demo opening in step with the hand-over and within six seconds', () => {
		const envelope = readFileSync('src/styles/tools/_celestial-envelope.scss', 'utf8');
		const ms = (name: string) => {
			const line = envelope.split('\n').find((row) => row.startsWith(`$${name}: `));
			return Number.parseInt(line?.split(': ')[1] ?? '', 10);
		};

		expect(envelope).toMatch(/animation: envCardRise\w+ \$flight linear \$pull both/);
		expect(envelope).toContain('demo-celestial-sheet-wait $unfold step-end backwards');
		expect(envelope).toContain('demo-celestial-unfold $swing linear $unfold both');
		expect(envelope).toContain('--celestial-letter-hold: #{$read};');
		expect(envelope).toContain('transition-duration: $leave;');
		// The sheet is open, and read for a moment, before the page takes over; six seconds after
		// the tap nothing of the envelope is left on screen.
		const handOver = ms('pull') + ms('flight') + ms('read');
		expect(handOver + ms('leave')).toBeLessThanOrEqual(5900);
		expect(ms('unfold') + ms('swing')).toBeLessThan(handOver);
	});

	it('sets the words beside the envelope only on phones held sideways', () => {
		const envelope = readFileSync('src/styles/tools/_celestial-envelope.scss', 'utf8');
		const low = envelope.match(/@media [^{]*height <= 480px[^{]*(?=\{)/g) ?? [];
		expect(low).toHaveLength(2);
		for (const query of low) expect(query).toContain('(aspect-ratio >= 3 / 2)');
		expect(envelope).toMatch(
			/height <= 620px\) and \(aspect-ratio < 3 \/ 2\) \{\s+--env-container-width-fallback: min\(88vw, 62svh\)/,
		);
	});
});

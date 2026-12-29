/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { decodeCloth } from '@/components/invitation/veil-reveal/cloth-format';
import { smooth, VEIL_DURATION, VEIL_HANDOVER } from '@/components/invitation/veil-reveal/timeline';
import { resolveInvitationCssLoadPlan } from '@/lib/invitation/section-css-resolver-map';
import { envelopeSchema } from '@/lib/schemas/content/envelope.schema';

const ROOT = process.cwd();

function clothFile(name: string): ArrayBuffer {
	const file = readFileSync(
		join(ROOT, `src/components/invitation/veil-reveal/cloth/${name}.bin`),
	);
	const bytes = gunzipSync(file);
	return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe('veil cloth files', () => {
	it.each([
		['tall', 390 / 844],
		['land', 844 / 390],
		['wide', 1440 / 900],
	])('decodes %s into a sheet that hangs and then leaves the screen', (name, aspect) => {
		const cloth = decodeCloth(clothFile(name), aspect);
		const first = cloth.frames[0];
		const last = cloth.frames[cloth.frames.length - 1];

		expect(cloth.fps).toBe(30);
		expect(cloth.frames).toHaveLength(52);
		expect(first).toHaveLength(cloth.columns * cloth.rows * 3);
		// Closed: the sheet covers both side edges of the screen.
		const xs = Array.from(first.filter((_, index) => index % 3 === 0));
		expect(Math.min(...xs)).toBeLessThan(-aspect / 2);
		expect(Math.max(...xs)).toBeGreaterThan(aspect / 2);
		// A wrong decode accumulates into huge positions.
		expect(last.every((value) => Math.abs(value) < 16)).toBe(true);
		expect(last).not.toEqual(first);
	});

	it('stretches the sheet sideways to a proportion it was not baked for', () => {
		const buffer = clothFile('tall');

		expect(decodeCloth(buffer, 768 / 1024).width).toBeGreaterThan(
			decodeCloth(buffer, 390 / 844).width,
		);
	});
});

describe('veil opening', () => {
	it('hands over to the page before it ends', () => {
		expect(VEIL_HANDOVER).toBeLessThan(VEIL_DURATION);
		expect(smooth(0, 1, -1)).toBe(0);
		expect(smooth(0, 1, 2)).toBe(1);
	});

	it('loads its sheet as a blocking stylesheet only when the page asks for it', () => {
		const plan = (veilReveal: boolean) =>
			resolveInvitationCssLoadPlan(
				{},
				{},
				{ themePreset: 'jewelry-box-wedding', veilReveal },
				{},
				{ 'veil-reveal': '/veil.css' },
			);

		expect(plan(true)).toContainEqual({
			href: '/veil.css',
			owner: 'veil-reveal',
			blocking: true,
		});
		expect(plan(false)).toEqual([]);
	});

	it('opens the Brisa demo with a geometry the content schema accepts', () => {
		const content = JSON.parse(
			readFileSync(join(ROOT, 'src/invitations/demos/demo-brisa/content.json'), 'utf8'),
		) as { envelope: unknown };

		const envelope = envelopeSchema.parse(content.envelope);

		expect(envelope?.revealVariant).toBe('veil');
		expect(envelope?.veil?.ripple?.outline.length).toBeGreaterThan(2);
	});
});

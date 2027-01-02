/**
 * @jest-environment node
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { buildDoorPassQrPath, buildDoorPassUrl } from '@/lib/door/door-pass-qr';

/**
 * The guest's door pass opens its code in a dialog; the door app (jsQR) must read it as drawn
 * there: the module path inside a four-module quiet zone, black on white.
 */

const INVITE_ID = '3f6b2c1e-8d4a-4b7e-9c2f-1a5d7e9b0c34';
const SIDE_PX = 272;

async function decodeDialogQr(url: string): Promise<string | null> {
	const { size, path } = buildDoorPassQrPath(url);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ${size + 8} ${size + 8}" width="${SIDE_PX}" height="${SIDE_PX}" shape-rendering="crispEdges"><rect x="-4" y="-4" width="${size + 8}" height="${size + 8}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
	const { data, info } = await sharp(Buffer.from(svg, 'utf8'))
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

describe('door pass QR', () => {
	it.each(['https://celebra-me.com', 'https://preview.celebra-me.com', 'http://localhost:4321'])(
		'decodes to the door page of its origin (%s) at the dialog size',
		async (origin) => {
			const url = buildDoorPassUrl(origin, INVITE_ID);
			expect(url).toBe(`${origin}/puerta/p/${INVITE_ID}`);
			await expect(decodeDialogQr(url)).resolves.toBe(url);
		},
	);

	it('opens from a button on the guest pass, in a dialog with the same quiet zone', () => {
		const readComponent = (name: string) =>
			readFileSync(join(process.cwd(), 'src/components/invitation', name), 'utf8');
		const markup = readComponent('PersonalizedAccess.astro');
		const button = readComponent('DoorPassButton.astro');
		expect(markup).toContain('<DoorPassButton class="access-card__door-open" />');
		expect(markup).toContain('{isDoorPass && <DoorPassButton class="pass-still__open" />}');
		expect(markup).toContain('const isDoorPass = liveQr !== null;');
		expect(button).toContain('data-door-pass-open');
		expect(markup).toContain('<dialog class="door-pass"');
		expect(markup).toContain('viewBox={`-4 -4 ${QR_SIZE + 8} ${QR_SIZE + 8}`}');
		expect(button).toContain('Ver QR de acceso');
		expect(markup).toContain('Suba el brillo de su pantalla');
	});
});

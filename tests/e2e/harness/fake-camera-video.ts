import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import QRCode from 'qrcode';

const WIDTH = 640;
const HEIGHT = 480;
const FRAMES = 5;
/** Limited-range luma: black and white as a camera encodes them. */
const BLACK = 16;
const WHITE = 235;
const QUIET_MODULES = 4;

/**
 * Writes a YUV4MPEG2 clip of one QR code, the format Chromium reads through
 * `--use-file-for-fake-video-capture`. The browser loops it as if a phone pointed at the pass.
 * `invert` draws white modules on black, which the door reader refuses on purpose: a clip that
 * must not be read.
 */
export function writeQrCameraClip(
	filePath: string,
	text: string,
	options: { invert?: boolean } = {},
): void {
	const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
	const cell = Math.floor(Math.min(WIDTH, HEIGHT) / (modules.size + QUIET_MODULES * 2));
	const span = modules.size * cell;
	const left = Math.floor((WIDTH - span) / 2);
	const top = Math.floor((HEIGHT - span) / 2);
	const dark = options.invert ? WHITE : BLACK;
	const light = options.invert ? BLACK : WHITE;

	const luma = Buffer.alloc(WIDTH * HEIGHT, light);
	for (let y = 0; y < span; y++) {
		for (let x = 0; x < span; x++) {
			if (modules.get(Math.floor(x / cell), Math.floor(y / cell))) {
				luma[(top + y) * WIDTH + left + x] = dark;
			}
		}
	}
	const chroma = Buffer.alloc((WIDTH / 2) * (HEIGHT / 2), 128);
	const frame = Buffer.concat([Buffer.from('FRAME\n'), luma, chroma, chroma]);
	const header = Buffer.from(`YUV4MPEG2 W${WIDTH} H${HEIGHT} F10:1 Ip A1:1 C420jpeg\n`);

	mkdirSync(dirname(filePath), { recursive: true });
	writeFileSync(
		filePath,
		Buffer.concat([header, ...Array.from({ length: FRAMES }, () => frame)]),
	);
}

/**
 * Canvases the veil renderer uploads as textures, all drawn in the browser so the opening needs no
 * image of its own: the blurred cover photograph, the region of the photograph that waves and the
 * names embroidered on the cloth.
 */
import type { EnvelopeVeil } from '@/lib/schemas/content/envelope.schema';

export type VeilRipple = NonNullable<EnvelopeVeil['ripple']>;

export interface EmbroideredWord {
	text: string;
	font: string;
	color: string;
	letterSpacing: number;
	fontSize: number;
	/** Box of the rendered text on screen, in CSS pixels. */
	left: number;
	top: number;
	width: number;
	height: number;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(width));
	canvas.height = Math.max(1, Math.round(height));
	return canvas;
}

function context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Veil opening needs a 2D canvas');
	return ctx;
}

/** Three box blurs, close to a gaussian; `ctx.filter` is not available on every phone. */
function blurCanvas(canvas: HTMLCanvasElement, radius: number): void {
	const ctx = context(canvas);
	const { width, height } = canvas;
	const image = ctx.getImageData(0, 0, width, height);
	let from = image.data;
	let to = new Uint8ClampedArray(from.length);
	const pass = (count: number, length: number, step: number, stride: number) => {
		for (let line = 0; line < count; line++) {
			const start = line * stride;
			for (let channel = 0; channel < 4; channel++) {
				const at = (i: number) =>
					from[start + Math.min(length - 1, Math.max(0, i)) * step + channel];
				let sum = 0;
				for (let i = -radius; i <= radius; i++) sum += at(i);
				for (let i = 0; i < length; i++) {
					to[start + i * step + channel] = sum / (2 * radius + 1);
					sum += at(i + radius + 1) - at(i - radius);
				}
			}
		}
		[from, to] = [to, from];
	};
	for (let i = 0; i < 3; i++) {
		pass(height, width, 4, width * 4);
		pass(width, height, width * 4, 4);
	}
	image.data.set(from);
	ctx.putImageData(image, 0, 0);
}

export function blurredPhoto(photo: HTMLImageElement): HTMLCanvasElement {
	const width = 160;
	const canvas = createCanvas(width, (width * photo.naturalHeight) / photo.naturalWidth);
	context(canvas).drawImage(photo, 0, 0, canvas.width, canvas.height);
	blurCanvas(canvas, 3);
	return canvas;
}

/** White where the photograph waves, fading to black at the end that stays still. */
export function rippleMask(
	photo: HTMLImageElement,
	ripple: VeilRipple | undefined,
): HTMLCanvasElement {
	const width = 272;
	const canvas = createCanvas(width, (width * photo.naturalHeight) / photo.naturalWidth);
	const ctx = context(canvas);
	const { width: w, height: h } = canvas;
	ctx.fillStyle = '#000';
	ctx.fillRect(0, 0, w, h);
	if (!ripple) return canvas;
	const gradient = ctx.createLinearGradient(
		ripple.head[0] * w,
		ripple.head[1] * h,
		ripple.tail[0] * w,
		ripple.tail[1] * h,
	);
	gradient.addColorStop(0.12, '#000');
	gradient.addColorStop(0.72, '#fff');
	ctx.fillStyle = gradient;
	ctx.beginPath();
	for (const [x, y] of ripple.outline) ctx.lineTo(x * w, y * h);
	ctx.closePath();
	ctx.fill();
	blurCanvas(canvas, 5);
	return canvas;
}

/** Draws one word as satin stitch: slanted threads, a lit edge and a short shadow on the cloth. */
function stitch(
	target: CanvasRenderingContext2D,
	word: EmbroideredWord,
	scale: number,
	screenWidth: number,
	screenHeight: number,
): void {
	const { text, font, color, letterSpacing, fontSize: f, left: X } = word;
	const layer = createCanvas(screenWidth * scale, screenHeight * scale);
	const q = context(layer);
	q.scale(scale, scale);
	q.font = font;
	q.letterSpacing = `${letterSpacing}px`;
	q.textBaseline = 'alphabetic';
	const metrics = q.measureText(text);
	const ascent = metrics.fontBoundingBoxAscent;
	const y = word.top + (word.height - ascent - metrics.fontBoundingBoxDescent) / 2 + ascent;
	q.fillStyle = color;
	q.strokeStyle = color;
	q.lineWidth = f * 0.012;
	q.lineJoin = 'round';
	q.fillText(text, X, y);
	q.strokeText(text, X, y);

	q.globalCompositeOperation = 'source-atop';
	const thread = Math.max(1.15, f * 0.017);
	let seed = 7;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const draw = (x: number, width: number, style: string) => {
		q.lineWidth = width;
		q.strokeStyle = style;
		q.beginPath();
		q.moveTo(x, y + f * 0.4);
		q.lineTo(x + f * 0.62, y - f * 1.1);
		q.stroke();
	};
	for (let x = X - f * 1.6; x <= X + word.width + f * 0.6; x += thread) {
		const jitter = (random() - 0.5) * thread * 0.5;
		draw(x + jitter, thread * 0.42, `rgba(255,246,224,${0.13 + random() * 0.2})`);
		draw(x + jitter + thread * 0.5, thread * 0.3, `rgba(4,22,22,${0.2 + random() * 0.16})`);
	}

	const relief = createCanvas(layer.width, layer.height);
	const z = context(relief);
	z.drawImage(layer, 0, 0);
	z.globalCompositeOperation = 'source-in';
	z.fillStyle = '#fff';
	z.fillRect(0, 0, relief.width, relief.height);
	z.globalCompositeOperation = 'destination-out';
	z.drawImage(layer, -f * 0.02 * scale, f * 0.02 * scale);
	q.setTransform(1, 0, 0, 1, 0, 0);
	q.globalAlpha = 0.34;
	q.drawImage(relief, 0, 0);
	q.globalAlpha = 1;

	target.save();
	target.shadowColor = 'rgba(20,52,50,.42)';
	target.shadowBlur = f * 0.045 * scale;
	target.shadowOffsetX = -f * 0.012 * scale;
	target.shadowOffsetY = f * 0.028 * scale;
	target.drawImage(layer, 0, 0);
	target.restore();
}

export function embroidery(
	words: EmbroideredWord[],
	screenWidth: number,
	screenHeight: number,
): HTMLCanvasElement {
	const scale = Math.min(3, 2000 / Math.max(screenWidth, screenHeight));
	const canvas = createCanvas(screenWidth * scale, screenHeight * scale);
	const ctx = context(canvas);
	for (const word of words) stitch(ctx, word, scale, screenWidth, screenHeight);
	return canvas;
}

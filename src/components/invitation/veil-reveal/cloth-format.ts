/**
 * Precomputed cloth motion of the `veil` opening, baked by `scripts/veil/bake-veil-cloth.mjs`.
 *
 * File: gzip of eight Float32 (columns, rows, frames, fps, quantum, aspect, dx, length) followed by
 * Int16 second differences over time of the quantized node positions.
 */
export interface Cloth {
	columns: number;
	rows: number;
	fps: number;
	/** Size of the sheet in scene units, for the fine wrinkles and the hem. */
	width: number;
	length: number;
	/** xyz per node, one array per frame. */
	frames: Float32Array[];
}

const HEADER_BYTES = 8 * Float32Array.BYTES_PER_ELEMENT;

/** How wide the sheet hangs for a screen proportion. */
const span = (aspect: number): number => aspect * 1.16 + 0.24;

/** Reads an uncompressed file and fits the sheet to the real screen proportion. */
export function decodeCloth(buffer: ArrayBuffer, aspect: number): Cloth {
	const [columns, rows, frameCount, fps, quantum, bakedAspect, dx, length] = new Float32Array(
		buffer,
		0,
		8,
	);
	const size = columns * rows * 3;
	const body = new Int16Array(buffer, HEADER_BYTES, size * frameCount);
	// The nearest baked proportion is stretched sideways to the real screen.
	const stretch = span(aspect) / span(bakedAspect);
	const frames: Float32Array[] = [];
	let one = new Int16Array(size);
	let two = new Int16Array(size);
	for (let f = 0; f < frameCount; f++) {
		const current = new Int16Array(size);
		const frame = new Float32Array(size);
		for (let i = 0; i < size; i++) {
			current[i] = body[f * size + i] + 2 * one[i] - (f > 1 ? two[i] : one[i]);
			frame[i] = (current[i] / quantum) * (i % 3 === 0 ? stretch : 1);
		}
		frames.push(frame);
		two = one;
		one = current;
	}
	return { columns, rows, fps, width: dx * (columns - 1) * stretch, length, frames };
}

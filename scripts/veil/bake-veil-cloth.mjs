/**
 * Bakes the cloth motion of the `veil` opening, one file per screen proportion.
 * The simulation takes several seconds on a slow phone, so the browser only replays the result.
 *
 * Usage: node scripts/veil/bake-veil-cloth.mjs
 * Output format: see `src/components/invitation/veil-reveal/cloth-format.ts`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const OUTPUT = new URL('../../src/components/invitation/veil-reveal/cloth/', import.meta.url);
const PROPORTIONS = { tall: 390 / 844, land: 844 / 390, wide: 1440 / 900 };
const SECONDS = 1.7;
const STEPS_PER_SECOND = 120;
const STEPS_PER_FRAME = 4;
const QUANTUM = 2000;

const smooth = (from, to, value) => {
	const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return x * x * (3 - 2 * x);
};

/** A hanging sheet of tulle: position-based constraints, gravity, air drag and one gust. */
class Cloth {
	constructor(aspect) {
		this.aspect = aspect;
		const columns = (this.columns = Math.round(Math.min(88, 34 + 28 * aspect)));
		const rows = (this.rows = 58);
		const count = columns * rows;
		this.span = aspect * 1.16 + 0.24;
		const fullness = 1.55;
		this.length = 1.92;
		const dx = (this.dx = (this.span * fullness) / (columns - 1));
		const dy = this.length / (rows - 1);
		this.x = new Float32Array(count * 3);
		this.previous = new Float32Array(count * 3);
		// Every node is free except the top row, which holds the sheet until the gust.
		this.weight = new Float32Array(count).fill(1);
		this.weight.fill(0, 0, columns);
		this.normals = new Float32Array(count * 3);
		const folds = 3.2 + 4.6 * aspect;
		for (let i = 0; i < columns; i++) {
			const u = i / (columns - 1);
			const phase = 6.283 * folds * (u + 0.035 * Math.sin(u * 9 + 1));
			const depth = 0.05 + 0.016 * Math.sin(u * 13);
			for (let j = 0; j < rows; j++) {
				const k = (j * columns + i) * 3;
				const v = j / (rows - 1);
				this.x[k] = (u - 0.5) * this.span + 0.012 * Math.sin(phase * 2);
				this.x[k + 1] = 0.8 - v * this.length;
				this.x[k + 2] =
					depth * Math.sin(phase + 0.5 * Math.sin(v * 3 + u * 5)) * (1 + 0.4 * v);
			}
		}
		this.previous.set(this.x);
		const links = [];
		const link = (a, b, rest, stiffness) => links.push(a, b, rest, stiffness);
		const diagonal = Math.hypot(dx, dy);
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < columns; i++) {
				const a = j * columns + i;
				if (i + 1 < columns) link(a, a + 1, dx, 1);
				if (j + 1 < rows) link(a, a + columns, dy, 1);
				if (i + 1 < columns && j + 1 < rows) {
					link(a, a + columns + 1, diagonal, 0.25);
					link(a + 1, a + columns, diagonal, 0.25);
				}
				if (i + 2 < columns) link(a, a + 2, dx * 2, 0.035);
				if (j + 2 < rows) link(a, a + 2 * columns, dy * 2, 0.05);
			}
		}
		this.links = new Float32Array(links);
	}

	computeNormals() {
		const { x, normals, columns, rows } = this;
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < columns; i++) {
				const a = (j * columns + Math.min(i + 1, columns - 1)) * 3;
				const b = (j * columns + Math.max(i - 1, 0)) * 3;
				const c = (Math.min(j + 1, rows - 1) * columns + i) * 3;
				const d = (Math.max(j - 1, 0) * columns + i) * 3;
				const k = (j * columns + i) * 3;
				const ux = x[a] - x[b];
				const uy = x[a + 1] - x[b + 1];
				const uz = x[a + 2] - x[b + 2];
				const vx = x[c] - x[d];
				const vy = x[c + 1] - x[d + 1];
				const vz = x[c + 2] - x[d + 2];
				const nx = uy * vz - uz * vy;
				const ny = uz * vx - ux * vz;
				const nz = ux * vy - uy * vx;
				const length = Math.hypot(nx, ny, nz) || 1;
				normals[k] = -nx / length;
				normals[k + 1] = -ny / length;
				normals[k + 2] = -nz / length;
			}
		}
	}

	/** One simulation step; a negative time lets the sheet settle before the opening. */
	step(t, h, iterations) {
		const { x, previous: p, weight: w, columns, rows, normals: n, links, aspect } = this;
		this.computeNormals();
		const half = aspect / 2;
		if (t >= 0) {
			for (let i = 0; i < columns; i++) {
				if (!w[i] && t > 0.22 + 0.34 * (1 - i / (columns - 1))) w[i] = 1;
			}
		}
		const pull = t < 0 ? 0 : smooth(0.15, 0.6, t);
		const tug = t < 0 ? 0 : smooth(0.84, 1.34, t);
		const gravity = -5.2 * (1 - 0.72 * pull);
		const drag = t < 0 ? 2.5 : 8;
		const tangent = 0.1 + 0.34 * tug + 0.1 * pull;
		for (let k = 0, q = 0; q < columns * rows; q++, k += 3) {
			if (!w[q]) {
				p[k] = x[k];
				p[k + 1] = x[k + 1];
				p[k + 2] = x[k + 2];
				continue;
			}
			const X = x[k];
			const Y = x[k + 1];
			const Z = x[k + 2];
			let vx = (X - p[k]) / h;
			let vy = (Y - p[k + 1]) / h;
			let vz = (Z - p[k + 2]) / h;
			let wx = 0;
			let wy = 0;
			let wz = 0;
			if (t >= 0) {
				// The gust enters from the lower right and crosses the sheet diagonally.
				const front = ((half - X) / aspect) * 0.2 + (Y + 0.7) * 0.08;
				const gust = smooth(front, front + 0.22, t);
				const tb =
					Math.sin(X * 6 - t * 10 + Y * 4) * 0.5 +
					Math.sin(X * 3.1 + Y * 7 - t * 8) * 0.5;
				const tc = Math.sin(Y * 5 + X * 4 - t * 9);
				wx = gust * (0.15 + tb * 0.5) * (1 - tug) - tug * (2.2 + 2.3 * aspect + Y * 1.2);
				wy = gust * (0.25 + tc * 0.7) + tug * 0.9;
				wz =
					gust *
					(3.4 * (1 - Z / (0.86 + 0.16 * tc)) * (1 - 0.6 * tug) +
						tb * 2.6 +
						1.3 * Math.sin(X * 11 + Y * 3 - t * 7));
			}
			const rx = wx - vx;
			const ry = wy - vy;
			const rz = wz - vz;
			const dot = rx * n[k] + ry * n[k + 1] + rz * n[k + 2];
			const ax = drag * (dot * n[k] + tangent * rx);
			const ay = gravity + drag * (dot * n[k + 1] + tangent * ry);
			const az = drag * (dot * n[k + 2] + tangent * rz);
			if (t < 0) {
				vx *= 0.9;
				vy *= 0.9;
				vz *= 0.9;
			}
			p[k] = X;
			p[k + 1] = Y;
			p[k + 2] = Z;
			x[k] = X + (vx + ax * h) * h;
			x[k + 1] = Y + (vy + ay * h) * h;
			x[k + 2] = Z + (vz + az * h) * h;
		}
		const total = links.length / 4;
		for (let r = 0; r < iterations; r++) {
			for (let e = 0; e < total; e++) {
				const c = (r & 1 ? total - 1 - e : e) * 4;
				const a = links[c];
				const b = links[c + 1];
				const A = a * 3;
				const B = b * 3;
				const wa = w[a];
				const wb = w[b];
				const sum = wa + wb;
				if (!sum) continue;
				const X = x[B] - x[A];
				const Y = x[B + 1] - x[A + 1];
				const Z = x[B + 2] - x[A + 2];
				const length = Math.sqrt(X * X + Y * Y + Z * Z) || 1e-6;
				const f = ((length - links[c + 2]) / length / sum) * links[c + 3];
				x[A] += X * f * wa;
				x[A + 1] += Y * f * wa;
				x[A + 2] += Z * f * wa;
				x[B] -= X * f * wb;
				x[B + 1] -= Y * f * wb;
				x[B + 2] -= Z * f * wb;
			}
		}
	}

	/** Positions with the zigzag between neighbouring nodes removed (1-2-1 both ways). */
	smoothed() {
		const { x, columns, rows } = this;
		const out = new Float32Array(x.length);
		const tmp = new Float32Array(x.length);
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < columns; i++) {
				const k = (j * columns + i) * 3;
				const b = i && i < columns - 1 ? 3 : 0;
				for (let e = 0; e < 3; e++) {
					tmp[k + e] = x[k + e] * 0.5 + (x[k + e - b] + x[k + e + b]) * 0.25;
				}
			}
		}
		const stride = columns * 3;
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < columns; i++) {
				const k = (j * columns + i) * 3;
				const b = j && j < rows - 1 ? stride : 0;
				for (let e = 0; e < 3; e++) {
					out[k + e] = tmp[k + e] * 0.5 + (tmp[k + e - b] + tmp[k + e + b]) * 0.25;
				}
			}
		}
		// The side edges curl under simulation; smooth them harder than the body.
		for (let c = 0; c < 8; c++) {
			for (const i of [c, columns - 1 - c]) {
				for (let r = 0; r < 14 - c * 2 + 1; r++) {
					for (let e = 0; e < 3; e++) {
						let above = out[i * 3 + e];
						for (let j = 1; j < rows - 1; j++) {
							const k = (j * columns + i) * 3 + e;
							const y = out[k];
							out[k] = y * 0.5 + (above + out[k + stride]) * 0.25;
							above = y;
						}
					}
				}
			}
		}
		return out;
	}
}

function bake(aspect) {
	const cloth = new Cloth(aspect);
	const h = 1 / STEPS_PER_SECOND;
	for (let i = 0; i < 110; i++) cloth.step(-1, h, 6);
	const frames = [cloth.smoothed()];
	for (let i = 0; i < Math.round(SECONDS * STEPS_PER_SECOND); i++) {
		cloth.step(i * h, h, 8);
		if (i % STEPS_PER_FRAME === STEPS_PER_FRAME - 1) frames.push(cloth.smoothed());
	}
	return { cloth, frames };
}

/** Header, then second differences over time of the quantized positions, gzipped. */
function encode({ cloth, frames }) {
	const size = cloth.columns * cloth.rows * 3;
	const header = new Float32Array([
		cloth.columns,
		cloth.rows,
		frames.length,
		STEPS_PER_SECOND / STEPS_PER_FRAME,
		QUANTUM,
		cloth.aspect,
		cloth.dx,
		cloth.length,
	]);
	const body = new Int16Array(size * frames.length);
	const quantized = frames.map((frame) =>
		Int16Array.from(frame, (value) => Math.round(value * QUANTUM)),
	);
	quantized.forEach((frame, f) => {
		for (let i = 0; i < size; i++) {
			const one = f > 0 ? quantized[f - 1][i] : 0;
			const two = f > 1 ? quantized[f - 2][i] : one;
			body[f * size + i] = frame[i] - (2 * one - two);
		}
	});
	return gzipSync(Buffer.concat([Buffer.from(header.buffer), Buffer.from(body.buffer)]), {
		level: 9,
	});
}

mkdirSync(OUTPUT, { recursive: true });
for (const [name, aspect] of Object.entries(PROPORTIONS)) {
	const file = encode(bake(aspect));
	writeFileSync(new URL(`${name}.bin`, OUTPUT), file);
	console.log(`${name}.bin ${(file.length / 1024).toFixed(0)} KB`);
}

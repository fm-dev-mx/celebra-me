/** WebGL drawing of the veil opening: the living photograph and the cloth over it. */
import type { Cloth } from './cloth-format';
import {
	CLOTH_FRAGMENT,
	CLOTH_VERTEX,
	NEAR_LENS_FRAGMENT,
	PHOTO_FRAGMENT,
	QUAD_VERTEX,
} from './shaders';
import { smooth } from './timeline';

type Vec2 = [number, number];

export interface VeilFraming {
	/** Screen size in CSS pixels. */
	width: number;
	height: number;
	/** Screen uv to photograph uv: `uv * scale + offset`. */
	scale: Vec2;
	offset: Vec2;
	/** Sun position in screen uv. */
	sun: Vec2;
	/** Where the right and lower edges start and finish fading into `ground`, in photograph uv. */
	fadeX: Vec2;
	fadeY: Vec2;
	/** Colour of the cover beyond the photograph, from 0 to 1. */
	ground: [number, number, number];
	/** Colour of the tulle where the light does not reach it. */
	shade: [number, number, number];
}

interface Program {
	program: WebGLProgram;
	uniform: (name: string) => WebGLUniformLocation | null;
}

/** Depth of the camera; must match `E` in the cloth vertex shader. */
const EYE = 1.5;
const CLOTH_END = 1.68;

export class VeilRenderer {
	private readonly gl: WebGLRenderingContext;
	private readonly cloth: Program;
	private readonly photo: Program;
	private readonly nearLens: Program;
	private readonly buffers: Record<'quad' | 'p' | 'n' | 'r' | 'u' | 'index', WebGLBuffer>;
	private readonly textures: Record<
		'embroidery' | 'layer' | 'photo' | 'blur' | 'mask',
		WebGLTexture
	>;
	private readonly framebuffer: WebGLFramebuffer;
	private readonly depth: WebGLRenderbuffer;
	private layerSize: Vec2 = [1, 1];
	private framing: VeilFraming | null = null;
	private sheet: Cloth | null = null;
	private mesh = { columns: 0, rows: 0, indices: 0 };
	private positions = new Float32Array(0);
	private normals = new Float32Array(0);

	constructor(private readonly canvas: HTMLCanvasElement) {
		const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
		if (!gl || !gl.getExtension('OES_standard_derivatives')) {
			throw new Error('Veil opening needs WebGL');
		}
		this.gl = gl;
		this.cloth = this.link(CLOTH_VERTEX, CLOTH_FRAGMENT, ['p', 'n', 'r', 'u']);
		this.photo = this.link(QUAD_VERTEX, PHOTO_FRAGMENT, ['a']);
		this.nearLens = this.link(QUAD_VERTEX, NEAR_LENS_FRAGMENT, ['a']);
		const buffer = () => gl.createBuffer() as WebGLBuffer;
		this.buffers = {
			quad: buffer(),
			p: buffer(),
			n: buffer(),
			r: buffer(),
			u: buffer(),
			index: buffer(),
		};
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.quad);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
		this.textures = {
			embroidery: this.texture(),
			layer: this.texture(),
			photo: this.texture(),
			blur: this.texture(),
			mask: this.texture(),
		};
		this.framebuffer = gl.createFramebuffer() as WebGLFramebuffer;
		this.depth = gl.createRenderbuffer() as WebGLRenderbuffer;
	}

	private link(vertex: string, fragment: string, attributes: string[]): Program {
		const { gl } = this;
		const program = gl.createProgram() as WebGLProgram;
		for (const [type, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(type) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		}
		attributes.forEach((name, index) => gl.bindAttribLocation(program, index, name));
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			throw new Error(`Veil shader: ${gl.getProgramInfoLog(program)}`);
		}
		const locations = new Map<string, WebGLUniformLocation | null>();
		return {
			program,
			uniform: (name) => {
				if (!locations.has(name)) {
					locations.set(name, gl.getUniformLocation(program, name));
				}
				return locations.get(name) ?? null;
			},
		};
	}

	private texture(): WebGLTexture {
		const { gl } = this;
		const texture = gl.createTexture() as WebGLTexture;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		for (const [parameter, value] of [
			[gl.TEXTURE_MIN_FILTER, gl.LINEAR],
			[gl.TEXTURE_MAG_FILTER, gl.LINEAR],
			[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
			[gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
		]) {
			gl.texParameteri(gl.TEXTURE_2D, parameter, value);
		}
		return texture;
	}

	private upload(texture: WebGLTexture, source: TexImageSource, premultiply = false): void {
		const { gl } = this;
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
	}

	setPhotograph(photo: HTMLImageElement, blurred: TexImageSource, mask: TexImageSource): void {
		this.upload(this.textures.photo, photo);
		this.upload(this.textures.blur, blurred);
		this.upload(this.textures.mask, mask);
	}

	setEmbroidery(source: TexImageSource): void {
		this.upload(this.textures.embroidery, source, true);
	}

	setFraming(framing: VeilFraming): void {
		const { gl, canvas } = this;
		this.framing = framing;
		const ratio = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.round(framing.width * ratio);
		canvas.height = Math.round(framing.height * ratio);
		// The near-lens blur works on a half-size copy of the cloth.
		this.layerSize = [Math.round(canvas.width / 2), Math.round(canvas.height / 2)];
		const [width, height] = this.layerSize;
		gl.bindTexture(gl.TEXTURE_2D, this.textures.layer);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
		gl.framebufferTexture2D(
			gl.FRAMEBUFFER,
			gl.COLOR_ATTACHMENT0,
			gl.TEXTURE_2D,
			this.textures.layer,
			0,
		);
		gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
		gl.framebufferRenderbuffer(
			gl.FRAMEBUFFER,
			gl.DEPTH_ATTACHMENT,
			gl.RENDERBUFFER,
			this.depth,
		);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	}

	/** Builds the mesh with two extra points between nodes, for soft edges and folds. */
	setCloth(sheet: Cloth): void {
		const { gl, buffers, framing } = this;
		if (!framing) return;
		this.sheet = sheet;
		const columns = (sheet.columns - 1) * 2 + 1;
		const rows = (sheet.rows - 1) * 2 + 1;
		const count = columns * rows;
		this.positions = new Float32Array(count * 3);
		this.normals = new Float32Array(count * 3);
		const uv = new Float32Array(count * 2);
		const projected = new Float32Array(count * 2);
		const indices: number[] = [];
		for (let j = 0; j < rows; j++) {
			for (let i = 0; i < columns; i++) {
				const at = j * columns + i;
				uv[at * 2] = i / (columns - 1);
				uv[at * 2 + 1] = j / (rows - 1);
				if (i + 1 < columns && j + 1 < rows) {
					indices.push(at, at + 1, at + columns);
					indices.push(at + 1, at + columns + 1, at + columns);
				}
			}
		}
		this.mesh = { columns, rows, indices: indices.length };
		this.pose(0);
		// The embroidery is pinned to the cloth where each node shows while the veil hangs still.
		const aspect = framing.width / framing.height;
		for (let at = 0; at < count; at++) {
			const depth = EYE - this.positions[at * 3 + 2];
			projected[at * 2] = (this.positions[at * 3] * EYE) / depth / aspect + 0.5;
			projected[at * 2 + 1] = 0.5 - (this.positions[at * 3 + 1] * EYE) / depth;
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, buffers.u);
		gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffers.r);
		gl.bufferData(gl.ARRAY_BUFFER, projected, gl.STATIC_DRAW);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.index);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
	}

	private pose(time: number): void {
		const { gl, sheet, mesh, positions: P, normals: N } = this;
		if (!sheet) return;
		const last = sheet.frames.length - 1;
		const frame = Math.max(0, Math.min(last - 0.001, time * sheet.fps));
		const from = sheet.frames[Math.floor(frame)];
		const to = sheet.frames[Math.min(last, Math.floor(frame) + 1)];
		const mix = frame % 1;
		const { columns: c, rows: r } = mesh;
		for (let j = 0; j < sheet.rows; j++) {
			for (let i = 0; i < sheet.columns; i++) {
				const source = (j * sheet.columns + i) * 3;
				const target = (j * 2 * c + i * 2) * 3;
				for (let e = 0; e < 3; e++) {
					P[target + e] = from[source + e] + (to[source + e] - from[source + e]) * mix;
				}
			}
		}
		const between = (at: number, step: number, index: number, length: number) => {
			for (let e = 0; e < 3; e++) {
				const p1 = P[at - step + e];
				const p2 = P[at + step + e];
				const p0 = index > 1 ? P[at - 3 * step + e] : 2 * p1 - p2;
				const p3 = index < length - 2 ? P[at + 3 * step + e] : 2 * p2 - p1;
				P[at + e] = (-p0 + 9 * p1 + 9 * p2 - p3) / 16;
			}
		};
		for (let j = 0; j < r; j += 2) {
			for (let i = 1; i < c; i += 2) between((j * c + i) * 3, 3, i, c);
		}
		for (let j = 1; j < r; j += 2) {
			for (let i = 0; i < c; i++) between((j * c + i) * 3, 3 * c, j, r);
		}
		for (let j = 0; j < r; j++) {
			for (let i = 0; i < c; i++) {
				const a = (j * c + Math.min(i + 1, c - 1)) * 3;
				const b = (j * c + Math.max(i - 1, 0)) * 3;
				const down = (Math.min(j + 1, r - 1) * c + i) * 3;
				const up = (Math.max(j - 1, 0) * c + i) * 3;
				const k = (j * c + i) * 3;
				const ux = P[a] - P[b];
				const uy = P[a + 1] - P[b + 1];
				const uz = P[a + 2] - P[b + 2];
				const vx = P[down] - P[up];
				const vy = P[down + 1] - P[up + 1];
				const vz = P[down + 2] - P[up + 2];
				const x = uz * vy - uy * vz;
				const y = ux * vz - uz * vx;
				const z = uy * vx - ux * vy;
				const length = Math.sqrt(x * x + y * y + z * z) || 1;
				N[k] = x / length;
				N[k + 1] = y / length;
				N[k + 2] = z / length;
			}
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.p);
		gl.bufferData(gl.ARRAY_BUFFER, P, gl.DYNAMIC_DRAW);
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.n);
		gl.bufferData(gl.ARRAY_BUFFER, N, gl.DYNAMIC_DRAW);
	}

	private quad(): void {
		const { gl } = this;
		gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.quad);
		gl.enableVertexAttribArray(0);
		for (let a = 1; a < 4; a++) gl.disableVertexAttribArray(a);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}

	private sample(location: WebGLUniformLocation | null, texture: WebGLTexture, unit: number) {
		const { gl } = this;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.uniform1i(location, unit);
		gl.activeTexture(gl.TEXTURE0);
	}

	/** `t` is the time since the tap (negative while closed); `clock` drives the idle breeze. */
	draw(t: number, clock: number): void {
		const { gl, framing, textures } = this;
		if (!framing || !this.sheet) return;
		const closed = t < 0;
		const at = (from: number, to: number) => smooth(from, to, t);
		const { width: W, height: H, sun } = framing;
		const { drawingBufferWidth: cw, drawingBufferHeight: ch } = gl;

		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, cw, ch);
		gl.disable(gl.BLEND);
		gl.disable(gl.DEPTH_TEST);

		const photo = this.photo.uniform;
		gl.useProgram(this.photo.program);
		gl.uniform2f(photo('S'), W, H);
		gl.uniform2f(photo('sol'), ...sun);
		gl.uniform2f(photo('O'), ...framing.offset);
		gl.uniform2f(photo('K'), ...framing.scale);
		gl.uniform2f(photo('FX'), ...framing.fadeX);
		gl.uniform2f(photo('FY'), ...framing.fadeY);
		gl.uniform3f(photo('P'), ...framing.ground);
		const progress = closed ? 0 : Math.min(1, Math.max(0, (t - 1) / 1.98));
		const settled = 1 - Math.pow(1 - progress, 4);
		const flare = closed ? 0 : at(0.55, 1) * (1 - at(1.3, 2.5));
		gl.uniform1f(photo('zoom'), 1 + 0.22 * (1 - settled));
		gl.uniform1f(photo('bl'), closed ? 1 : 1 - at(1, 1.28));
		gl.uniform1f(
			photo('sun'),
			closed ? 0.8 + 0.05 * Math.sin(clock * 0.8) : 0.8 * (1 - at(0.4, 1)) + 1.15 * flare,
		);
		gl.uniform1f(photo('ex'), closed ? 1 : 1 - at(0.9, 2.3));
		gl.uniform1f(photo('fl'), closed ? 0 : 1 - at(1.5, 2.95));
		gl.uniform1f(photo('T'), Math.max(0, t));
		this.sample(photo('fo'), textures.photo, 0);
		this.sample(photo('bu'), textures.blur, 1);
		this.sample(photo('ma'), textures.mask, 2);
		this.quad();

		if (t > CLOTH_END) return;
		this.pose(Math.max(0, t));
		const near = closed ? 0 : at(0.7, 1.15);
		const wash = closed ? 0 : at(0.6, 0.95) * (1 - at(1, 1.35)) * 0.18;
		const throughLens = near > 0.01;
		if (throughLens) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
			gl.viewport(0, 0, ...this.layerSize);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
		}
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		const cloth = this.cloth.uniform;
		gl.useProgram(this.cloth.program);
		gl.uniform2f(cloth('S'), W, H);
		gl.uniform1f(cloth('C'), clock);
		gl.uniform1f(cloth('I'), closed ? 1 : 1 - at(0, 0.4));
		gl.uniform2f(cloth('sol'), ...sun);
		gl.uniform3f(cloth('sh'), ...framing.shade);
		gl.uniform2f(cloth('W'), this.sheet.width, this.sheet.length);
		gl.uniform1f(cloth('A'), closed ? 1 : 1 - at(1.52, CLOTH_END));
		gl.uniform1f(cloth('EM'), closed ? 1 : 1 - at(0.02, 0.34));
		gl.uniform1f(cloth('B'), at(0.78, 0.98));
		gl.uniform1f(cloth('DE'), closed ? 0 : 0.45 * at(0.35, 0.85) + 2.6 * at(0.8, 1.1));
		this.sample(cloth('tx'), textures.embroidery, 0);
		(
			[
				['p', 3],
				['n', 3],
				['r', 2],
				['u', 2],
			] as const
		).forEach(([name, size], index) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[name]);
			gl.enableVertexAttribArray(index);
			gl.vertexAttribPointer(index, size, gl.FLOAT, false, 0, 0);
		});
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
		gl.drawElements(gl.TRIANGLES, this.mesh.indices, gl.UNSIGNED_SHORT, 0);
		gl.disable(gl.DEPTH_TEST);

		if (!throughLens) return;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, cw, ch);
		gl.useProgram(this.nearLens.program);
		const lens = this.nearLens.uniform;
		this.sample(lens('tx'), textures.layer, 0);
		const reach = 0.013 * near;
		gl.uniform2f(lens('dir'), reach * Math.min(1, (H / W) * 1.4), reach * 0.55);
		gl.uniform1f(lens('rad'), 0.35 * near);
		gl.uniform1f(lens('wash'), wash);
		gl.uniform2f(lens('S'), W, H);
		gl.uniform2f(lens('sol'), ...sun);
		this.quad();
	}

	dispose(): void {
		this.sheet = null;
		this.gl.getExtension('WEBGL_lose_context')?.loseContext();
	}
}

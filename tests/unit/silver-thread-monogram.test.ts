/**
 * @jest-environment jsdom
 */
import {
	SILVER_THREAD_MONOGRAM,
	SILVER_THREAD_MONOGRAMS,
	buildNamesPath,
	buildThreadPath,
	mountSilverThread,
	resolveThreadMonogram,
	resolveUnderlineBox,
} from '../../src/lib/invitation/silver-thread-reveal';

const viewport = { width: 390, height: 844 };

describe('silver-thread monogram registry', () => {
	it('keeps the original «A & I» stroke for A·I and for missing initials', () => {
		expect(resolveThreadMonogram('A·I').d).toBe(SILVER_THREAD_MONOGRAM);
		expect(resolveThreadMonogram()).toBe(SILVER_THREAD_MONOGRAMS['A·I']);
		expect(buildThreadPath({ viewport }).d).toBe(
			buildThreadPath({ viewport, monogram: resolveThreadMonogram('A·I') }).d,
		);
	});

	it('draws «N & E» for N·E, ending on its own point', () => {
		const monogram = resolveThreadMonogram('N·E');
		expect(monogram.d).not.toBe(SILVER_THREAD_MONOGRAM);
		expect(monogram.end).toEqual({ x: 278, y: 140 });
		expect(buildThreadPath({ viewport, monogram }).d).not.toBe(buildThreadPath({ viewport }).d);
	});

	it('falls back to «A & I» for initials without a stroke', () => {
		expect(resolveThreadMonogram('N-E')).toBe(SILVER_THREAD_MONOGRAMS['A·I']);
	});
});

describe('silver-thread underline of the names', () => {
	const monogram = resolveThreadMonogram('N·E');
	// Real title boxes of the first consumer, from a small phone to a wide desktop.
	const covers = [
		{ screen: [360, 640], names: { left: 16, top: 67, width: 285, height: 147 } },
		{ screen: [390, 844], names: { left: 16, top: 89, width: 333, height: 171 } },
		{ screen: [768, 1024], names: { left: 16, top: 108, width: 456, height: 235 } },
		{ screen: [844, 390], names: { left: 51, top: 90, width: 260, height: 134 } },
		{ screen: [1440, 900], names: { left: 86, top: 207, width: 541, height: 279 } },
		{ screen: [1920, 1080], names: { left: 115, top: 248, width: 721, height: 372 } },
	];

	it.each(covers)('lands under the names without crossing them at $screen', (cover) => {
		const [width, height] = cover.screen;
		const { names } = cover;
		const { d, parts } = buildNamesPath({ viewport: { width, height }, names, monogram });
		expect(d).toBe(parts.monogram + parts.link + parts.underline);
		expect(d).not.toContain('NaN');

		const box = resolveUnderlineBox(names);
		const numbers = (part: string) => (part.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
		const underline = numbers(parts.underline);
		expect(underline.at(-2)).toBeCloseTo(box.left + box.width / 240, 1);
		expect(underline.at(-1)).toBeCloseTo(box.top + box.height / 3, 1);

		const bottom = names.top + names.height;
		underline.forEach((value, index) => {
			if (index % 2 === 1) expect(value).toBeGreaterThan(bottom);
		});
		// A Bézier stays inside its control points, so these bound the whole link.
		const link = numbers(parts.link);
		for (let index = 0; index < link.length; index += 2) {
			expect(link[index]).toBeLessThan(width);
			const overNames = link[index] < names.left + names.width && link[index + 1] < bottom;
			expect(overNames).toBe(false);
		}
	});
});

describe('silver-thread opening', () => {
	const MONOGRAM_LENGTH = 500;
	const GROUND_GONE_MS = 2750;

	beforeEach(() => {
		jest.useFakeTimers();
		// jsdom has no SVG geometry: any fixed length is enough to follow the dash window.
		Object.defineProperty(SVGElement.prototype, 'getTotalLength', {
			configurable: true,
			value: () => MONOGRAM_LENGTH,
		});
	});

	afterEach(() => {
		jest.useRealTimers();
		Reflect.deleteProperty(SVGElement.prototype, 'getTotalLength');
		document.body.innerHTML = '';
	});

	const openThread = (tracesArch: boolean) => {
		document.body.innerHTML = `
			<div id="gate" style="--silver-thread-traces-arch: ${tracesArch}">
				<div data-silver-thread-ground></div>
				<svg><path data-silver-thread-path data-silver-thread-monogram="N·E" /></svg>
			</div>
			<section class="invitation-hero"><div class="invitation-hero__background"></div></section>`;
		const host = document.querySelector<HTMLElement>('#gate')!;
		const path = host.querySelector<SVGPathElement>('path')!;
		const ground = host.querySelector<HTMLElement>('[data-silver-thread-ground]')!;
		const onHandover = jest.fn();
		mountSilverThread(host, { reducedMotion: true })!.open(onHandover);
		return { path, ground, onHandover };
	};

	it('hands the stroke over to the underline of the names when the cover asks for it', () => {
		document.body.innerHTML = `
			<div id="gate" style="--silver-thread-reaches-names: true">
				<div data-silver-thread-ground></div>
				<svg><path data-silver-thread-path data-silver-thread-monogram="N·E" /></svg>
			</div>
			<section class="invitation-hero"><div class="invitation-hero__title-wrapper"></div></section>`;
		const host = document.querySelector<HTMLElement>('#gate')!;
		const path = host.querySelector<SVGPathElement>('path')!;
		const ground = host.querySelector<HTMLElement>('[data-silver-thread-ground]')!;
		const names = document.querySelector<HTMLElement>('.invitation-hero__title-wrapper')!;
		const onHandover = jest.fn();
		const thread = mountSilverThread(host, { reducedMotion: false })!;
		// The guest taps before the monogram has finished drawing.
		jest.advanceTimersByTime(300);
		thread.open(onHandover);
		expect(host.dataset.silverThreadReaches).toBe('names');
		expect(names.dataset.silverThreadUnderline).toBe('drawing');

		jest.advanceTimersByTime(780);
		expect(Number(ground.style.opacity || 1)).toBe(1);
		expect(onHandover).not.toHaveBeenCalled();

		jest.advanceTimersByTime(1420);
		expect(onHandover).toHaveBeenCalledTimes(1);
		expect(names.dataset.silverThreadUnderline).toBeUndefined();
		expect(Number(path.style.opacity)).toBe(0);
		expect(Number(ground.style.opacity)).toBe(0);
		jest.advanceTimersByTime(2000);
		expect(onHandover).toHaveBeenCalledTimes(1);
	});

	it('takes the whole monogram away with the ground when the cover has no arch', () => {
		const { path, ground, onHandover } = openThread(false);
		const monogram = path.getAttribute('d');

		jest.advanceTimersByTime(1000);
		expect(Number(path.style.opacity)).toBe(1);
		expect(path.style.strokeDasharray).toBe(`${MONOGRAM_LENGTH} ${MONOGRAM_LENGTH + 1}`);

		jest.advanceTimersByTime(GROUND_GONE_MS);
		expect(Number(path.style.opacity)).toBe(0);
		expect(Number(ground.style.opacity)).toBe(0);
		expect(path.getAttribute('d')).toBe(monogram);
		expect(onHandover).toHaveBeenCalledTimes(1);
	});

	it('keeps the stroke on the cover after the ground fades when there is an arch', () => {
		// jsdom reports a 0×0 frame; the arch branch only needs a measurable box.
		const size = (value: number) => ({ configurable: true, get: () => value });
		const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;
		const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
		Object.defineProperty(HTMLElement.prototype, 'offsetWidth', size(300));
		Object.defineProperty(HTMLElement.prototype, 'offsetHeight', size(420));
		try {
			const { path, ground } = openThread(true);
			jest.advanceTimersByTime(1000 + GROUND_GONE_MS);
			expect(Number(ground.style.opacity)).toBe(0);
			expect(Number(path.style.opacity)).toBe(1);
			jest.advanceTimersByTime(3000);
			expect(Number(path.style.opacity)).toBe(0);
		} finally {
			Object.defineProperty(HTMLElement.prototype, 'offsetWidth', width);
			Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height);
		}
	});
});

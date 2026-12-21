/**
 * @jest-environment jsdom
 */
import {
	SILVER_THREAD_MONOGRAM,
	SILVER_THREAD_MONOGRAMS,
	buildThreadPath,
	mountSilverThread,
	resolveThreadMonogram,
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

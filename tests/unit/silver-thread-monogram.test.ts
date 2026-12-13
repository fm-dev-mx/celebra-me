import {
	SILVER_THREAD_MONOGRAM,
	SILVER_THREAD_MONOGRAMS,
	buildThreadPath,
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

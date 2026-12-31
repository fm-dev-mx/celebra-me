/** @jest-environment node */
import { frame } from '@/components/invitation/veil-reveal/scene';

jest.mock('@/components/invitation/veil-reveal/cloth', () => ({ loadCloth: jest.fn() }));

function box(width: number, height: number) {
	return { left: 0, top: 0, right: width, bottom: height, width, height };
}

function framing(pictureWidth: number) {
	const picture = { getBoundingClientRect: () => box(pictureWidth, 900) };
	const image = { ...picture, closest: () => picture };
	return frame(
		{} as HTMLElement,
		image as unknown as HTMLImageElement,
		{ naturalWidth: 1600, naturalHeight: 1000 } as HTMLImageElement,
		{ getBoundingClientRect: () => box(1425, 900) } as HTMLElement,
		[0.5, 0.4],
	);
}

describe('veil cover framing', () => {
	const original = { window: globalThis.window, style: globalThis.getComputedStyle };

	beforeAll(() => {
		// A 15 px scrollbar gutter: the window is wider than the overlay and the cover.
		Object.assign(globalThis, {
			window: { innerWidth: 1440, innerHeight: 900 },
			getComputedStyle: () => ({
				objectPosition: '50% 50%',
				backgroundColor: 'rgb(24, 40, 42)',
				getPropertyValue: () => '',
			}),
		});
	});

	afterAll(() => {
		Object.assign(globalThis, { window: original.window, getComputedStyle: original.style });
	});

	it('does not darken the edge of a full-width cover beside the scrollbar gutter', () => {
		const result = framing(1425);

		expect(result.width).toBe(1425);
		expect(result.fadeX[0]).toBeGreaterThan(1);
	});

	it('fades a photograph that ends inside the overlay', () => {
		expect(framing(900).fadeX[0]).toBeLessThan(1);
	});
});

import { commercialViewPath, resolveCommercialView } from '@/lib/commercial/commercial-views';

const resolve = (query: string) => resolveCommercialView(new URLSearchParams(query));

describe('commercial views', () => {
	it('opens each view from its own address and defaults to Números', () => {
		expect(commercialViewPath('tecnico')).toBe('/dashboard/commercial?vista=tecnico');
		expect(resolve('vista=numeros')).toBe('numeros');
		expect(resolve('')).toBe('numeros');
		expect(resolve('vista=unknown')).toBe('numeros');
	});

	it('keeps legacy demo report links opening Demos', () => {
		expect(resolve('days=60')).toBe('demos');
		expect(resolve('days=30&vista=tecnico')).toBe('tecnico');
	});
});

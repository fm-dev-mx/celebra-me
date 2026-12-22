import { commercialViewPath, resolveCommercialView } from '@/lib/commercial/commercial-views';

const resolve = (query: string) => resolveCommercialView(new URLSearchParams(query));

describe('commercial views', () => {
	it('opens each view from its own address', () => {
		expect(commercialViewPath('tecnico')).toBe('/dashboard/commercial?vista=tecnico');
		expect(resolve('vista=numeros')).toBe('numeros');
		expect(resolve('')).toBe('ventas');
		expect(resolve('vista=unknown')).toBe('ventas');
	});

	it('sends the addresses saved before the views existed to their new place', () => {
		expect(resolve('days=60')).toBe('demos');
		expect(resolve('folio=CM-1000')).toBe('ventas');
		expect(resolve('days=30&folio=CM-1000')).toBe('ventas');
		expect(resolve('days=30&vista=tecnico')).toBe('tecnico');
	});
});

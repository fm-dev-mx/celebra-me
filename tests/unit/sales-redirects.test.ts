import { redirectOldSalesRoute } from '@/lib/commercial/sales-redirects';

const redirect = (url: string) => {
	const parsed = new URL(url, 'https://panel.test');
	return redirectOldSalesRoute(parsed.pathname, parsed.searchParams);
};

describe('redirectOldSalesRoute', () => {
	it('moves /dashboard/ventas/nueva to /dashboard/ventas preserving query parameters', () => {
		expect(redirect('/dashboard/ventas/nueva')).toBe('/dashboard/ventas');
		expect(redirect('/dashboard/ventas/nueva?cliente=customer-1')).toBe(
			'/dashboard/ventas?cliente=customer-1',
		);
		expect(redirect('/dashboard/ventas/nueva?filtro=por-cobrar&cliente=CM-AB12CD')).toBe(
			'/dashboard/ventas?filtro=por-cobrar&cliente=CM-AB12CD',
		);
		expect(redirect('/dashboard/ventas/nueva?invitacion=inv-1')).toBe(
			'/dashboard/ventas?pedido=nuevo&invitacion=inv-1',
		);
		expect(redirect('/dashboard/ventas/nueva?folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
	});

	it('redirects /dashboard/fichas preserving folio or search reference', () => {
		expect(redirect('/dashboard/fichas')).toBe('/dashboard/ventas');
		expect(redirect('/dashboard/fichas?folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
		expect(redirect('/dashboard/fichas?q=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD',
		);
	});

	it('redirects /dashboard/pedidos preserving cliente, lead, or folio', () => {
		expect(redirect('/dashboard/pedidos')).toBe('/dashboard/ventas');
		expect(redirect('/dashboard/pedidos?cliente=customer-1&lead=lead-9')).toBe(
			'/dashboard/ventas?cliente=customer-1',
		);
		expect(redirect('/dashboard/pedidos?lead=lead-9')).toBe('/dashboard/ventas?cliente=lead-9');
		expect(redirect('/dashboard/pedidos?folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
	});

	it('normalizes legacy query parameters directly on /dashboard/ventas', () => {
		expect(redirect('/dashboard/ventas')).toBeNull();
		expect(redirect('/dashboard/ventas?cliente=customer-1')).toBeNull();
		expect(redirect('/dashboard/ventas?pedido=nuevo&invitacion=inv-1')).toBeNull();
		expect(redirect('/dashboard/ventas?invitacion=inv-1')).toBe(
			'/dashboard/ventas?pedido=nuevo&invitacion=inv-1',
		);
		expect(redirect('/dashboard/ventas?folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
		expect(redirect('/dashboard/ventas?lead=lead-9')).toBe('/dashboard/ventas?cliente=lead-9');
	});

	it('redirects legacy /dashboard/commercial folio and ventas links to /dashboard/ventas', () => {
		expect(redirect('/dashboard/commercial')).toBeNull();
		expect(redirect('/dashboard/commercial?vista=numeros')).toBeNull();
		expect(redirect('/dashboard/commercial?vista=demos')).toBeNull();
		expect(redirect('/dashboard/commercial?vista=tecnico')).toBeNull();
		expect(redirect('/dashboard/commercial?vista=ventas')).toBe('/dashboard/ventas');
		expect(redirect('/dashboard/commercial?folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
		expect(redirect('/dashboard/commercial?vista=ventas&folio=CM-AB12CD')).toBe(
			'/dashboard/ventas?cliente=CM-AB12CD#origen-folio',
		);
	});
});

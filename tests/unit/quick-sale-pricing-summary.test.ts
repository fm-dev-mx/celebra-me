import {
	QUICK_SALE_PACKAGES,
	findQuickSalePackage,
	packagePriceOn,
	priceQuickSale,
	quickSalePackageOptions,
	saleSourceLabel,
} from '@/lib/commercial/quick-sale/sale-sources';
import {
	buildSalesSummary,
	saleMonth,
	type QuickSaleRecord,
} from '@/lib/commercial/quick-sale/sales-summary';

function sale(overrides: Partial<QuickSaleRecord> = {}): QuickSaleRecord {
	return {
		id: 'order-1',
		orderNumber: 'CM-0001',
		status: 'paid',
		customerName: 'Ana',
		eventType: 'xv',
		packageId: 'esencial',
		packageName: 'Invitación Digital de Autor',
		totalAmount: 1899,
		discountAmount: 0,
		amountPaid: 1899,
		refundedAmount: 0,
		saleSource: 'meta_whatsapp',
		isPastSale: false,
		isTestQa: false,
		soldAt: '2026-11-10T18:00:00.000Z',
		confirmedAt: null,
		createdAt: '2026-11-10T18:00:00.000Z',
		cancelledAt: null,
		cancelReason: null,
		invitationId: null,
		invitationTitle: null,
		...overrides,
	};
}

describe('quick sale catalog and pricing', () => {
	it('offers the single catalog package and an off-catalog price', () => {
		expect(QUICK_SALE_PACKAGES.map((pkg) => pkg.regularPrice)).toEqual([2299, null]);
		expect(findQuickSalePackage('custom')?.regularPrice).toBeNull();
		expect(findQuickSalePackage('missing')).toBeUndefined();
	});

	it('knows what each package cost on a given day', () => {
		expect(packagePriceOn('completa', '2026-12-21')).toBe(999);
		// First and last day of `ano-nuevo-2027`, the day before it and a day without a campaign.
		expect(packagePriceOn('completa', '2026-12-15')).toBe(899);
		expect(packagePriceOn('completa', '2026-12-16')).toBe(999);
		expect(packagePriceOn('completa', '2027-01-31')).toBe(999);
		expect(packagePriceOn('completa', '2027-03-15')).toBe(2299);
		expect(packagePriceOn('signature', '2026-12-21')).toBe(2299);
		expect(packagePriceOn('custom', '2026-12-21')).toBeNull();
	});

	it('stores a campaign price as a discount', () => {
		expect(QUICK_SALE_PACKAGES.map((pkg) => pkg.name)).toEqual([
			'Invitación Completa',
			'Otro precio',
		]);
		expect(priceQuickSale('completa', 999)).toEqual({
			listAmount: 2299,
			discountAmount: 1300,
			chargedAmount: 999,
		});
	});

	it('still resolves retired packages so past orders keep their price', () => {
		expect(QUICK_SALE_PACKAGES.map((pkg) => pkg.id)).not.toContain('esencial');
		expect(findQuickSalePackage('signature')).toMatchObject({
			name: 'Invitación + Álbum QR de fotos',
			regularPrice: 2299,
		});
		expect(quickSalePackageOptions('signature').map((pkg) => pkg.id)).toEqual([
			'signature',
			'completa',
			'custom',
		]);
		expect(quickSalePackageOptions('completa')).toBe(QUICK_SALE_PACKAGES);
	});

	it('records a discount when a catalog package is charged below its price', () => {
		expect(priceQuickSale('esencial', 1500)).toEqual({
			listAmount: 1899,
			discountAmount: 399,
			chargedAmount: 1500,
		});
	});

	it('keeps cents exact in the discount', () => {
		expect(priceQuickSale('esencial', 1899 - 0.3).discountAmount).toBe(0.3);
	});

	it('has no discount at, above or off the catalog price', () => {
		expect(priceQuickSale('esencial', 1899).discountAmount).toBe(0);
		expect(priceQuickSale('esencial', 2100)).toEqual({
			listAmount: 2100,
			discountAmount: 0,
			chargedAmount: 2100,
		});
		expect(priceQuickSale('custom', 999)).toEqual({
			listAmount: 999,
			discountAmount: 0,
			chargedAmount: 999,
		});
	});

	it('never turns an unknown (zero) price into a 100% discount', () => {
		expect(priceQuickSale('esencial', 0).discountAmount).toBe(0);
	});

	it('reads a missing origin as «Desconocido»', () => {
		expect(saleSourceLabel(null)).toBe('Desconocido');
		expect(saleSourceLabel('nope')).toBe('Desconocido');
		expect(saleSourceLabel('referral')).toBe('Recomendación');
	});
});

describe('buildSalesSummary', () => {
	it('groups by month in business time (UTC-7), newest first', () => {
		// 2026-11-01 06:30 UTC is still 31 October at UTC-7.
		expect(saleMonth('2026-11-01T06:30:00.000Z')).toBe('2026-10');
		expect(saleMonth('2026-11-01T07:00:00.000Z')).toBe('2026-11');
		const summary = buildSalesSummary([
			sale({ id: 'a', soldAt: '2026-10-05T18:00:00.000Z' }),
			sale({ id: 'b', soldAt: '2026-11-01T03:00:00.000Z' }),
			sale({ id: 'c' }),
		]);
		expect(summary.months.map((month) => [month.month, month.count])).toEqual([
			['2026-11', 1],
			['2026-10', 2],
		]);
	});

	it('falls back to the confirmation and creation dates', () => {
		const summary = buildSalesSummary([
			sale({ soldAt: null, confirmedAt: '2026-09-10T18:00:00.000Z' }),
			sale({
				id: 'b',
				soldAt: null,
				confirmedAt: null,
				createdAt: '2026-08-10T18:00:00.000Z',
			}),
		]);
		expect(summary.months.map((month) => month.month)).toEqual(['2026-09', '2026-08']);
	});

	it('adds revenue, collected money, discounts and the average ticket', () => {
		const [month] = buildSalesSummary([
			sale({ totalAmount: 1500, discountAmount: 399, amountPaid: 500 }),
			sale({ id: 'b', totalAmount: 2299, amountPaid: 2299 }),
			sale({ id: 'c', totalAmount: 0, amountPaid: 0, packageId: null }),
		]).months;
		expect(month).toMatchObject({
			count: 3,
			revenue: 3799,
			collected: 2799,
			discounts: 399,
			averageTicket: 1899.5,
		});
	});

	it('counts a courtesy as a sale without letting it lower the average ticket', () => {
		const [month] = buildSalesSummary([
			sale({ totalAmount: 899, amountPaid: 899 }),
			sale({ id: 'b', totalAmount: 0, amountPaid: 0, isCourtesy: true }),
		]).months;
		expect(month).toMatchObject({ count: 2, revenue: 899, averageTicket: 899 });
	});

	it('has no average ticket when no sale has a price', () => {
		const [month] = buildSalesSummary([sale({ totalAmount: 0, amountPaid: 0 })]).months;
		expect(month?.averageTicket).toBeNull();
	});

	it('breaks revenue down by origin, counting missing origins as unknown', () => {
		const [month] = buildSalesSummary([
			sale({ saleSource: null, totalAmount: 1000 }),
			sale({ id: 'b', saleSource: 'unknown', totalAmount: 500 }),
			sale({ id: 'c', saleSource: 'meta_whatsapp' }),
		]).months;
		expect(month?.sources).toEqual([
			{ source: 'meta_whatsapp', count: 1, revenue: 1899 },
			{ source: 'unknown', count: 2, revenue: 1500 },
		]);
	});

	it('leaves cancelled sales out of revenue and reports their refunds apart', () => {
		const summary = buildSalesSummary([
			sale(),
			sale({ id: 'b', status: 'cancelled', amountPaid: 500, refundedAmount: 300 }),
		]);
		expect(summary.totals.count).toBe(1);
		expect(summary.totals.revenue).toBe(1899);
		expect(summary.cancelled).toEqual({ count: 1, refunded: 300 });
	});

	it('never counts QA test orders, not even as cancelled', () => {
		const summary = buildSalesSummary([
			sale(),
			sale({ id: 'b', isTestQa: true }),
			sale({ id: 'c', isTestQa: true, status: 'cancelled', refundedAmount: 100 }),
		]);
		expect(summary.totals.count).toBe(1);
		expect(summary.cancelled.count).toBe(0);
		expect(summary.excludedTestCount).toBe(2);
	});

	it('returns empty months for no sales', () => {
		const summary = buildSalesSummary([]);
		expect(summary.months).toEqual([]);
		expect(summary.totals.averageTicket).toBeNull();
	});
});

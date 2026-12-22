import {
	balanceDue,
	buildQuickSalePayload,
	cancelledPastSale,
	discountHint,
	emptyQuickSaleForm,
	parseMoney,
	saleStatus,
	todayInCommercialZone,
	validateQuickSaleForm,
	type QuickSaleFormState,
} from '@/components/dashboard/sales/quick-sale-form';

const TODAY = '2026-11-29';

function form(overrides: Partial<QuickSaleFormState> = {}): QuickSaleFormState {
	return {
		...emptyQuickSaleForm(TODAY),
		customerName: 'Ana López',
		saleSource: 'meta_whatsapp',
		...overrides,
	};
}

describe('quick sale form defaults', () => {
	it.each([
		['the last day before ano-nuevo-2027', '2026-12-15', '899'],
		['the first day of ano-nuevo-2027', '2026-12-16', '999'],
		['the last day of ano-nuevo-2027', '2027-01-31', '999'],
		['a day outside every campaign', '2027-03-15', '2299'],
	])('proposes the price of %s', (_label, day, price) => {
		expect(emptyQuickSaleForm(day).chargedAmount).toBe(price);
	});

	it('starts on the Invitación Completa at its current price, paid in full, today', () => {
		expect(emptyQuickSaleForm(TODAY)).toMatchObject({
			packageId: 'completa',
			chargedAmount: '899',
			quotedOn: TODAY,
			payment: 'full',
			soldAt: TODAY,
			saleSource: '',
			isRetroactive: false,
		});
	});

	it('uses the business date (UTC-7), not the UTC one', () => {
		expect(todayInCommercialZone(new Date('2026-11-30T06:59:00.000Z'))).toBe('2026-11-29');
		expect(todayInCommercialZone(new Date('2026-11-30T07:00:00.000Z'))).toBe('2026-11-30');
	});
});

describe('parseMoney', () => {
	it.each([
		['', 0],
		['1899', 1899],
		['$1,899.50', 1899.5],
		[' 2 299 ', 2299],
		['1899.50', 1899.5],
		['1899.', 1899],
		['1.899', 1899],
		['12.500', 12500],
		['1.250.000', 1250000],
	])('reads %p as %p', (text, value) => {
		expect(parseMoney(text)).toBe(value);
	});

	it.each(['abc', '-5', '1.2.3', '.', '1e3', '1,89', '1899,50', '1.899,50', '1899.505'])(
		'rejects %p',
		(text) => {
			expect(parseMoney(text)).toBeNull();
		},
	);
});

describe('validateQuickSaleForm', () => {
	it('accepts a complete sale', () => {
		expect(validateQuickSaleForm(form(), TODAY)).toEqual({});
	});

	it('explains each invalid field in Spanish', () => {
		const errors = validateQuickSaleForm(
			form({
				customerName: ' A ',
				customerEmail: 'ana@',
				eventType: '',
				packageId: 'missing',
				soldAt: '29/11/2026',
				saleSource: '',
				chargedAmount: 'mil',
			}),
			TODAY,
		);
		expect(errors).toEqual({
			customerName: 'Escriba el nombre del cliente.',
			customerEmail: 'Correo inválido.',
			eventType: 'Elija el tipo de evento.',
			packageId: 'Elija un paquete.',
			soldAt: 'Elija la fecha de la venta.',
			saleSource: 'Elija el origen de la venta.',
			chargedAmount: 'Escriba el precio con números, por ejemplo 1899.',
		});
	});

	it('takes the folio in any case, leaves it out when empty and refuses a wrong shape', () => {
		const folioError = (leadCode: string) =>
			validateQuickSaleForm(form({ leadCode }), TODAY).leadCode;
		expect(folioError('')).toBeUndefined();
		expect(folioError(' cm-ab12cd ')).toBeUndefined();
		expect(folioError('CM-12')).toContain('6 letras o números');
		expect(buildQuickSalePayload(form({ leadCode: ' cm-ab12cd ' }), 'key').leadCode).toBe(
			'CM-AB12CD',
		);
		expect(buildQuickSalePayload(form(), 'key')).not.toHaveProperty('leadCode');
	});

	it('rejects a future sale date', () => {
		expect(validateQuickSaleForm(form({ soldAt: '2026-11-30' }), TODAY).soldAt).toBe(
			'La fecha no puede ser futura.',
		);
	});

	it('requires a price for a new sale', () => {
		expect(validateQuickSaleForm(form({ chargedAmount: '' }), TODAY).chargedAmount).toBe(
			'Escriba el precio cobrado.',
		);
	});

	it('lets a retroactive sale skip the price and the origin', () => {
		expect(
			validateQuickSaleForm(
				form({ isRetroactive: true, chargedAmount: '', saleSource: '', payment: 'none' }),
				TODAY,
			),
		).toEqual({});
	});

	it('checks the partial payment amount', () => {
		expect(
			validateQuickSaleForm(form({ payment: 'partial', amountPaid: '' }), TODAY).amountPaid,
		).toBe('Escriba cuánto pagó el cliente.');
		expect(
			validateQuickSaleForm(form({ payment: 'partial', amountPaid: 'x' }), TODAY).amountPaid,
		).toBe('Escriba el monto con números, por ejemplo 500.');
		expect(
			validateQuickSaleForm(form({ payment: 'partial', amountPaid: '3000' }), TODAY)
				.amountPaid,
		).toBe('Lo pagado no puede ser mayor al precio cobrado.');
		expect(
			validateQuickSaleForm(form({ payment: 'partial', amountPaid: '500' }), TODAY),
		).toEqual({});
	});
});

describe('buildQuickSalePayload', () => {
	it('sends a full payment as the charged amount and trims the text', () => {
		expect(
			buildQuickSalePayload(
				form({ customerName: '  Ana López ', customerPhone: ' ', chargedAmount: '1,500' }),
				'key-1',
			),
		).toEqual({
			invitationId: undefined,
			customerName: 'Ana López',
			customerPhone: undefined,
			customerEmail: undefined,
			eventType: 'xv',
			packageId: 'completa',
			chargedAmount: 1500,
			amountPaid: 1500,
			soldAt: TODAY,
			saleSource: 'meta_whatsapp',
			isRetroactive: false,
			idempotencyKey: 'key-1',
		});
	});

	it('records a partial payment, no payment and the linked invitation', () => {
		expect(
			buildQuickSalePayload(form({ payment: 'partial', amountPaid: '500' }), 'k').amountPaid,
		).toBe(500);
		expect(buildQuickSalePayload(form({ payment: 'none' }), 'k').amountPaid).toBe(0);
		expect(buildQuickSalePayload(form({ invitationId: 'inv-1' }), 'k').invitationId).toBe(
			'inv-1',
		);
	});

	it('falls back to an unknown origin for a retroactive sale', () => {
		const payload = buildQuickSalePayload(
			form({ isRetroactive: true, saleSource: '', chargedAmount: '' }),
			'k',
		);
		expect(payload).toMatchObject({
			saleSource: 'unknown',
			chargedAmount: 0,
			isRetroactive: true,
		});
	});
});

describe('a past sale registered as cancelled', () => {
	const cancelled = (overrides: Partial<QuickSaleFormState> = {}) =>
		form({ isRetroactive: true, isCancelled: true, cancelReason: 'Nunca pagó', ...overrides });

	it('only counts when the sale is past', () => {
		expect(cancelledPastSale(cancelled())).toBe(true);
		expect(cancelledPastSale(cancelled({ isRetroactive: false }))).toBe(false);
		expect(cancelledPastSale(form({ isRetroactive: true }))).toBe(false);
	});

	it('asks for the reason', () => {
		expect(validateQuickSaleForm(cancelled({ cancelReason: ' x ' }), TODAY).cancelReason).toBe(
			'Escriba el motivo de la cancelación.',
		);
		expect(validateQuickSaleForm(cancelled(), TODAY).cancelReason).toBeUndefined();
	});

	it('sends no payment and the trimmed reason', () => {
		const payload = buildQuickSalePayload(
			cancelled({ cancelReason: '  Se echó para atrás ', payment: 'full' }),
			'key-1',
		);
		expect(payload).toMatchObject({
			amountPaid: 0,
			isRetroactive: true,
			cancelReason: 'Se echó para atrás',
		});
	});

	it('leaves the reason out of a normal sale', () => {
		const payload = buildQuickSalePayload(
			form({ isCancelled: true, cancelReason: 'Nunca pagó' }),
			'key-1',
		);
		expect(payload).not.toHaveProperty('cancelReason');
	});
});

describe('discountHint', () => {
	it('shows the discount under the catalog price', () => {
		expect(discountHint('completa', '1899')).toMatch(/^Descuento de \$400 sobre \$2,299$/);
		// Retired packages still resolve, so older orders keep their discount.
		expect(discountHint('esencial', '999')).toMatch(/^Descuento de \$900 sobre \$1,899$/);
	});

	it('shows nothing at the catalog price, off catalog or without a price', () => {
		expect(discountHint('completa', '2299')).toBeNull();
		expect(discountHint('custom', '500')).toBeNull();
		expect(discountHint('completa', '')).toBeNull();
		expect(discountHint('completa', 'abc')).toBeNull();
	});
});

describe('saleStatus and balanceDue', () => {
	const base = { isTestQa: false, status: 'paid', totalAmount: 1899, amountPaid: 1899 };

	it.each([
		[{ ...base, isTestQa: true, status: 'cancelled' }, 'test'],
		[{ ...base, status: 'cancelled' }, 'cancelled'],
		[{ ...base, status: 'cancelled', isCourtesy: true, totalAmount: 0 }, 'cancelled'],
		[{ ...base, isCourtesy: true, totalAmount: 0, amountPaid: 0 }, 'courtesy'],
		[{ ...base, totalAmount: 0, amountPaid: 0 }, 'unknown-price'],
		[base, 'paid'],
		[{ ...base, amountPaid: 500 }, 'partial'],
		[{ ...base, amountPaid: 0 }, 'unpaid'],
	])('labels %p as %p', (sale, status) => {
		expect(saleStatus(sale)).toBe(status);
	});

	it('never shows a negative balance', () => {
		expect(balanceDue({ totalAmount: 1899, amountPaid: 500.5 })).toBe(1398.5);
		expect(balanceDue({ totalAmount: 1000, amountPaid: 1200 })).toBe(0);
	});
});

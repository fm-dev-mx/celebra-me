import {
	formatPastSalesCsv,
	parsePastSalesCsv,
	pastSaleKey,
	planPastSales,
	type PastSalesRow,
	type PlanInvitation,
} from '@/lib/commercial/quick-sale/past-sales-csv';

const row = (values: Partial<PastSalesRow> = {}): PastSalesRow => ({
	slug: 'ana',
	tipo_evento: 'xv',
	cliente: 'Cliente Ana',
	fecha_evento: '2026-05-02',
	paquete: '',
	precio: '',
	anticipo: '',
	fecha_venta: '',
	origen: '',
	notas: '',
	...values,
});

const invitation: PlanInvitation = {
	id: 'inv-1',
	slug: 'ana',
	eventType: 'xv',
	clientEmail: null,
	clientWhatsapp: null,
	order: null,
};

const plan = (values: Partial<PastSalesRow>, invitations = [invitation]) =>
	planPastSales([row(values)], invitations, '2026-12-14')[0];

describe('past sales CSV', () => {
	it('reads back what it writes, with accents, commas, quotes and a BOM', () => {
		const rows = [row({ cliente: 'José, "Pepe"', notas: '=1+1' })];
		const text = formatPastSalesCsv(rows);

		expect(text.startsWith('\uFEFF')).toBe(true);
		expect(parsePastSalesCsv(text)).toEqual([{ ...rows[0], notas: "'=1+1" }]);
	});

	it('reads a semicolon sheet', () => {
		const text = formatPastSalesCsv([row()]).replace(/,/g, ';');

		expect(parsePastSalesCsv(text)[0].cliente).toBe('Cliente Ana');
	});

	it('refuses a sheet with a missing column or a bad encoding', () => {
		expect(() => parsePastSalesCsv('slug,cliente\nana,Ana\n')).toThrow('Faltan columnas');
		expect(() => parsePastSalesCsv('slug\n\uFFFD\n')).toThrow('UTF-8');
	});
});

describe('past sales plan', () => {
	it('leaves a row without a sale date for later', () => {
		expect(plan({})).toMatchObject({ action: 'pending', reason: 'Sin fecha_venta.' });
		expect(plan({ precio: '999' })).toMatchObject({
			action: 'pending',
			reason: 'Tiene montos, pero falta fecha_venta.',
		});
	});

	it('builds a retroactive sale with unknown price, package and origin', () => {
		expect(plan({ fecha_venta: '2026-03-01' })).toMatchObject({
			action: 'load',
			input: {
				invitationId: 'inv-1',
				packageId: 'custom',
				chargedAmount: 0,
				amountPaid: 0,
				saleSource: 'unknown',
				isRetroactive: true,
				idempotencyKey: pastSaleKey('inv-1'),
			},
		});
	});

	it('reads amounts and dates as a spreadsheet writes them', () => {
		const result = plan({
			precio: '$1,899.00',
			anticipo: '500',
			fecha_venta: '5/3/2026',
			origen: 'Recomendación',
		});

		expect(result).toMatchObject({
			action: 'load',
			input: {
				chargedAmount: 1899,
				amountPaid: 500,
				soldAt: '2026-03-05',
				saleSource: 'referral',
			},
		});
	});

	it.each([
		[{ precio: '1.899,50' }, 'precio'],
		[{ precio: '100', anticipo: '200' }, 'mayor'],
		[{ fecha_venta: '2026-02-30' }, 'AAAA-MM-DD'],
		[{ fecha_venta: '2026-12-15' }, 'posterior'],
		[{ paquete: 'oro' }, 'paquete'],
		[{ origen: 'radio' }, 'origen'],
		[{ cliente: '' }, 'cliente'],
		[{ slug: 'otra' }, 'invitación activa'],
	])('reports %o as an error', (values, reason) => {
		const result = plan({ fecha_venta: '2026-03-01', ...values });

		expect(result.action).toBe('error');
		expect(result).toHaveProperty('reason', expect.stringContaining(reason));
	});

	it('never loads an invitation that already has a sale', () => {
		const sold = { ...invitation, order: { id: 'order-1', orderNumber: 'ORD-1' } };

		expect(plan({ fecha_venta: '2026-03-01' }, [sold])).toMatchObject({
			action: 'has-sale',
			orderNumber: 'ORD-1',
		});
	});

	it('does not load again a sale that was cancelled', () => {
		const loaded = new Map([
			[pastSaleKey('inv-1'), { orderId: 'order-1', status: 'cancelled', amountPaid: 0 }],
		]);
		const [result] = planPastSales(
			[row({ fecha_venta: '2026-03-01' })],
			[invitation],
			'2026-12-14',
			loaded,
		);

		expect(result).toMatchObject({ action: 'cancelled' });
	});

	it('records the payment an earlier run could not', () => {
		const sold = { ...invitation, order: { id: 'order-1', orderNumber: 'ORD-1' } };
		const loaded = new Map([
			[pastSaleKey('inv-1'), { orderId: 'order-1', status: 'confirmed', amountPaid: 0 }],
		]);
		const [result] = planPastSales(
			[row({ fecha_venta: '2026-03-01', precio: '999', anticipo: '500' })],
			[sold],
			'2026-12-14',
			loaded,
		);

		expect(result).toMatchObject({
			action: 'pay',
			orderId: 'order-1',
			amount: 500,
			paidAt: '2026-03-01',
			idempotencyKey: `${pastSaleKey('inv-1')}:payment`,
		});
	});

	it('ignores the empty rows a spreadsheet leaves and keeps the line numbers', () => {
		const empty = Object.fromEntries(
			Object.keys(row()).map((column) => [column, '']),
		) as PastSalesRow;
		const result = planPastSales([empty, empty, row()], [invitation], '2026-12-14');

		expect(result).toEqual([expect.objectContaining({ line: 4, action: 'pending' })]);
	});

	it('reports a repeated invitation', () => {
		const result = planPastSales([row(), row()], [invitation], '2026-12-14');

		expect(result[1]).toMatchObject({ action: 'error', line: 3 });
	});

	it('gives each invitation a stable UUID key', () => {
		expect(pastSaleKey('inv-1')).toBe(pastSaleKey('inv-1'));
		expect(pastSaleKey('inv-1')).not.toBe(pastSaleKey('inv-2'));
		expect(pastSaleKey('inv-1')).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/,
		);
	});
});

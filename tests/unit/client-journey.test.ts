import {
	deriveLeadJourney,
	deriveOrderJourney,
	type JourneyLead,
	type JourneyOrder,
} from '@/lib/commercial/client-journey';

const TODAY = '2026-12-21';

const order = (overrides: Partial<JourneyOrder> = {}) =>
	deriveOrderJourney(
		{
			status: 'confirmed',
			totalAmount: 1600,
			amountPaid: 0,
			isCourtesy: false,
			isPastSale: false,
			eventDate: '2027-02-20',
			dataRequestStatus: null,
			invitationStatus: null,
			invitationPaid: null,
			...overrides,
		},
		TODAY,
	);

const lead = (overrides: Partial<JourneyLead> = {}) =>
	deriveLeadJourney({ stage: 'new', eventDate: null, isPastSale: false, ...overrides }, TODAY);

const states = ({ steps }: ReturnType<typeof order>) => steps.map((step) => step.state).join(' ');

describe('deriveOrderJourney', () => {
	it('asks for the data of a confirmed order without a deposit', () => {
		const journey = order();
		expect(journey.steps.map((step) => step.label)).toEqual([
			'Contactó',
			'Pidió',
			'Datos',
			'Diseño',
			'Pagada',
		]);
		expect(states(journey)).toBe('done done current pending pending');
		expect(journey).toMatchObject({
			action: 'request_data',
			balanceDue: 1600,
			payment: { tone: 'danger' },
		});
		expect(journey.payment?.label).toMatch(/^Debe/);
	});

	it('keeps the rest of the price due after a deposit', () => {
		const journey = order({ status: 'deposit_paid', amountPaid: 500 });
		expect(journey.balanceDue).toBe(1100);
		expect(journey.payment?.label).toMatch(/^Dio anticipo, debe/);
	});

	it('does not finish the design with the editor’s «approved» status', () => {
		const journey = order({
			dataRequestStatus: 'submitted',
			invitationStatus: 'approved',
			invitationPaid: false,
		});
		expect(states(journey)).toBe('done done done current pending');
		expect(journey.action).toBe('finish_design');
	});

	it('charges a published invitation that still has a balance', () => {
		const journey = order({
			amountPaid: 600,
			dataRequestStatus: 'submitted',
			invitationStatus: 'published',
			invitationPaid: false,
		});
		expect(journey).toMatchObject({
			status: { label: 'Publicada, falta el pago' },
			action: 'register_payment',
			balanceDue: 1000,
		});
		expect(states(journey)).toBe('done done done done current');
	});

	it('still asks for the data when the client paid before sending it', () => {
		const journey = order({ status: 'paid', amountPaid: 1600 });
		expect(states(journey)).toBe('done done current pending done');
		expect(journey).toMatchObject({
			action: 'request_data',
			balanceDue: 0,
			payment: { label: 'Pagado' },
		});
	});

	it('hands over a paid order whose invitation is still unpaid', () => {
		const paid = {
			status: 'paid',
			amountPaid: 1600,
			dataRequestStatus: 'submitted',
			invitationStatus: 'published',
		} as const;
		expect(order({ ...paid, invitationPaid: false })).toMatchObject({
			action: 'deliver',
			status: { label: 'Falta entregar' },
		});
		expect(order({ ...paid, invitationPaid: true })).toMatchObject({
			action: null,
			status: { label: 'Entregada' },
		});
	});

	it.each([
		['the data', { invitationStatus: 'draft' }, 'request_data', 'Faltan datos'],
		[
			'the design',
			{ dataRequestStatus: 'submitted', invitationStatus: 'in_production' },
			'finish_design',
			'En diseño',
		],
	] as const)('asks a paid order for %s before the delivery', (_, facts, action, label) =>
		expect(
			order({ status: 'paid', amountPaid: 1600, invitationPaid: false, ...facts }),
		).toMatchObject({ action, status: { label } }),
	);

	it('owes nothing once cancelled', () => {
		const journey = order({ status: 'cancelled', amountPaid: 500 });
		expect(journey).toMatchObject({
			action: null,
			balanceDue: 0,
			payment: null,
			closed: true,
			status: { label: 'Cancelado' },
		});
		expect(states(journey)).not.toContain('current');
	});

	it('treats a quote as an order that has not been placed', () => {
		const journey = order({ status: 'quoted' });
		expect(states(journey)).toBe('done current pending pending pending');
		expect(journey).toMatchObject({ action: 'confirm_quote', balanceDue: 0 });
		expect(order({ status: 'quoted', eventDate: '2026-12-01' }).action).toBeNull();
	});

	it('expects nothing from a past sale', () => {
		const journey = order({ isPastSale: true, eventDate: '2026-05-02', amountPaid: 900 });
		expect(journey).toMatchObject({
			action: null,
			balanceDue: 0,
			status: { label: 'Venta pasada' },
		});
	});

	it('charges a debt left after the event but asks for no data', () => {
		expect(order({ eventDate: '2026-12-01' })).toMatchObject({
			action: 'register_payment',
			balanceDue: 1600,
		});
	});

	it('charges nothing for a courtesy', () => {
		const journey = order({ isCourtesy: true });
		expect(journey).toMatchObject({
			balanceDue: 0,
			payment: { label: 'Cortesía' },
			action: 'request_data',
		});
	});

	it('does not call an order without a price paid', () => {
		expect(order({ totalAmount: 0 }).payment?.label).toBe('Precio desconocido');
	});
});

describe('deriveLeadJourney', () => {
	it.each([
		['new', 'Nuevo'],
		['qualified', 'Le interesa'],
		['order_confirmed', 'Falta registrar su pedido'],
	] as const)('registers the order of a lead in %s', (stage, label) => {
		expect(lead({ stage })).toMatchObject({ action: 'register_order', status: { label } });
	});

	it.each([
		{ stage: 'lost' },
		{ stage: 'order_cancelled' },
		{ stage: 'paid_delivered' },
		{ eventDate: '2026-12-01' },
		{ isPastSale: true },
	] as const)('expects nothing from %o', (overrides) => {
		expect(lead(overrides)).toMatchObject({ action: null, closed: true });
	});
});

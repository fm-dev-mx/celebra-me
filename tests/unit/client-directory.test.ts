import {
	buildClientDirectory,
	findClient,
	listClients,
	toClientDetail,
	type DirectoryCustomer,
	type DirectoryLead,
	type DirectoryOrder,
	type DirectoryRows,
} from '@/lib/commercial/client-directory';
import type { ClientFilter } from '@/lib/commercial/client-view';

const NOW = new Date('2026-12-21T18:00:00Z');

const lead = (id: string, overrides: Partial<DirectoryLead> = {}): DirectoryLead => ({
	id,
	leadCode: `CM-${id.toUpperCase().padEnd(6, '0')}`,
	customerId: null,
	name: null,
	email: null,
	phone: null,
	phoneE164: null,
	eventType: 'xv',
	eventDate: null,
	channel: 'whatsapp',
	source: null,
	stage: 'new',
	lostReason: null,
	isPastSale: false,
	createdAt: '2026-12-20T18:00:00Z',
	stageChangedAt: null,
	qualifiedAt: null,
	lostAt: null,
	...overrides,
});

const customer = (id: string, overrides: Partial<DirectoryCustomer> = {}): DirectoryCustomer => ({
	id,
	name: `Cliente ${id}`,
	email: null,
	phoneE164: null,
	createdFromLeadId: null,
	createdAt: '2026-12-01T18:00:00Z',
	...overrides,
});

const order = (
	id: string,
	customerId: string,
	overrides: Partial<DirectoryOrder> = {},
): DirectoryOrder => ({
	id,
	orderNumber: `CMO-20261220-${id.toUpperCase()}`,
	customerId,
	leadId: null,
	status: 'confirmed',
	eventType: 'xv',
	eventDate: '2027-02-20',
	packageName: 'Invitación Completa',
	totalAmount: 1600,
	amountPaid: 0,
	isCourtesy: false,
	isPastSale: false,
	createdAt: '2026-12-20T20:00:00Z',
	soldAt: null,
	cancelledAt: null,
	dataRequestStatus: null,
	dataSubmittedAt: null,
	invitationId: null,
	invitationStatus: null,
	invitationPaid: null,
	packageId: 'complete',
	saleSource: null,
	cancelReason: null,
	refundedAmount: 0,
	updatedAt: '2026-12-20T20:00:00Z',
	...overrides,
});

const build = (rows: Partial<DirectoryRows>) =>
	buildClientDirectory({ leads: [], customers: [], orders: [], ...rows }, NOW);

const list = (
	rows: Partial<DirectoryRows>,
	filter: ClientFilter = 'todas',
	query = '',
	offset = 0,
) => listClients(build(rows), { filter, query, offset, now: NOW });

const keys = (result: ReturnType<typeof list>) => result.items.map((item) => item.key);

describe('one entry per person', () => {
	it('shows a lead with an order once, whichever link joins them', () => {
		const phone = '+525512345678';
		const linked: Partial<DirectoryRows>[] = [
			{ leads: [lead('a', { customerId: 'c' })], customers: [customer('c')] },
			{ leads: [lead('a')], customers: [customer('c', { createdFromLeadId: 'a' })] },
			{
				leads: [lead('a')],
				customers: [customer('c')],
				orders: [order('o', 'c', { leadId: 'a' })],
			},
			{
				leads: [lead('a', { phone: '55 1234 5678' })],
				customers: [customer('c', { phoneE164: phone })],
			},
			{
				leads: [lead('a', { email: 'Ana@Correo.mx' })],
				customers: [customer('c', { email: 'ana@correo.mx' })],
			},
		];
		for (const rows of linked) {
			const result = list({ orders: [order('o', 'c')], ...rows });
			expect(keys(result)).toEqual(['c']);
			expect(result.items[0]).toMatchObject({ action: { kind: 'request_data' } });
		}
	});

	it('never joins by name, and leaves an order without a lead on its own', () => {
		const result = list({
			leads: [lead('a', { name: 'Ana López', phone: '5511111111' })],
			customers: [customer('c', { name: 'Ana López' })],
			orders: [order('o', 'c')],
		});
		expect(keys(result).sort()).toEqual(['a', 'c']);
	});

	it('joins nobody when the phone and the email belong to different people', () => {
		const result = list({
			leads: [lead('a', { phone: '5512345678', email: 'b@correo.mx' })],
			customers: [
				customer('c1', { phoneE164: '+525512345678' }),
				customer('c2', { email: 'b@correo.mx' }),
			],
		});
		expect(result.total).toBe(3);
	});

	it('joins two leads of the same phone', () => {
		const result = list({
			leads: [
				lead('a', { phone: '5512345678' }),
				lead('b', { phoneE164: '+525512345678', createdAt: '2026-12-21T10:00:00Z' }),
			],
		});
		expect(result.total).toBe(1);
		expect(result.items[0].folio).toBe('CM-B00000');
	});

	it('joins a new lead to the client whose linked lead has the same phone', () => {
		const result = list({
			leads: [
				lead('a', { customerId: 'c', phone: '5512345678' }),
				lead('b', { phone: '5512345678' }),
			],
			customers: [customer('c', { phoneE164: '+525599999999' })],
			orders: [order('o', 'c')],
		});
		expect(keys(result)).toEqual(['c']);
	});

	it('joins nobody through a lead with the phone of one and the email of another', () => {
		const rows = [
			lead('x', { phone: '5512345678' }),
			lead('y', { name: 'Ana', email: 'b@correo.mx' }),
			lead('z', { phone: '5512345678', email: 'b@correo.mx' }),
		];
		const [x, y, z] = rows;
		for (const leads of [rows, [z, x, y], [y, z, x]])
			expect(keys(list({ leads })).sort()).toEqual(['x', 'y', 'z']);
		for (const leads of [
			[x, z],
			[z, x],
			[y, z],
		])
			expect(list({ leads }).total).toBe(1);
	});

	it('opens a new prospect for a client who writes again after a finished order', () => {
		const rows = {
			leads: [lead('b', { customerId: 'c' })],
			customers: [customer('c')],
			orders: [order('o', 'c', { isPastSale: true, eventDate: '2026-03-01' })],
		};
		expect(list(rows, 'prospectos').items[0].action).toEqual({
			kind: 'register_order',
			label: 'Registrar pedido',
			href: '/dashboard/ventas/nueva?cliente=c&pedido=nuevo',
		});
	});
});

describe('filters', () => {
	it('keeps folios without name or phone apart and out of what is pending', () => {
		const rows = { leads: [lead('x'), lead('a', { name: 'Ana' })] };
		const result = list(rows, 'por-atender');
		expect(keys(result)).toEqual(['a']);
		expect(result.counts).toMatchObject({
			'por-atender': 1,
			prospectos: 1,
			todas: 1,
			'sin-identificar': 1,
		});
		expect(keys(list(rows, 'sin-identificar'))).toEqual(['x']);
		expect(keys(list(rows, 'por-atender', 'cm-x00000'))).toEqual(['x']);
	});

	it('stops asking to attend a prospect after a week without news', () => {
		const old = lead('a', { name: 'Ana', createdAt: '2026-12-10T18:00:00Z' });
		expect(list({ leads: [old] }).counts).toMatchObject({ 'por-atender': 0, prospectos: 1 });
	});

	it('finds a debt that would sit past the first page', () => {
		const customers = Array.from({ length: 60 }, (_, i) => customer(`c${i}`));
		const orders = customers.map((row, i) =>
			order(`o${i}`, row.id, i === 0 ? {} : { status: 'paid', amountPaid: 1600 }),
		);
		const result = list({ customers, orders }, 'por-cobrar');
		expect(keys(result)).toEqual(['c0']);
		expect(result.total).toBe(1);
	});

	it('pages the list with its total', () => {
		const customers = Array.from({ length: 25 }, (_, i) => customer(`c${i}`));
		const first = list({ customers });
		expect(first).toMatchObject({ total: 25, nextOffset: 20 });
		const second = list({ customers }, 'todas', '', 20);
		expect(second).toMatchObject({ total: 25, nextOffset: null });
		expect(new Set([...keys(first), ...keys(second)]).size).toBe(25);
	});

	it('puts the events of this week first, then who just wrote', () => {
		const result = list(
			{
				leads: [lead('a', { name: 'Ana' })],
				customers: [customer('far'), customer('near')],
				orders: [order('1', 'far'), order('2', 'near', { eventDate: '2026-12-24' })],
			},
			'por-atender',
		);
		expect(keys(result)).toEqual(['near', 'a', 'far']);
		expect(result.nextEvent).toMatchObject({ key: 'near', eventDate: '2026-12-24' });
	});
});

describe('search', () => {
	const rows = {
		leads: [lead('a', { name: 'Ana Núñez', customerId: 'c', phone: '5512345678' })],
		customers: [customer('c', { name: 'Ana Núñez', email: 'ana@correo.mx' })],
		orders: [order('o1', 'c')],
	};

	it.each([
		'CM-A00000',
		'55 1234 5678',
		'+52 1 55 1234 5678',
		'nunez ana',
		'ANA@correo',
		'CMO-20261220-O1',
	])('finds a client by %s', (query) =>
		expect(keys(list(rows, 'prospectos', query))).toEqual(['c']),
	);

	it.each([
		['CM-ZZZZZZ', 'unknown_folio'],
		['55 99', 'incomplete_phone'],
		['Zoila', 'no_match'],
	])('explains why %s finds nobody', (query, issue) =>
		expect(list(rows, 'todas', query)).toMatchObject({ total: 0, searchIssue: issue }),
	);
});

describe('client detail', () => {
	const rows = {
		leads: [lead('a', { customerId: 'c', source: 'facebook' })],
		customers: [customer('c')],
		orders: [
			order('o1', 'c', {
				leadId: 'a',
				status: 'paid',
				amountPaid: 1600,
				dataRequestStatus: 'submitted',
				dataSubmittedAt: '2026-12-21T01:00:00Z',
				invitationId: 'inv',
				invitationStatus: 'published',
				invitationPaid: false,
			}),
		],
	};

	it.each(['c', 'a', 'o1', 'cm-a00000', 'CMO-20261220-O1'])('opens by %s', (reference) =>
		expect(findClient(build(rows), reference)?.summary.key).toBe('c'),
	);

	it('finds nobody for an unknown reference', () =>
		expect(findClient(build(rows), 'CM-ZZZZZZ')).toBeNull());

	it('sends the delivery to the invitation and tells the history, newest first', () => {
		const detail = toClientDetail(build(rows)[0]);
		expect(detail.client.action).toMatchObject({
			kind: 'deliver',
			href: '/dashboard/invitaciones/inv',
		});
		expect(detail.openLead).toBeNull();
		expect(detail.source).toBe('facebook');
		expect(detail.history.map((entry) => entry.text)).toEqual([
			'Envió los datos de CMO-20261220-O1',
			'Hizo su pedido CMO-20261220-O1',
			expect.stringContaining('CM-A00000'),
		]);
	});

	it('gives the lead to act on while there is no order', () => {
		const detail = toClientDetail(build({ leads: [lead('a', { name: 'Ana' })] })[0]);
		expect(detail.openLead).toEqual({ id: 'a', leadCode: 'CM-A00000', stage: 'new' });
		expect(detail.client.action).toMatchObject({
			href: '/dashboard/ventas/nueva?cliente=a&pedido=nuevo',
		});
	});
});

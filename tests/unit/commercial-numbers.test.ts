import { workHref } from '@/lib/commercial/client-view';
import { resolveCommercialView } from '@/lib/commercial/commercial-views';
import { buildNumbersAttention, type CommercialNumbers } from '@/lib/commercial/numbers-attention';
import { dateRange } from '@/lib/commercial/numbers-text';
import { presentNumbers } from '@/lib/commercial/numbers-view';
import {
	buildWeeklyFunnel,
	type FunnelFigures,
	type WeeklyFunnel,
} from '@/lib/commercial/weekly-funnel';

// Wednesday; the last closed day is Tuesday 22.
const NOW = new Date('2026-12-23T18:00:00Z');

type Overrides = Partial<Pick<FunnelFigures, 'ads' | 'leads' | 'orders' | 'costPerOrder'>>;

const figures = (startDate: string, endDate: string, extra: Overrides = {}): FunnelFigures => ({
	startDate,
	endDate,
	ads: {
		spend: 280,
		spendDays: 28,
		conversations: 28,
		conversationDays: 28,
		conversationsComplete: true,
		costPerConversation: 10,
	},
	leads: { qualified: 4, lost: 1, lostByReason: [{ reason: 'price', count: 1 }] },
	orders: {
		confirmed: 3,
		fromMeta: 2,
		unknownSource: 0,
		unknownSourceOrderId: null,
		sources: [
			{ source: 'meta_whatsapp', count: 1, revenue: 900 },
			{ source: 'referral', count: 2, revenue: 2000 },
		],
		revenue: 2900,
		collected: 1500,
	},
	costPerOrder: 140,
	...extra,
});

function funnel(
	last4: Overrides = {},
	previous4: Overrides = {},
	extra: Partial<WeeklyFunnel> = {},
) {
	return {
		weeks: [figures('2026-12-14', '2026-12-20', last4)],
		last4: figures('2026-11-23', '2026-12-20', last4),
		previous4: figures('2026-10-26', '2026-11-22', previous4),
		campaigns: [],
		lastSpendDate: '2026-12-22',
		...extra,
	} satisfies WeeklyFunnel;
}

const DOWN: Overrides = { ads: null, leads: null, orders: null, costPerOrder: null };
const NO_SPEND = {
	spend: null,
	spendDays: 0,
	conversations: null,
	conversationDays: 0,
	conversationsComplete: true,
	costPerConversation: null,
};

describe('commercial views', () => {
	it('opens the asked view and falls back to Números', () => {
		const view = (query: string) => resolveCommercialView(new URLSearchParams(query));
		expect(view('vista=numeros')).toBe('numeros');
		expect(view('')).toBe('numeros');
		expect(view('vista=resumen')).toBe('numeros');
	});
});

describe('numbers view', () => {
	const tile = (value: WeeklyFunnel, label: string) =>
		presentNumbers(value).tiles.find((item) => item.label === label)!;

	it('writes ranges the way people read them', () => {
		expect(dateRange('2026-12-07', '2026-12-13')).toBe('7 al 13 dic');
		expect(dateRange('2026-11-30', '2026-12-06')).toBe('30 nov al 6 dic');
	});

	it('shows «Sin dato» and no number at all when every source is down', () => {
		const view = presentNumbers(funnel(DOWN, DOWN, { campaigns: null }));
		for (const item of view.tiles)
			expect(item).toMatchObject({
				value: 'Sin dato',
				notes: [],
				before: '4 semanas anteriores: Sin dato',
			});
		expect(new Set(view.weeks[0].cells.map((cell) => cell.value))).toEqual(
			new Set(['Sin dato']),
		);
		expect(view).toMatchObject({ campaigns: null, sources: null });
	});

	it('keeps a real zero apart from missing data', () => {
		const orders = {
			confirmed: 0,
			fromMeta: 0,
			unknownSource: 0,
			unknownSourceOrderId: null,
			sources: [],
			revenue: 0,
			collected: 0,
		};
		const value = funnel({ orders, ads: NO_SPEND, costPerOrder: null });
		expect(tile(value, 'Pedidos')).toMatchObject({ value: '0', notes: ['De Meta: 0'] });
		expect(tile(value, 'Gasto en anuncios')).toMatchObject({ value: 'Sin dato', notes: [] });
		expect(presentNumbers(value).sources).toEqual([]);
	});

	it('gives a change in ads figures only when both ranges have every day stored', () => {
		const previous = (spendDays: number) => ({
			ads: { ...figures('', '').ads!, spend: 140, spendDays },
		});
		expect(tile(funnel({}, previous(28)), 'Gasto en anuncios').before).toBe(
			'4 semanas anteriores: $140.00 (+100 %)',
		);
		expect(tile(funnel({}, previous(2)), 'Gasto en anuncios').before).toBe(
			'4 semanas anteriores: $140.00 (2 de 28 días)',
		);
		expect(tile(funnel(), 'Pedidos').before).toBe('4 semanas anteriores: 3 (igual)');
	});

	it('says how many days of spend each cost covers', () => {
		const ads = { ...figures('', '').ads!, spendDays: 5 };
		const value = funnel({ ads });
		expect(tile(value, 'Conversaciones por anuncios').notes).toEqual([
			'$10.00 cada una (gasto de 5 de 28 días)',
		]);
		expect(tile(value, 'Pedidos').notes).toEqual([
			'De Meta: 2, a $140.00 cada uno (gasto de 5 de 28 días)',
		]);
		expect(tile(value, 'Leads calificados').notes).toEqual(['Perdidos: 1 (Precio 1)']);
		const { columns, weeks } = presentNumbers(value);
		expect(weeks[0]).toMatchObject({ label: '14 al 20 dic' });
		expect(weeks[0].cells[columns.indexOf('Costo c/u')]).toEqual({
			value: '$10.00',
			note: '5 de 7 días',
		});
	});

	it('compares campaigns by share of spend, conversations and cost', () => {
		const campaign = (id: string, spend: number, conversations: number | null) => ({
			id,
			name: id === 'c' ? null : `Campaña ${id}`,
			spend,
			spendDays: 1,
			conversations,
			conversationDays: conversations === null ? 0 : 1,
			conversationsComplete: true,
			costPerConversation: conversations ? spend / conversations : null,
		});
		const campaigns = [campaign('a', 60, 3), campaign('b', 30, 6), campaign('c', 10, null)];
		const view = presentNumbers(funnel({}, {}, { campaigns })).campaigns!;
		expect(view.rows).toMatchObject([
			{ name: 'Campaña a', spendShare: 60, conversationShare: 33, cost: '$20.00' },
			{ name: 'Campaña b', spendShare: 30, conversationShare: 67, cost: '$5.00' },
			{
				name: 'Campaña c',
				spendShare: 10,
				conversations: 'Sin dato',
				conversationShare: null,
				cost: 'Sin dato',
				days: '1 día con gasto',
			},
		]);
		expect(view.takeaway).toBe(
			'Las conversaciones más baratas vienen de «Campaña b» ($5.00 cada una); las más caras, de «Campaña a» ($20.00 cada una). Con gasto y sin conversaciones registradas: «Campaña c» ($10.00).',
		);
		// One cost has nothing to be compared with.
		const one = presentNumbers(funnel({}, {}, { campaigns: campaigns.slice(1) }));
		expect(one.campaigns!.takeaway).toBe(
			'Con gasto y sin conversaciones registradas: «Campaña c» ($10.00).',
		);
		const alone = presentNumbers(funnel({}, {}, { campaigns: campaigns.slice(1, 2) }));
		expect(alone.campaigns!.takeaway).toBeNull();
	});

	it('never reads days stored before conversations were collected as no conversations', () => {
		const takeaway = (days: [date: string, conversations?: number | null][]) => {
			const ads = days.map(([insight_date, conversations]) => ({
				object_id: 'a',
				insight_date,
				raw: {
					campaign_name: 'Campaña a',
					spend: 50,
					...(conversations === undefined
						? {}
						: { conversations_started: conversations }),
				},
			}));
			return presentNumbers(buildWeeklyFunnel({ ads, leads: [], sales: [] }, NOW)).campaigns!
				.takeaway;
		};
		expect(takeaway([['2026-12-14'], ['2026-12-15', 12], ['2026-12-16', 9]])).toBeNull();
		expect(takeaway([['2026-12-14'], ['2026-12-15']])).toBeNull();
		expect(takeaway([['2026-12-14'], ['2026-12-15', null]])).toBeNull();
		// Every day was asked and Meta sent none, or sent a zero.
		expect(
			takeaway([
				['2026-12-14', null],
				['2026-12-15', 0],
			]),
		).toBe('Con gasto y sin conversaciones registradas: «Campaña a» ($100.00).');
	});

	it('lists where the orders came from, most orders first', () => {
		expect(presentNumbers(funnel()).sources).toEqual([
			{ label: 'Recomendación', count: '2 pedidos', revenue: '$2,000.00' },
			{ label: 'Anuncio Meta · WhatsApp', count: '1 pedido', revenue: '$900.00' },
		]);
	});
});

describe('numbers attention', () => {
	const attention = (numbers: Partial<CommercialNumbers> = {}) =>
		buildNumbersAttention(
			{
				funnel: funnel(),
				month: null,
				failedDeliveries: 0,
				...numbers,
			},
			NOW,
		);
	const ids = (numbers: Partial<CommercialNumbers>) =>
		attention(numbers).items.map((item) => item.id);

	it('lists nothing when everything is up to date', () => {
		expect(attention()).toEqual({ items: [], unread: [] });
	});

	it('names each pending thing with its count and where to solve it', () => {
		const orders = { ...figures('', '').orders!, unknownSource: 1 };
		const { items } = attention({ funnel: funnel({ orders }), failedDeliveries: 3 });
		expect(items.map((item) => [item.title, item.action?.href])).toEqual([
			['1 pedido sin origen', '/dashboard/ventas'],
			['3 envíos a Meta sin confirmar', '/dashboard/commercial?vista=tecnico'],
		]);
	});

	it('opens the order without origin in Ventas', () => {
		const orders = {
			...figures('', '').orders!,
			unknownSource: 1,
			unknownSourceOrderId: 'order-9',
		};
		const [item] = attention({ funnel: funnel({ orders }) }).items;
		expect(item.action?.href).toBe(workHref('order-9', 'editar', 'order-9'));
	});

	it.each([
		['2026-12-20', []], // two days behind: Meta may still be closing them
		['2026-12-19', ['spend']],
		['2026-11-24', ['spend']],
		['2026-11-23', []], // a long pause is not news every day
		[null, []],
	])('asks about missing spend only for a recent gap (%s)', (lastSpendDate, expected) => {
		expect(ids({ funnel: funnel({}, {}, { lastSpendDate }) })).toEqual(expected);
	});

	it('names what it could not check instead of saying nothing is pending', () => {
		const down = attention({
			funnel: funnel(DOWN, DOWN),
			failedDeliveries: null,
		});
		expect(down.items).toEqual([]);
		expect(down.unread).toHaveLength(3);
	});
});

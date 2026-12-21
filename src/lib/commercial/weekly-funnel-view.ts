/** Texts of the weekly funnel: every percentage or cost carries the count behind it. */
import type { FunnelFigures, WeeklyFunnel } from '@/lib/commercial/weekly-funnel';
import { LEAD_LOST_REASON_LABELS } from '@/lib/commercial/lead-record';
import { formatCount, formatCurrency } from '@/lib/tracking/commercial-dashboard';

const NO_DATA = 'Sin dato';

interface FunnelCard {
	label: string;
	value: string;
	helper: string;
}

export interface WeeklyFunnelView {
	cards: FunnelCard[];
	/** Column headers of the weekly table, after the week itself. */
	columns: string[];
	rows: { startDate: string; endDate: string; label: string; cells: string[] }[];
}

const money = (value: number | null | undefined) =>
	value == null ? NO_DATA : formatCurrency(value);
const count = (value: number | null | undefined) => (value == null ? NO_DATA : formatCount(value));
const plural = (value: number, one: string, many: string) =>
	`${formatCount(value)} ${value === 1 ? one : many}`;

function share(part: number | null | undefined, total: number | null | undefined): string {
	if (part == null) return NO_DATA;
	return total
		? `${formatCount(part)} (${Math.round((part / total) * 100)} %)`
		: formatCount(part);
}

type Figure = number | null | undefined;
type Read = (figures: FunnelFigures) => Figure;

/** «En las 4 semanas anteriores: 5 (+20 %)»; the change needs two comparable figures. */
function before(
	funnel: WeeklyFunnel,
	read: Read,
	format: (value: Figure) => string,
	comparable: boolean,
): string {
	const current = read(funnel.last4);
	const previous = read(funnel.previous4);
	const change =
		comparable && current != null && previous
			? Math.round(((current - previous) / previous) * 100)
			: null;
	const sign = change !== null && change > 0 ? '+' : '';
	return `En las 4 semanas anteriores: ${format(previous)}${change === null ? '' : ` (${sign}${change} %)`}.`;
}

/** One card: the figure, what is behind it when it is known, and the four weeks before. */
function card(
	funnel: WeeklyFunnel,
	label: string,
	read: Read,
	format: (value: Figure) => string,
	behind?: string | false | null,
	comparable = true,
): FunnelCard {
	return {
		label,
		value: format(read(funnel.last4)),
		helper: [behind, before(funnel, read, format, comparable)].filter(Boolean).join(' '),
	};
}

const lostReasons = (leads: FunnelFigures['leads']) =>
	(leads?.lostByReason ?? [])
		.map((entry) => `${LEAD_LOST_REASON_LABELS[entry.reason]} ${formatCount(entry.count)}`)
		.join(', ');

function adsCards(funnel: WeeklyFunnel): FunnelCard[] {
	const { ads } = funnel.last4;
	const perConversation =
		ads?.conversations != null &&
		ads.costPerConversation !== null &&
		`${money(ads.spend)} entre ${plural(ads.conversations, 'conversación', 'conversaciones')}.`;
	return [
		card(
			funnel,
			'Gasto en anuncios',
			(range) => range.ads?.spend,
			money,
			ads && `Días con gasto guardado: ${ads.spendDays} de 28 días.`,
		),
		card(
			funnel,
			'Conversaciones por anuncios',
			(range) => range.ads?.conversations,
			count,
			ads && `Días con el dato de Meta: ${ads.conversationDays} de 28 días.`,
			// A count for only part of the spend cannot be compared with a full one.
			[funnel.last4, funnel.previous4].every((range) => range.ads?.conversationsComplete),
		),
		card(
			funnel,
			'Costo por conversación',
			(range) => range.ads?.costPerConversation,
			money,
			perConversation,
		),
	];
}

function orderCards(funnel: WeeklyFunnel): FunnelCard[] {
	const { ads, orders, costPerOrder } = funnel.last4;
	return [
		card(
			funnel,
			'Pedidos confirmados',
			(range) => range.orders?.confirmed,
			count,
			orders && `De Meta: ${formatCount(orders.fromMeta)}.`,
		),
		card(
			funnel,
			'Costo por pedido de Meta',
			(range) => range.costPerOrder,
			money,
			orders &&
				costPerOrder !== null &&
				`${money(ads?.spend)} entre ${plural(orders.fromMeta, 'pedido', 'pedidos')} de Meta.`,
		),
		card(
			funnel,
			'Ingresos',
			(range) => range.orders?.revenue,
			money,
			orders && `Precio acordado de ${plural(orders.confirmed, 'pedido', 'pedidos')}.`,
		),
		card(
			funnel,
			'Cobrado',
			(range) => range.orders?.collected,
			money,
			'Pagado hasta hoy de esos pedidos.',
		),
	];
}

function webCards(funnel: WeeklyFunnel): FunnelCard[] {
	const { web } = funnel.last4;
	const sessionCard = (label: string, read: Read): FunnelCard => ({
		...card(funnel, label, read, count),
		value: share(read(funnel.last4), web?.sessions),
	});
	return [
		card(funnel, 'Sesiones en el sitio', (range) => range.web?.sessions, count),
		sessionCard('Sesiones que vieron una demo', (range) => range.web?.demoSessions),
		sessionCard('Sesiones que tocaron WhatsApp', (range) => range.web?.whatsappSessions),
	];
}

/** How far the figures above can be trusted. */
function confidenceCards({ last4: { orders }, leadsWithoutStage }: WeeklyFunnel): FunnelCard[] {
	const outOf = (part: number, total: number) => `${formatCount(part)} de ${formatCount(total)}`;
	return [
		{
			label: 'Pedidos con origen desconocido',
			value: orders ? outOf(orders.unknownSource, orders.confirmed) : NO_DATA,
			helper: 'Si son muchos, el costo por pedido de Meta sale más alto de lo real.',
		},
		{
			label: 'Leads sin etapa tras 7 días',
			value: leadsWithoutStage
				? outOf(leadsWithoutStage.count, leadsWithoutStage.total)
				: NO_DATA,
			helper: 'Llegaron en estas 8 semanas y siguen en «Nuevo»: faltan en calificados y perdidos.',
		},
	];
}

function buildCards(funnel: WeeklyFunnel): FunnelCard[] {
	const { leads } = funnel.last4;
	return [
		...adsCards(funnel),
		card(funnel, 'Leads calificados', (range) => range.leads?.qualified, count),
		...orderCards(funnel),
		card(
			funnel,
			'Perdidos',
			(range) => range.leads?.lost,
			count,
			leads && leads.lost > 0 && `${lostReasons(leads)}.`,
		),
		...webCards(funnel),
		...confidenceCards(funnel),
	];
}

const shortDate = (date: string) =>
	new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
		new Date(`${date}T00:00:00Z`),
	);

/** A week with some days missing says how many it has. */
function partial(text: string, days: number | undefined): string {
	return days && days < 7 ? `${text} (${days} de 7 días)` : text;
}

const COLUMNS: [string, (week: FunnelFigures) => string][] = [
	['Gasto', ({ ads }) => partial(money(ads?.spend), ads?.spendDays)],
	['Conversaciones', ({ ads }) => partial(count(ads?.conversations), ads?.conversationDays)],
	['Costo por conversación', ({ ads }) => money(ads?.costPerConversation)],
	['Leads calificados', ({ leads }) => count(leads?.qualified)],
	['Pedidos', ({ orders }) => count(orders?.confirmed)],
	['Pedidos de Meta', ({ orders }) => count(orders?.fromMeta)],
	['Costo por pedido de Meta', ({ costPerOrder }) => money(costPerOrder)],
	['Ingresos', ({ orders }) => money(orders?.revenue)],
	['Cobrado', ({ orders }) => money(orders?.collected)],
	[
		'Perdidos',
		({ leads }) =>
			leads?.lost ? `${count(leads.lost)} (${lostReasons(leads)})` : count(leads?.lost),
	],
	['Sesiones', ({ web }) => count(web?.sessions)],
	['Vieron una demo', ({ web }) => share(web?.demoSessions, web?.sessions)],
	['Tocaron WhatsApp', ({ web }) => share(web?.whatsappSessions, web?.sessions)],
];

export function presentWeeklyFunnel(funnel: WeeklyFunnel): WeeklyFunnelView {
	return {
		cards: buildCards(funnel),
		columns: COLUMNS.map(([label]) => label),
		rows: funnel.weeks.map((week) => ({
			startDate: week.startDate,
			endDate: week.endDate,
			label: `${shortDate(week.startDate)} a ${shortDate(week.endDate)}`,
			cells: COLUMNS.map(([, cell]) => cell(week)),
		})),
	};
}

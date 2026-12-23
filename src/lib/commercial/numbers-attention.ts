/** What needs someone today in «Números». Pure: only a pending item is listed, never a zero. */
import { CLIENTS_PAGE } from '@/lib/commercial/client-view';
import { commercialViewPath } from '@/lib/commercial/commercial-views';
import { money, plural, shortDate } from '@/lib/commercial/numbers-text';
import type { WeeklyFunnel } from '@/lib/commercial/weekly-funnel';
import { commercialPeriod } from '@/lib/tracking/commercial-period';

export interface OpenBalances {
	count: number;
	amount: number;
}

/** `null` means the source could not be read. */
export interface CommercialNumbers {
	funnel: WeeklyFunnel;
	openBalances: OpenBalances | null;
	failedDeliveries: number | null;
}

interface AttentionItem {
	id: 'balances' | 'stages' | 'sources' | 'deliveries' | 'spend';
	title: string;
	detail: string;
	action: { label: string; href: string };
}

export interface NumbersAttention {
	items: AttentionItem[];
	/** Checks that could not run, so an empty list is not read as «nothing pending». */
	unread: string[];
}

/**
 * Meta can take a day to close a day, so only a longer gap is worth a look. Past four weeks the
 * spend figure already reads «Sin dato», and a long pause would leave the notice up for good.
 */
const SPEND_GAP_DAYS = { from: 3, to: 28 };
const DAY_MS = 86_400_000;

function balanceItem({ count, amount }: OpenBalances): AttentionItem | null {
	if (count === 0) return null;
	return {
		id: 'balances',
		title: `${plural(count, 'pedido', 'pedidos')} con saldo`,
		detail: `Faltan por cobrar ${money(amount)}.`,
		action: { label: 'Ver pedidos', href: `${CLIENTS_PAGE}?filtro=por-cobrar` },
	};
}

function stageItem({ count }: { count: number }): AttentionItem | null {
	if (count === 0) return null;
	return {
		id: 'stages',
		title: `${plural(count, 'lead', 'leads')} sin etapa`,
		detail: 'Llegaron hace más de 7 días y siguen en «Nuevo»: no cuentan como calificados ni como perdidos.',
		action: { label: 'Marcar etapa', href: `${CLIENTS_PAGE}?filtro=prospectos` },
	};
}

function sourceItem(orders: { unknownSource: number }): AttentionItem | null {
	const { unknownSource } = orders;
	if (unknownSource === 0) return null;
	return {
		id: 'sources',
		title: `${plural(unknownSource, 'pedido', 'pedidos')} sin origen`,
		detail: 'De las últimas 4 semanas. Mientras falte, el costo por pedido de Meta sale más alto de lo real.',
		action: { label: 'Completar en Ventas', href: CLIENTS_PAGE },
	};
}

function deliveryItem(count: number): AttentionItem | null {
	if (count === 0) return null;
	return {
		id: 'deliveries',
		title: `${plural(count, 'envío', 'envíos')} a Meta sin confirmar`,
		detail: 'De los últimos 7 días. Meta no está contando esos resultados en sus anuncios.',
		action: { label: 'Revisar envíos', href: commercialViewPath('tecnico') },
	};
}

/** Paused campaigns store no spend either, so the text asks instead of reporting a failure. */
function spendItem(lastSpendDate: string | null, now: Date): AttentionItem | null {
	if (lastSpendDate === null) return null;
	const yesterday = Date.parse(commercialPeriod(30, now).endDate);
	const gap = (yesterday - Date.parse(lastSpendDate)) / DAY_MS;
	if (gap < SPEND_GAP_DAYS.from || gap > SPEND_GAP_DAYS.to) return null;
	return {
		id: 'spend',
		title: `Sin gasto en anuncios desde el ${shortDate(lastSpendDate)}`,
		detail: 'Si los puso en pausa, es normal. Si siguen activos, falló la lectura de Meta.',
		action: { label: 'Revisar conexión', href: commercialViewPath('tecnico') },
	};
}

export function buildNumbersAttention(
	{ funnel, openBalances, failedDeliveries }: CommercialNumbers,
	now: Date,
): NumbersAttention {
	const { ads, orders } = funnel.last4;
	const items: AttentionItem[] = [];
	const unread: string[] = [];
	const check = <T>(
		source: string,
		value: T | null,
		item: (value: T) => AttentionItem | null,
	) => {
		if (value === null) return unread.push(source);
		const found = item(value);
		if (found) items.push(found);
	};
	check('saldos', openBalances, balanceItem);
	check('etapas de leads', funnel.leadsWithoutStage, stageItem);
	check('origen de pedidos', orders, sourceItem);
	check('envíos a Meta', failedDeliveries, deliveryItem);
	check('gasto en anuncios', ads, () => spendItem(funnel.lastSpendDate, now));
	return { items, unread };
}

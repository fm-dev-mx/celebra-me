/** What needs someone today in «Números». Pure: only a pending item is listed, never a zero. */
import { CLIENTS_PAGE, workHref } from '@/lib/commercial/client-view';
import { commercialViewPath } from '@/lib/commercial/commercial-views';
import { plural, shortDate } from '@/lib/commercial/numbers-text';
import type { SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import type { WeeklyFunnel } from '@/lib/commercial/weekly-funnel';
import { commercialPeriod } from '@/lib/tracking/commercial-period';

/** `null` means the source could not be read. */
export interface CommercialNumbers {
	funnel: WeeklyFunnel;
	/** Sales of the running month. */
	month: SalesSummary['totals'] | null;
	failedDeliveries: number | null;
}

interface AttentionItem {
	id: 'sources' | 'deliveries' | 'spend';
	title: string;
	detail: string;
	action?: { label: string; href: string };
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

function sourceItem(orders: {
	unknownSource: number;
	unknownSourceOrderId: string | null;
}): AttentionItem | null {
	const { unknownSource, unknownSourceOrderId: id } = orders;
	if (unknownSource === 0) return null;
	return {
		id: 'sources',
		title: `${plural(unknownSource, 'pedido', 'pedidos')} sin origen`,
		detail: 'De las últimas 4 semanas. Mientras falte, el costo por pedido de Meta sale más alto de lo real.',
		action: {
			label: 'Completar en Ventas',
			href: id ? workHref(id, 'editar', id) : CLIENTS_PAGE,
		},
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
	};
}

export function buildNumbersAttention(
	{ funnel, failedDeliveries }: CommercialNumbers,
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
	check('origen de pedidos', orders, sourceItem);
	check('envíos a Meta', failedDeliveries, deliveryItem);
	check('gasto en anuncios', ads, () => spendItem(funnel.lastSpendDate, now));
	return { items, unread };
}

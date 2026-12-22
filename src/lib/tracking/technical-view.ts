/** Wording of the «Técnico» view. Pure, so it is tested without a page. */
import { count, dateRange, NO_DATA, plural } from '@/lib/commercial/numbers-text';
import { metaReviewWeek, type MetaWeeklyReview } from '@/lib/meta/weekly-review';
import { commercialPeriod, formatDateTime } from '@/lib/tracking/commercial-period';
import {
	DELIVERY_STATUS_WINDOW_DAYS,
	type DeliveryStatus,
	type MetaDelivery,
	type OrderReference,
} from '@/lib/tracking/meta-delivery';

type Tone = 'success' | 'warning' | 'danger' | 'neutral';

const STATUS: Record<DeliveryStatus, { label: string; tone: Tone; meaning: string }> = {
	correct: {
		label: 'Correcto',
		tone: 'success',
		meaning: 'Meta recibió los envíos recientes. No hay nada que hacer.',
	},
	attention: {
		label: 'En espera',
		tone: 'warning',
		meaning: 'Hay envíos en la cola y salen solos. Revise solo si el número no baja en un día.',
	},
	error: {
		label: 'Con error',
		tone: 'danger',
		meaning:
			'Meta no confirmó algunos envíos recientes. Ábralos en la lista para ver la causa.',
	},
	'safe-disabled': {
		label: 'Desactivado',
		tone: 'neutral',
		meaning: 'Los envíos están apagados a propósito: Meta no recibe pagos ni contactos.',
	},
};

interface PaymentCheck {
	title: string;
	meaning: string;
	orders: OrderReference[];
}

export function presentDelivery(delivery: MetaDelivery) {
	const recent = `últimos ${DELIVERY_STATUS_WINDOW_DAYS} días`;
	const notes = [
		delivery.mode === 'test' && 'Modo de prueba: los envíos no cuentan en los anuncios.',
		delivery.scheduledRetries > 0 &&
			`${plural(delivery.scheduledRetries, 'envío se reintentará solo', 'envíos se reintentarán solos')}.`,
		delivery.expiredClaims > 0 &&
			`${plural(delivery.expiredClaims, 'envío quedó', 'envíos quedaron')} a medias; el siguiente turno de la cola lo recupera.`,
		delivery.olderFailures > 0 &&
			`${plural(delivery.olderFailures, 'envío anterior', 'envíos anteriores')} a ese plazo tampoco se confirmó.`,
	].filter((note): note is string => Boolean(note));
	// With delivery off nothing is created on purpose, so a missing event is not a finding.
	const missing = (orders: OrderReference[]) => (delivery.mode === 'disabled' ? [] : orders);
	const checks: PaymentCheck[] = [
		{
			title: 'Anticipos que no se avisaron a Meta',
			meaning: 'El pago está registrado, pero no se creó su envío.',
			orders: missing(delivery.depositsWithoutEvent),
		},
		{
			title: 'Liquidaciones que no se avisaron a Meta',
			meaning: 'El pedido está pagado por completo, pero no se creó su envío.',
			orders: missing(delivery.settlementsWithoutEvent),
		},
		{
			title: 'Pedidos con más cobrado que su precio',
			meaning: 'Revise si un pago se registró dos veces o si falta corregir el precio.',
			orders: delivery.overpaidOrders,
		},
	].filter((check) => check.orders.length > 0);
	const status = STATUS[delivery.status];
	return {
		...status,
		// Deliveries can all be fine while a payment never became one.
		meaning:
			delivery.status === 'correct' && checks.length > 0
				? 'Meta recibió los envíos recientes, pero hay pagos por revisar.'
				: status.meaning,
		tiles: [
			{ label: 'En espera', value: count(delivery.waiting), note: 'en la cola' },
			{ label: 'Con error', value: count(delivery.failed), note: recent },
			{ label: 'Sin confirmar', value: count(delivery.unconfirmed), note: recent },
		],
		notes,
		checks,
	};
}

const NOTICES: Record<MetaWeeklyReview['notice'], string> = {
	pending: 'El aviso por correo está pendiente.',
	sent: 'El aviso se entregó.',
	unconfigured: 'El aviso no está configurado.',
	failed: 'El aviso no se entregó; se intentará de nuevo.',
};

const percent = (value: number | null) => (value === null ? NO_DATA : `${value} %`);

export function presentQuality(report: MetaWeeklyReview, now = new Date()) {
	const expected = metaReviewWeek(commercialPeriod(30, now).endDate).endDate;
	const days = report.insights?.adsDays;
	return {
		week: `Semana del ${dateRange(report.startDate, report.endDate)}`,
		stale: report.endDate !== expected,
		made: `Generado el ${formatDateTime(report.generatedAt)}. ${NOTICES[report.notice]}`,
		adsDays:
			days === 7
				? null
				: days === undefined
					? 'No se pudo comprobar el gasto en anuncios de esa semana.'
					: `Gasto en anuncios guardado: ${days} de 7 días de esa semana.`,
		events: (report.quality ?? []).map((event) => ({
			name: event.event,
			match: event.emq === null ? NO_DATA : `${event.emq} de 10`,
			coverage: percent(event.coverage),
			browserKeys: percent(event.browserKeys),
			serverKeys: percent(event.serverKeys),
			dedupCoverage: percent(event.dedupCoverage),
		})),
	};
}

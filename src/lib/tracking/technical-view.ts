/** Wording of the «Técnico» view. Pure, so it is tested without a page. */
import { count, plural } from '@/lib/commercial/numbers-text';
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

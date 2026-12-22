import React, { useState } from 'react';
import ConfirmModal from '@/components/dashboard/intake/ConfirmModal';
import { money } from '@/lib/commercial/numbers-text';
import { formatDateTime } from '@/lib/tracking/commercial-period';
import type { MetaDeliveryQueueRow } from '@/lib/tracking/meta-delivery';

interface OutboxLogListProps {
	conversions: MetaDeliveryQueueRow[];
	deliveryDisabled: boolean;
	processingConversions: boolean;
	onProcessConversions: () => void;
	onRequeueEvent: (eventId: string, reason: string) => void | Promise<void>;
}

const STATUS_LABELS: Record<MetaDeliveryQueueRow['status'], string> = {
	pending: 'Pendiente',
	sending: 'Enviando...',
	failed: 'Error de envío',
	skipped: 'Omitido',
	ambiguous: 'Entrega por confirmar',
};

const RECOVERABLE: ReadonlySet<string> = new Set(['failed', 'skipped', 'ambiguous']);

/** What the database knows about one event, only the facts that exist. */
function eventFacts(event: MetaDeliveryQueueRow): [label: string, value: string | number][] {
	const facts: [string, string | number | null][] = [
		['ID', event.event_id],
		['Intentos', event.attempt_count],
		['Próximo intento', event.next_attempt_at && formatDateTime(event.next_attempt_at)],
		['Reclamado', event.claimed_at && formatDateTime(event.claimed_at)],
		['Vence el reclamo', event.claim_expires_at && formatDateTime(event.claim_expires_at)],
		['Código', event.last_error_code],
		['Detalle', event.last_error_message],
		['Eventos recibidos por Meta', event.provider_events_received],
		['Referencia de Meta', event.provider_trace_id],
	];
	return facts.filter((fact): fact is [string, string | number] => fact[1] !== null);
}

const OutboxItem: React.FC<{
	event: MetaDeliveryQueueRow;
	busy: boolean;
	onRecover: ((reason: string) => void) | null;
}> = ({ event, busy, onRecover }) => {
	const askReason = () => {
		const reason = window.prompt('Explique por qué debe recuperarse este evento:')?.trim();
		if (reason) onRecover?.(reason);
	};
	return (
		<div className="outbox-item">
			<div className="outbox-item-row">
				<strong>{event.event_name}</strong>
				<span className={`status-badge-custom status-${event.status}`}>
					{STATUS_LABELS[event.status]}
				</span>
			</div>
			<p className="outbox-item-meta">
				{formatDateTime(event.created_at)}
				{Number(event.value) > 0 && ` · ${money(event.value)}`}
			</p>
			<details className="outbox-item-details">
				<summary>Ver detalle técnico</summary>
				{eventFacts(event).map(([label, value]) => (
					<p key={label}>
						{label}: {value}
					</p>
				))}
				{event.attempt_history.length > 0 && (
					<div>
						<strong>Historial de intentos</strong>
						{event.attempt_history.map((attempt) => (
							<p key={attempt.attempt_number}>
								#{attempt.attempt_number} · {attempt.outcome || 'En curso'} ·{' '}
								{formatDateTime(attempt.started_at)}
							</p>
						))}
					</div>
				)}
				{event.recovery_history.length > 0 && (
					<div>
						<strong>Historial de recuperación</strong>
						{event.recovery_history.map((recovery) => (
							<p key={recovery.created_at}>
								{recovery.source_status} → {recovery.destination_status} ·{' '}
								{recovery.reason}
							</p>
						))}
					</div>
				)}
			</details>
			{onRecover && (
				<div className="outbox-item-actions">
					<button
						type="button"
						className="btn-secondary btn-small btn-requeue"
						disabled={busy}
						onClick={askReason}
					>
						Recuperar evento
					</button>
				</div>
			)}
		</div>
	);
};

const OutboxLogList: React.FC<OutboxLogListProps> = ({
	conversions,
	deliveryDisabled,
	processingConversions,
	onProcessConversions,
	onRequeueEvent,
}) => {
	const [pendingRecovery, setPendingRecovery] = useState<{ id: string; reason: string } | null>(
		null,
	);
	const [recovering, setRecovering] = useState(false);

	const confirmRecovery = async (id: string, reason: string) => {
		setRecovering(true);
		try {
			await onRequeueEvent(id, reason);
		} finally {
			setRecovering(false);
			setPendingRecovery(null);
		}
	};

	return (
		<div className="dashboard-card outbox-console">
			<div className="outbox-item-row">
				<h3>Envíos que Meta no ha recibido</h3>
				{!deliveryDisabled && conversions.length > 0 && (
					<button
						type="button"
						className="btn-secondary btn-small"
						disabled={processingConversions}
						onClick={onProcessConversions}
					>
						{processingConversions ? 'Procesando...' : 'Procesar cola'}
					</button>
				)}
			</div>
			<p>
				{deliveryDisabled
					? 'Los envíos están desactivados: estos registros son solo diagnósticos y no requieren una acción.'
					: 'Se envían solos; «Procesar cola» los intenta en este momento. Aparecen los 50 más recientes.'}
			</p>

			<div className="outbox-list">
				{conversions.length === 0 ? (
					<p>No hay envíos pendientes ni con error.</p>
				) : (
					conversions.map((event) => (
						<OutboxItem
							key={event.id}
							event={event}
							busy={processingConversions}
							onRecover={
								!deliveryDisabled && RECOVERABLE.has(event.status)
									? (reason) => setPendingRecovery({ id: event.id, reason })
									: null
							}
						/>
					))
				)}
			</div>
			{pendingRecovery && (
				<ConfirmModal
					title="¿Recuperar este evento?"
					message={`El evento volverá a la cola de envío con el motivo registrado: «${pendingRecovery.reason}».`}
					confirmLabel="Recuperar evento"
					loading={recovering}
					onConfirm={() =>
						void confirmRecovery(pendingRecovery.id, pendingRecovery.reason)
					}
					onCancel={() => setPendingRecovery(null)}
				/>
			)}
		</div>
	);
};
export default OutboxLogList;

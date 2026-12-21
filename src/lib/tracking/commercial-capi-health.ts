import type {
	CommercialDashboardSummary,
	CommercialHealthCheck,
	HealthSeverity,
} from '@/lib/tracking/commercial-dashboard';
import { formatDateTime } from '@/lib/tracking/commercial-period';

function count(value: number): string {
	return new Intl.NumberFormat('es-MX').format(value);
}

function dateTime(value: string | null): string {
	return value ? formatDateTime(value) : 'Sin datos';
}

export function buildCapiHealthChecks(
	summary: CommercialDashboardSummary,
	capiStatus: HealthSeverity,
	capiModeLabel: string,
): CommercialHealthCheck[] {
	const counts = summary.conversionStatusCounts;
	const recent = summary.recentConversionStatusCounts;
	const olderFailures = counts.failed + counts.ambiguous - recent.failed - recent.ambiguous;
	return [
		{ label: 'Modo actual', status: capiStatus, value: capiModeLabel },
		{
			label: 'Pendientes',
			status: counts.pending === 0 ? 'correct' : 'attention',
			value: count(counts.pending),
		},
		{ label: 'Ignorados', status: 'safe-disabled', value: count(counts.skipped) },
		{
			label: 'Por confirmar (últimos 7 días)',
			status: recent.ambiguous > 0 ? 'error' : 'correct',
			value: count(recent.ambiguous),
		},
		{
			label: 'Fallidos (últimos 7 días)',
			status: recent.failed > 0 ? 'error' : 'correct',
			value: count(recent.failed),
		},
		{
			label: 'Fallidos o por confirmar anteriores (histórico)',
			status: 'safe-disabled',
			value: count(olderFailures),
			helper: 'No cuentan para el estado actual; siguen en la cola para su revisión.',
		},
		{
			label: 'Órdenes sin fila de conversión',
			status: summary.ordersWithDepositMissingCapi > 0 ? 'attention' : 'correct',
			value: count(summary.ordersWithDepositMissingCapi),
			helper: 'Diagnóstico técnico; no forma parte de las alertas comerciales.',
		},
		{
			label: 'Pagos históricos sin Purchase',
			status:
				(summary.historicalPaidOrdersWithoutPurchase?.length ?? 0) > 0
					? 'attention'
					: 'correct',
			value: count(summary.historicalPaidOrdersWithoutPurchase?.length ?? 0),
			helper: 'Diagnóstico técnico para revisión del propietario; no repara ni reenvía eventos.',
		},
		{
			label: 'Liquidaciones sin evento',
			status: (summary.settledOrdersWithoutEvent?.length ?? 0) > 0 ? 'attention' : 'correct',
			value: count(summary.settledOrdersWithoutEvent?.length ?? 0),
			helper: 'Pedidos liquidados sin evento de liquidación en la cola; no reenvía eventos.',
		},
		{
			label: 'Reclamos vencidos',
			status: summary.staleSendingEvents > 0 ? 'error' : 'correct',
			value: count(summary.staleSendingEvents),
		},
		{
			label: 'Reintentos futuros',
			status: summary.futureRetryEvents > 0 ? 'attention' : 'correct',
			value: count(summary.futureRetryEvents),
		},
		{
			label: 'Conversiones sin orden',
			status: summary.outboxRowsMissingOrder > 0 ? 'error' : 'correct',
			value: count(summary.outboxRowsMissingOrder),
		},
		{
			label: 'Terminales con estado activo',
			status: summary.terminalEventsWithActiveDeliveryState > 0 ? 'error' : 'correct',
			value: count(summary.terminalEventsWithActiveDeliveryState),
		},
		{ label: 'Enviados', status: 'correct', value: count(counts.sent) },
		{
			label: 'Último intento',
			status: capiStatus,
			value: dateTime(summary.lastConversionAttemptAt),
		},
	];
}

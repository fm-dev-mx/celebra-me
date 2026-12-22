import { useCallback, useEffect, useState } from 'react';
import { fetchPayments } from '@/components/dashboard/clients/clients-api';
import { formatDay } from '@/components/dashboard/clients/ClientTags';
import type { SalesOrderPayment } from '@/lib/commercial/orders.repository';
import { formatMxn } from '@/lib/shared/dashboard-format';
import { commercialDate } from '@/lib/tracking/commercial-period';

const PAYMENT_LABELS = { deposit: 'Anticipo', installment: 'Abono', settlement: 'Liquidación' };

/** The payments of one order. It fails and retries on its own, without the rest of the client. */
export default function ClientPayments({ orderId }: { orderId: string }) {
	const [payments, setPayments] = useState<SalesOrderPayment[] | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(async () => {
		setFailed(false);
		try {
			setPayments(await fetchPayments(orderId));
		} catch {
			setFailed(true);
		}
	}, [orderId]);
	useEffect(() => void load(), [load]);

	if (failed)
		return (
			<div role="alert" className="clients__error">
				<p>No se pudieron cargar los pagos.</p>
				<button type="button" className="btn-secondary" onClick={() => void load()}>
					Reintentar<span className="sr-only"> los pagos</span>
				</button>
			</div>
		);
	if (!payments) return <p role="status">Cargando pagos…</p>;
	if (!payments.length) return <p className="clients__meta">Sin pagos registrados.</p>;
	return (
		<ul className="clients__history" aria-label="Pagos">
			{payments.map((payment) => (
				<li key={payment.id}>
					{PAYMENT_LABELS[payment.kind]} · {formatMxn(payment.amount)} ·{' '}
					{formatDay(commercialDate(new Date(payment.paidAt)))}
				</li>
			))}
		</ul>
	);
}

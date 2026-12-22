import InvitationDataPanel from '@/components/dashboard/commercial/InvitationDataPanel';
import { ORDER_STAGE_LABELS, getOrderPaymentStatus } from '@/lib/commercial/order-payment-status';
import type { SalesOrder } from '@/lib/commercial/orders.repository';
import { formatMxn as money } from '@/lib/shared/dashboard-format';

export const orderPaymentLabel = (order: SalesOrder) =>
	({ quoted: 'Cotizado', partial: 'Pagado parcial', paid: 'Pagado', lost: 'Perdido' })[
		getOrderPaymentStatus(order)
	];

export const registeredTitle = (order: SalesOrder) =>
	order.amountPaid > 0 ? 'Pago registrado' : 'Pedido confirmado sin anticipo';

/** Last step of «Crear pedido»: the order is a sale, with or without a payment. */
export default function OrderRegistered({
	order,
	onStartNew,
}: {
	order: SalesOrder;
	onStartNew: () => void;
}) {
	const label =
		order.amountPaid > 0 ? orderPaymentLabel(order) : ORDER_STAGE_LABELS[order.status];
	return (
		<>
			<p>
				{order.orderNumber} · {label} · Saldo pendiente:{' '}
				{money(Math.max(0, order.totalAmount - order.amountPaid))}
			</p>
			<h3>Datos de su invitación</h3>
			<InvitationDataPanel key={order.id} orderId={order.id} autoIssue />
			<button className="btn-secondary" type="button" onClick={onStartNew}>
				Crear otro pedido
			</button>
		</>
	);
}

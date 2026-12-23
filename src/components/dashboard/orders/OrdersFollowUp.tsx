import {
	PENDING_LABELS,
	balanceOf,
	buildAgenda,
	daysUntil,
	groupOrdersByStage,
	isUrgentOn,
	type FollowUpOrder,
} from '@/lib/commercial/order-follow-up';
import { formatMxn as money } from '@/lib/shared/dashboard-format';

const eventDateLabel = (value: string) =>
	new Date(`${value}T12:00:00`).toLocaleDateString('es-MX', { dateStyle: 'long' });

function whenLabel(eventDate: string, today: string) {
	const days = daysUntil(eventDate, today);
	if (days < 0) return 'Evento pasado';
	if (days === 0) return 'Hoy';
	if (days === 1) return 'Mañana';
	return `En ${days} días`;
}

interface Props {
	orders: FollowUpOrder[];
	today: string;
	/** Where an order is worked on, by its number, when it has a screen to open. */
	hrefOf?: (orderNumber: string) => string;
}

function OrderName({ orderNumber, hrefOf }: { orderNumber: string } & Pick<Props, 'hrefOf'>) {
	return hrefOf ? <a href={hrefOf(orderNumber)}>{orderNumber}</a> : orderNumber;
}

/** The seven stages as columns. A card that needs action this week says so in words. */
export function OrdersStageBoard({ orders, today, hrefOf }: Props) {
	const columns = groupOrdersByStage(orders);
	return (
		<div className="orders-workspace__board" role="list" aria-label="Pedidos por etapa">
			{columns.map((column) => (
				<section
					key={column.key}
					className="orders-workspace__column"
					role="listitem"
					aria-label={`${column.label}: ${column.orders.length}`}
				>
					<h3>
						{column.label} <span>({column.orders.length})</span>
					</h3>
					{column.orders.map((order) => (
						<article
							key={order.id}
							className="orders-workspace__card"
							data-urgent={isUrgentOn(order, today)}
						>
							<strong>
								<OrderName orderNumber={order.orderNumber} hrefOf={hrefOf} />
							</strong>
							{order.eventDate && (
								<p>
									{eventDateLabel(order.eventDate)} ·{' '}
									{whenLabel(order.eventDate, today)}
								</p>
							)}
							{balanceOf(order) > 0 && <p>Saldo: {money(balanceOf(order))}</p>}
							{isUrgentOn(order, today) && (
								<p className="orders-workspace__flag">
									Requiere acción esta semana
								</p>
							)}
						</article>
					))}
				</section>
			))}
		</div>
	);
}

/** Upcoming events by date with what each order still lacks. */
export function OrdersAgenda({ orders, today, hrefOf }: Props) {
	const agenda = buildAgenda(orders, today);
	if (!agenda.length) return <p>No hay eventos próximos con fecha en estos pedidos.</p>;
	return (
		<ol className="orders-workspace__agenda" aria-label="Próximos eventos">
			{agenda.map((entry) => (
				<li
					key={entry.order.id}
					className="orders-workspace__card"
					data-urgent={entry.urgent}
				>
					<strong>
						{eventDateLabel(entry.eventDate)} · {whenLabel(entry.eventDate, today)}
					</strong>
					<p>
						<OrderName orderNumber={entry.order.orderNumber} hrefOf={hrefOf} />
					</p>
					{entry.urgent && (
						<p className="orders-workspace__flag">Requiere acción esta semana</p>
					)}
					<p>
						{entry.pending.length
							? entry.pending
									.map((kind) =>
										kind === 'balance'
											? `${PENDING_LABELS.balance}: ${money(balanceOf(entry.order))}`
											: PENDING_LABELS[kind],
									)
									.join(' · ')
							: 'Sin pendientes'}
					</p>
				</li>
			))}
		</ol>
	);
}

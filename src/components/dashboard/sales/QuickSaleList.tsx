import { useState } from 'react';
import { saleSourceLabel } from '@/lib/commercial/quick-sale/sale-sources';
import type { QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';
import { labelCommercialEventType } from '@/lib/tracking/commercial-presentation';
import type { LeadCardOutcome } from '@/components/dashboard/commercial/LeadCardNotice';
import QuickSaleActionPanel, {
	type QuickSalePanel,
} from '@/components/dashboard/sales/QuickSaleActions';
import {
	SALE_STATUS_LABELS,
	balanceDue,
	formatMoney,
	saleDateLabel,
	saleStatus,
} from '@/components/dashboard/sales/quick-sale-form';

interface Props {
	sales: QuickSaleRecord[];
	today: string;
	onChanged: (text: string, outcome: LeadCardOutcome) => void;
}

const PANEL_LABELS: Record<QuickSalePanel, string> = {
	edit: 'Editar',
	payment: 'Registrar pago',
	'correct-price': 'Corregir precio o cortesía',
	cancel: 'Cancelar o reembolsar',
	'mark-test': 'Marcar como prueba (QA)',
};

function availablePanels(sale: QuickSaleRecord): QuickSalePanel[] {
	if (sale.isTestQa) return [];
	if (sale.status === 'cancelled') return ['edit', 'mark-test'];
	const panels: QuickSalePanel[] = ['edit'];
	if (balanceDue(sale) > 0) panels.push('payment');
	if (sale.totalAmount > 0 && !sale.isCourtesy) panels.push('correct-price');
	panels.push('cancel', 'mark-test');
	return panels;
}

function SaleAmounts({ sale }: { sale: QuickSaleRecord }) {
	if (sale.isCourtesy) return <span>Cortesía · sin costo</span>;
	if (sale.totalAmount <= 0) return <span>Precio desconocido</span>;
	return (
		<span>
			{formatMoney(sale.totalAmount)}
			{sale.discountAmount > 0 ? ` (descuento ${formatMoney(sale.discountAmount)})` : ''}
			{sale.amountPaid < sale.totalAmount ? ` · pagado ${formatMoney(sale.amountPaid)}` : ''}
			{sale.refundedAmount > 0 ? ` · reembolsado ${formatMoney(sale.refundedAmount)}` : ''}
		</span>
	);
}

export default function QuickSaleList({ sales, today, onChanged }: Props) {
	const [open, setOpen] = useState<{ id: string; panel: QuickSalePanel } | null>(null);

	if (sales.length === 0)
		return <p className="quick-sale-list__empty">Todavía no hay ventas registradas.</p>;

	return (
		<ul className="quick-sale-list" aria-label="Ventas recientes">
			{sales.map((sale) => {
				const status = saleStatus(sale);
				const isOpen = open?.id === sale.id;
				return (
					<li
						key={sale.id}
						className={`quick-sale-list__item quick-sale-list__item--${status}`}
					>
						<div className="quick-sale-list__head">
							<strong>{sale.customerName}</strong>
							<span className={`quick-sale-status quick-sale-status--${status}`}>
								{SALE_STATUS_LABELS[status]}
							</span>
						</div>
						<p className="quick-sale-list__meta">
							{sale.orderNumber} · {saleDateLabel(sale.soldAt)} ·{' '}
							{labelCommercialEventType(sale.eventType)} · {sale.packageName} ·{' '}
							{saleSourceLabel(sale.saleSource)}
							{sale.isPastSale ? ' · venta pasada' : ''}
						</p>
						<p className="quick-sale-list__meta">
							<SaleAmounts sale={sale} />
							{sale.invitationTitle
								? ` · ${sale.invitationTitle}`
								: ' · sin invitación'}
						</p>
						{sale.cancelReason ? (
							<p className="quick-sale-list__meta">Motivo: {sale.cancelReason}</p>
						) : null}
						<div className="quick-sale-list__actions">
							{availablePanels(sale).map((panel) => (
								<button
									key={panel}
									type="button"
									className="btn-ghost"
									aria-expanded={isOpen && open?.panel === panel}
									onClick={() =>
										setOpen(
											isOpen && open?.panel === panel
												? null
												: { id: sale.id, panel },
										)
									}
								>
									{PANEL_LABELS[panel]}
								</button>
							))}
						</div>
						{isOpen && open ? (
							<QuickSaleActionPanel
								key={open.panel}
								sale={sale}
								panel={open.panel}
								today={today}
								onClose={() => setOpen(null)}
								onDone={(text, leadCard) => {
									setOpen(null);
									onChanged(text, { orderId: sale.id, leadCard });
								}}
							/>
						) : null}
					</li>
				);
			})}
		</ul>
	);
}

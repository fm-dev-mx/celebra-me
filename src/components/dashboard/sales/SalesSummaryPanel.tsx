import { useState } from 'react';
import { saleSourceLabel } from '@/lib/commercial/quick-sale/sale-sources';
import type { SalesSummary } from '@/lib/commercial/quick-sale/sales-summary';
import { formatMoney, monthLabel } from '@/components/dashboard/sales/quick-sale-form';

interface Props {
	summary: SalesSummary;
}

export default function SalesSummaryPanel({ summary }: Props) {
	const [month, setMonth] = useState(summary.months[0]?.month ?? '');
	const current = summary.months.find((item) => item.month === month) ?? summary.months[0];

	if (!current)
		return (
			<section className="sales-summary" aria-label="Resumen de ventas">
				<p className="quick-sale-list__empty">Aún no hay ventas para resumir.</p>
			</section>
		);

	const cards = [
		{ label: 'Ventas', value: String(current.count) },
		{ label: 'Ingresos', value: formatMoney(current.revenue) },
		{ label: 'Cobrado', value: formatMoney(current.collected) },
		{
			label: 'Ticket promedio',
			value:
				current.averageTicket === null ? 'Sin precio' : formatMoney(current.averageTicket),
		},
		{ label: 'Descuentos', value: formatMoney(current.discounts) },
	];

	return (
		<section className="sales-summary" aria-label="Resumen de ventas">
			<label className="quick-sale-form__field sales-summary__month">
				<span>Mes</span>
				<select value={current.month} onChange={(event) => setMonth(event.target.value)}>
					{summary.months.map((item) => (
						<option key={item.month} value={item.month}>
							{monthLabel(item.month)}
						</option>
					))}
				</select>
			</label>
			<dl className="sales-summary__cards">
				{cards.map((card) => (
					<div key={card.label} className="sales-summary__card">
						<dt>{card.label}</dt>
						<dd>{card.value}</dd>
					</div>
				))}
			</dl>
			<h4 className="sales-summary__subtitle">Por origen</h4>
			<ul className="sales-summary__sources">
				{current.sources.map((item) => (
					<li key={item.source}>
						<span>{saleSourceLabel(item.source)}</span>
						<span>
							{item.count} · {formatMoney(item.revenue)}
						</span>
					</li>
				))}
			</ul>
			<p className="sales-summary__footnote">
				Total histórico: {summary.totals.count} ventas,{' '}
				{formatMoney(summary.totals.revenue)}.
				{summary.cancelled.count > 0
					? ` Canceladas: ${summary.cancelled.count} (reembolsado ${formatMoney(summary.cancelled.refunded)}).`
					: ''}
				{summary.excludedTestCount > 0
					? ` Pruebas (QA) fuera del resumen: ${summary.excludedTestCount}.`
					: ''}
			</p>
		</section>
	);
}

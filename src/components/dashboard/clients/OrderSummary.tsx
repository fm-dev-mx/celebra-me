import { useEffect, useRef } from 'react';
import { formatDay } from '@/components/dashboard/clients/ClientTags';
import type { ContactLookup } from '@/components/dashboard/clients/use-contact-lookup';
import {
	discountHint,
	formatMoney,
	type QuickSalePayload,
} from '@/components/dashboard/sales/quick-sale-form';
import type { LeadReferral } from '@/lib/commercial/quick-sale/sale-lead';
import {
	findQuickSalePackage,
	SALE_SOURCE_LABELS,
	type CustomerChoice,
} from '@/lib/commercial/quick-sale/sale-sources';
import { REFERRAL_REWARD_MXN } from '@/lib/commercial/referrals';
import { labelCommercialEventType } from '@/lib/tracking/commercial-presentation';

function describeClient(
	{ leadCode, customerName }: QuickSalePayload,
	lookup: ContactLookup,
	chosen: CustomerChoice | undefined,
): string {
	if (chosen) return `El pedido se agrega a la ficha de ${chosen.name}.`;
	if (leadCode) return `El prospecto ${leadCode} queda con su pedido.`;
	if (lookup.status === 'found') return 'El pedido se agrega a su ficha.';
	if (lookup.status === 'offline') return 'No se pudo revisar si ya es cliente.';
	return `Si nadie más tiene esos datos, se crea la ficha de ${customerName}.`;
}

function describePayment(order: QuickSalePayload): string {
	const { chargedAmount, amountPaid } = order;
	if (chargedAmount === 0 || order.isQuote || order.cancelReason) return 'Sin pago registrado.';
	if (order.referralCode || order.applyReferrerCredit)
		return 'Ninguno. Al guardar verá cuánto queda debiendo.';
	if (amountPaid === 0) return `Ninguno. Queda debiendo ${formatMoney(chargedAmount)}.`;
	const due = Math.round((chargedAmount - amountPaid) * 100) / 100;
	return due > 0
		? `Se registran ${formatMoney(amountPaid)}. Faltan ${formatMoney(due)}.`
		: `Se registran ${formatMoney(amountPaid)}. Queda pagado.`;
}

function describeReferral(code: string | undefined, referral: LeadReferral | null): string | null {
	if (!code) return referral && `Sin código: no hay descuento ni saldo para ${referral.name}.`;
	const owner = code === referral?.code ? referral.name : 'el dueño de ese código';
	return `Código ${code}: se descuenta 10 % al guardar. El saldo de $${REFERRAL_REWARD_MXN} es para ${owner}.`;
}

interface Props {
	order: QuickSalePayload;
	lookup: ContactLookup;
	/** Who shared the link the client came from. */
	referral: LeadReferral | null;
	chosen: CustomerChoice | undefined;
	saving: boolean;
	error: string;
	onSave: () => void;
	onEdit: () => void;
}

/** What is about to be saved, with its price. Nothing has changed until «Guardar pedido». */
export default function OrderSummary({
	order,
	lookup,
	referral,
	chosen,
	saving,
	error,
	...on
}: Props) {
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => heading.current?.focus(), []);
	const price = order.chargedAmount > 0 ? formatMoney(order.chargedAmount) : 'Desconocido';
	const discount = discountHint(order.packageId, String(order.chargedAmount));
	const contact = [order.customerPhone, order.customerEmail].filter(Boolean).join(' · ');
	const facts: [string, string][] = [
		['Cliente', [order.customerName, contact || 'sin teléfono ni correo'].join(' · ')],
		['Ficha', describeClient(order, lookup, chosen)],
		[
			'Pedido',
			`${findQuickSalePackage(order.packageId)?.name} · ${labelCommercialEventType(order.eventType)}`,
		],
		['Precio', discount ? `${price}. ${discount}.` : price],
		['Pago', describePayment(order)],
		[
			'Fecha',
			order.isQuote
				? 'La del día en que se confirme'
				: formatDay(order.soldAt) + (order.isRetroactive ? ' · venta pasada' : ''),
		],
		['Origen', SALE_SOURCE_LABELS[order.saleSource]],
	];
	if (order.isQuote) facts.push(['Estado', 'Cotización: el cliente aún no confirma.']);
	if (order.cancelReason) facts.push(['Estado', `Venta cancelada: ${order.cancelReason}.`]);
	if (order.eventDate) facts.push(['Evento', formatDay(order.eventDate)]);
	const recommendation = describeReferral(order.referralCode, referral);
	if (recommendation) facts.push(['Recomendación', recommendation]);
	if (order.applyReferrerCredit)
		facts.push(['Saldo a favor', 'Si tiene, se descuenta del precio al guardar.']);
	if (order.invitationId) facts.push(['Invitación', 'Se une a la invitación elegida.']);

	return (
		<div className="clients__summary">
			<h4 ref={heading} tabIndex={-1}>
				Revise antes de guardar
			</h4>
			<dl className="clients__facts">
				{facts.map(([term, value]) => (
					<div key={term}>
						<dt>{term}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			{error && (
				<p role="alert" className="clients__error">
					{error}
				</p>
			)}
			<div className="clients__row">
				<button type="button" className="btn-primary" disabled={saving} onClick={on.onSave}>
					{saving ? 'Guardando…' : 'Guardar pedido'}
				</button>
				<button
					type="button"
					className="btn-secondary"
					disabled={saving}
					onClick={on.onEdit}
				>
					Corregir
				</button>
			</div>
		</div>
	);
}

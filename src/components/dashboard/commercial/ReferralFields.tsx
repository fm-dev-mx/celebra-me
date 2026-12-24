import React from 'react';
import type { Customer } from '@/lib/commercial/customer.types';
import {
	buildCustomerReferralLink,
	buildPastClientReferralWhatsAppMessage,
} from '@/lib/commercial/referrals';

export const CustomerReferralPanel: React.FC<{
	customer: Customer;
	onSuccess: (message: string) => void;
	onError: (message: string) => void;
}> = ({ customer, onSuccess, onError }) => {
	if (!customer.referralCode) return null;
	const referralCode = customer.referralCode;
	const copyMessage = async () => {
		const message = buildPastClientReferralWhatsAppMessage({
			customerName: customer.displayName,
			referralCode,
		});
		try {
			await navigator.clipboard.writeText(message);
			onSuccess('Mensaje de WhatsApp copiado. Péguelo en la conversación del cliente.');
		} catch {
			onError('No se pudo copiar el mensaje. Intente de nuevo.');
		}
	};
	return (
		<section className="crm-detail__section" aria-labelledby="customer-referral-title">
			<p className="sales-workspace__eyebrow">Recomendaciones</p>
			<h4 id="customer-referral-title">Enlace de recomendación</h4>
			<p className="order-meta">
				Código: <strong>{referralCode}</strong> | {buildCustomerReferralLink(referralCode)}
			</p>
			<p className="order-meta">Saldo a favor: ${customer.referralCreditMxn ?? 0} MXN</p>
			<div className="dashboard-actions">
				<button type="button" className="btn-secondary" onClick={() => void copyMessage()}>
					Copiar mensaje de WhatsApp
				</button>
				<a
					className="btn-text-clear"
					href="/api/dashboard/commercial/customers?export=meta-csv"
					download
				>
					Descargar lista de clientes para Meta (CSV)
				</a>
			</div>
		</section>
	);
};

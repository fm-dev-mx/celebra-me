import { formatMoney } from '@/components/dashboard/sales/quick-sale-form';

/** What a client has in favor for recommending someone. Nothing spends it on its own. */
export default function ReferralCredit({ amount }: { amount: number }) {
	if (amount <= 0) return null;
	return (
		<p className="clients__notice">
			{`Tiene ${formatMoney(amount)} a favor por recomendar. Si no lo ha usado en otro pedido, réstelo del precio: el panel no lo descuenta solo.`}
		</p>
	);
}

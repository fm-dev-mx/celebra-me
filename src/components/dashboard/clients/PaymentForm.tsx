import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import { CHANGED_ELSEWHERE } from '@/components/dashboard/clients/OrderWorkForms';
import {
	leadCardText,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import {
	isPaymentAlreadySaved,
	isSaleChanged,
	mayHaveBeenSaved,
	runQuickSaleAction,
} from '@/components/dashboard/sales/quick-sale-api';
import {
	formatMoney,
	parseMoney,
	todayInCommercialZone,
} from '@/components/dashboard/sales/quick-sale-form';
import type { ClientOrderView } from '@/lib/commercial/client-view';

interface Props {
	order: ClientOrderView;
	onSaved: (message: string, outcome?: LeadCardOutcome) => void;
	/**
	 * The answer was lost: the balance on screen may no longer be the real one. `isOpen`: this form
	 * is still there to try again; without it, its key is gone and a retry could charge twice.
	 */
	onUncertain: (isOpen: boolean) => void;
	/** The order is not the one on screen: nothing was saved and it has to be read again. */
	onInterrupted: (text: string) => void;
	onCancel: () => void;
}

interface Errors {
	amount?: string;
	paidAt?: string;
}

function validate(amount: number | null, paidAt: string, due: number, today: string): Errors {
	const errors: Errors = {};
	if (!amount) errors.amount = 'Escriba el monto con números, por ejemplo 500.';
	else if (amount > due)
		errors.amount = `El pago rebasa lo que falta por cobrar: ${formatMoney(due)}. Escriba esa cantidad o menos.`;
	if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt)) errors.paidAt = 'Elija la fecha del pago.';
	else if (paidAt > today) errors.paidAt = 'La fecha no puede ser futura.';
	return errors;
}

/** Records one payment of an order, starting from everything it still owes. */
export default function PaymentForm({
	order,
	onSaved,
	onUncertain,
	onInterrupted,
	onCancel,
}: Props) {
	const [today] = useState(() => todayInCommercialZone());
	const [amount, setAmount] = useState(String(order.balanceDue));
	const [paidAt, setPaidAt] = useState(today);
	const [errors, setErrors] = useState<Errors>({});
	const [message, setMessage] = useState('');
	const [saving, setSaving] = useState(false);
	const [idempotencyKey] = useState(() => crypto.randomUUID());
	const busy = useRef(false);
	const amountInput = useRef<HTMLInputElement>(null);
	const dateInput = useRef<HTMLInputElement>(null);
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		amountInput.current?.focus();
		return () => {
			mounted.current = false;
		};
	}, []);

	function refuse(found: Errors) {
		setErrors(found);
		(found.amount ? amountInput : dateInput).current?.focus();
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (busy.current) return;
		const value = parseMoney(amount);
		const found = validate(value, paidAt, order.balanceDue, today);
		setMessage('');
		if (!value || found.amount || found.paidAt) return refuse(found);
		setErrors({});
		busy.current = true;
		setSaving(true);
		try {
			const { leadCard } = await runQuickSaleAction(
				order.id,
				{
					action: 'payment',
					amount: value,
					paidAt,
					idempotencyKey,
					expectedUpdatedAt: order.updatedAt,
				},
				api,
			);
			const text = `Pago de ${formatMoney(value)} registrado en ${order.orderNumber}. ${leadCardText(leadCard)}`;
			onSaved(text.trim(), { orderId: order.id, leadCard });
		} catch (error) {
			if (isPaymentAlreadySaved(error))
				// The balance is read again, and the next payment starts with a key of its own.
				onSaved(error instanceof Error ? error.message : '');
			else if (isSaleChanged(error)) onInterrupted(CHANGED_ELSEWHERE);
			else if (mayHaveBeenSaved(error)) {
				onUncertain(mounted.current);
				setMessage(
					'No se pudo confirmar por un problema de conexión. Puede intentar de nuevo: el pago no se duplicará.',
				);
			} else refuse({ amount: error instanceof Error ? error.message : '' });
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}

	return (
		<form noValidate aria-label={`Registrar pago de ${order.orderNumber}`} onSubmit={submit}>
			<Field
				id="payment-amount"
				label="Monto del pago"
				error={errors.amount}
				hint={`Falta por cobrar: ${formatMoney(order.balanceDue)}.`}
			>
				{(control) => (
					<input
						{...control}
						ref={amountInput}
						inputMode="decimal"
						autoComplete="off"
						value={amount}
						onChange={(event) => setAmount(event.target.value)}
					/>
				)}
			</Field>
			<Field id="payment-date" label="Fecha del pago" error={errors.paidAt}>
				{(control) => (
					<input
						{...control}
						ref={dateInput}
						type="date"
						max={today}
						value={paidAt}
						onChange={(event) => setPaidAt(event.target.value)}
					/>
				)}
			</Field>
			{message && (
				<p role="alert" className="clients__error">
					{message}
				</p>
			)}
			<div className="clients__row">
				<button type="submit" className="btn-primary" disabled={saving}>
					{saving ? 'Guardando…' : 'Guardar pago'}
				</button>
				<button type="button" className="btn-ghost" disabled={saving} onClick={onCancel}>
					Cancelar
				</button>
			</div>
		</form>
	);
}

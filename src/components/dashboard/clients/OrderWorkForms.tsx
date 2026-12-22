import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import {
	leadCardText,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import {
	isSaleChanged,
	mayHaveBeenSaved,
	runQuickSaleAction,
} from '@/components/dashboard/sales/quick-sale-api';
import { formatMoney, parseMoney } from '@/components/dashboard/sales/quick-sale-form';
import type { ClientOrderView } from '@/lib/commercial/client-view';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';

export interface WorkFormProps {
	order: ClientOrderView;
	clientName: string | null;
	onSaved: (message: string, outcome?: LeadCardOutcome) => void;
	/** The order on screen may not be the real one any more: it has to be read again. */
	onInterrupted: (text: string) => void;
	onCancel: () => void;
}

type FieldErrors<Name extends string> = Partial<Record<Name, string>>;

const LOST_ANSWER =
	'No se pudo confirmar por un problema de conexión. Revise cómo quedó el pedido antes de intentar de nuevo.';
export const CHANGED_ELSEWHERE =
	'El pedido cambió en otra pestaña y no se guardó nada. Ya se muestra como está ahora: revíselo y repita el cambio.';

/**
 * One change to an order: it is sent once however many times the button is tapped, and a refusal
 * goes next to its field. When what is on screen may no longer be true the panel reads the order
 * again, so nothing is overwritten or repeated by mistake.
 */
export function useWorkForm<Name extends string>(onInterrupted: (text: string) => void) {
	const [errors, setErrors] = useState<FieldErrors<Name>>({});
	const [saving, setSaving] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	/** Stops the second of two taps, which comes before the button is drawn as disabled. */
	const busy = useRef(false);
	const focusInvalid = useRef(false);

	useEffect(() => form.current?.querySelector<HTMLElement>('input, select, button')?.focus(), []);
	useEffect(() => {
		if (!focusInvalid.current) return;
		focusInvalid.current = false;
		form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
	}, [errors]);

	function refuse(found: FieldErrors<Name>) {
		focusInvalid.current = true;
		setErrors(found);
	}

	/** `fieldOf`: the field a refusal of the server is about. */
	async function send(save: () => Promise<void>, fieldOf: (error: unknown) => Name) {
		if (busy.current) return;
		busy.current = true;
		setSaving(true);
		setErrors({});
		try {
			await save();
		} catch (error) {
			if (isSaleChanged(error)) onInterrupted(CHANGED_ELSEWHERE);
			else if (mayHaveBeenSaved(error)) onInterrupted(LOST_ANSWER);
			else
				refuse({
					[fieldOf(error)]: error instanceof Error ? error.message : '',
				} as FieldErrors<Name>);
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}

	/** Checks the form and, when nothing is wrong, goes on with `next`. */
	const onSubmit =
		(validate: () => FieldErrors<Name>, next: () => void) => (event: FormEvent) => {
			event.preventDefault();
			if (busy.current) return;
			const found = validate();
			if (Object.keys(found).length) refuse(found);
			else {
				setErrors({});
				next();
			}
		};

	return { form, errors, saving, send, onSubmit };
}

const REASON_MESSAGE = 'Escriba el motivo (mínimo 3 letras).';
const isReason = (text: string) => text.trim().length >= 3;

export function WorkButtons({
	label,
	saving,
	back = 'Cerrar',
	danger = false,
	onCancel,
}: {
	label: string;
	saving: boolean;
	back?: string;
	danger?: boolean;
	onCancel: () => void;
}) {
	return (
		<div className="clients__row">
			<button
				type="submit"
				className={danger ? 'btn-secondary clients__danger' : 'btn-primary'}
				disabled={saving}
			>
				{saving ? 'Guardando…' : label}
			</button>
			<button type="button" className="btn-ghost" disabled={saving} onClick={onCancel}>
				{back}
			</button>
		</div>
	);
}

function ReasonField({
	value,
	error,
	onChange,
}: {
	value: string;
	error?: string;
	onChange: (value: string) => void;
}) {
	return (
		<Field id="work-reason" label="Motivo" error={error}>
			{(control) => (
				<input
					{...control}
					autoComplete="off"
					maxLength={500}
					value={value}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</Field>
	);
}

const saved = (text: string, order: ClientOrderView, leadCard: LeadCardSync | undefined) =>
	[`${text} ${leadCardText(leadCard)}`.trim(), { orderId: order.id, leadCard }] as const;

/** The client said yes: the quote becomes an order. */
export function ConfirmQuoteForm({ order, onSaved, onInterrupted, onCancel }: WorkFormProps) {
	const work = useWorkForm<'confirm'>(onInterrupted);
	const { errors, saving } = work;
	const save = async () => {
		const { leadCard } = await runQuickSaleAction(
			order.id,
			{ action: 'confirm', expectedUpdatedAt: order.updatedAt },
			api,
		);
		const text = `Pedido ${order.orderNumber} confirmado por ${formatMoney(order.totalAmount)}.`;
		onSaved(...saved(text, order, leadCard));
	};
	return (
		<form
			ref={work.form}
			noValidate
			aria-label={`Confirmar ${order.orderNumber}`}
			onSubmit={work.onSubmit(
				() => ({}),
				() => void work.send(save, () => 'confirm'),
			)}
		>
			<p>
				Confírmelo cuando el cliente acepte la cotización de{' '}
				<strong>{formatMoney(order.totalAmount)}</strong>. Después podrá registrar su pago y
				pedirle sus datos.
			</p>
			{errors.confirm && (
				<p role="alert" className="clients__error">
					{errors.confirm}
				</p>
			)}
			<WorkButtons label="Confirmar pedido" saving={saving} onCancel={onCancel} />
		</form>
	);
}

/** Lowers the price, also of a paid order, or gives it for free. The reason is kept. */
export function CorrectPriceForm({ order, onSaved, onInterrupted, onCancel }: WorkFormProps) {
	const [courtesy, setCourtesy] = useState(false);
	const [price, setPrice] = useState(order.totalAmount > 0 ? String(order.totalAmount) : '');
	const [reason, setReason] = useState('');
	const work = useWorkForm<'price' | 'reason'>(onInterrupted);
	const { errors, saving } = work;
	const newTotal = courtesy ? 0 : parseMoney(price);

	function validate() {
		const found: typeof errors = {};
		if (newTotal === null || (!courtesy && newTotal <= 0))
			found.price = 'Escriba el precio correcto con números, por ejemplo 899.';
		else if (newTotal > order.totalAmount)
			found.price =
				order.balanceDue > 0
					? 'Aquí el precio solo baja. Para subirlo, use «Editar».'
					: 'Aquí el precio solo baja. Para subir el de un pedido liquidado, cancélelo y regístrelo de nuevo.';
		else if (!courtesy && newTotal === order.totalAmount)
			found.price = 'Es el mismo precio que ya tiene.';
		if (!isReason(reason)) found.reason = REASON_MESSAGE;
		return found;
	}

	const save = async () => {
		const { leadCard } = await runQuickSaleAction(
			order.id,
			{
				action: 'correct-price',
				newTotal: newTotal ?? 0,
				reason: reason.trim(),
				courtesy,
				expectedUpdatedAt: order.updatedAt,
			},
			api,
		);
		const text = courtesy
			? `El pedido ${order.orderNumber} quedó como cortesía, sin costo.`
			: `El precio de ${order.orderNumber} quedó en ${formatMoney(newTotal ?? 0)}.`;
		onSaved(...saved(text, order, leadCard));
	};

	return (
		<form
			ref={work.form}
			noValidate
			aria-label={`Corregir precio de ${order.orderNumber}`}
			onSubmit={work.onSubmit(
				validate,
				() => void work.send(save, () => (courtesy ? 'reason' : 'price')),
			)}
		>
			<p className="clients__meta">
				Precio actual: {formatMoney(order.totalAmount)}. Lo pagado de más se ajusta y el
				cambio queda con su motivo.
			</p>
			<label className="clients__choice">
				<input
					type="checkbox"
					checked={courtesy}
					onChange={(event) => setCourtesy(event.target.checked)}
				/>
				Cortesía: no se cobra
			</label>
			{!courtesy && (
				<Field id="work-price" label="Precio correcto" error={errors.price}>
					{(control) => (
						<input
							{...control}
							inputMode="decimal"
							autoComplete="off"
							value={price}
							onChange={(event) => setPrice(event.target.value)}
						/>
					)}
				</Field>
			)}
			<ReasonField value={reason} error={errors.reason} onChange={setReason} />
			<WorkButtons
				label={courtesy ? 'Marcar como cortesía' : 'Corregir precio'}
				saving={saving}
				onCancel={onCancel}
			/>
		</form>
	);
}

function CancelQuestion({ children }: { children: ReactNode }) {
	const question = useRef<HTMLParagraphElement>(null);
	useEffect(() => question.current?.focus(), []);
	return (
		<p ref={question} tabIndex={-1} className="clients__question">
			{children}
		</p>
	);
}

/** Asks for the reason and the refund, and then for a yes with the name and the amount in sight. */
export function CancelOrderForm(props: WorkFormProps) {
	const { order, clientName, onSaved, onInterrupted, onCancel } = props;
	const hasPaid = order.amountPaid > 0;
	const [reason, setReason] = useState('');
	const [refund, setRefund] = useState('');
	const [confirming, setConfirming] = useState(false);
	const work = useWorkForm<'reason' | 'refund'>(onInterrupted);
	const { errors, saving } = work;
	const refundedAmount = hasPaid ? parseMoney(refund) : 0;
	/** «Corregir» disappears with the question, so the focus goes to the first field. */
	const returnsToForm = useRef(false);
	useEffect(() => {
		if (confirming || !returnsToForm.current) return;
		returnsToForm.current = false;
		work.form.current?.querySelector<HTMLElement>('input')?.focus();
	}, [confirming, work.form]);

	function validate() {
		const found: typeof errors = {};
		if (!isReason(reason)) found.reason = REASON_MESSAGE;
		if (hasPaid && !refund.trim())
			found.refund = 'Escriba cuánto se le devuelve. Si no se le devuelve nada, escriba 0.';
		else if (refundedAmount === null)
			found.refund = 'Escriba el monto con números, por ejemplo 500.';
		else if (refundedAmount > order.amountPaid)
			found.refund = `No se puede devolver más de lo pagado: ${formatMoney(order.amountPaid)}.`;
		return found;
	}

	const save = async () => {
		const { leadCard } = await runQuickSaleAction(
			order.id,
			{
				action: 'cancel',
				reason: reason.trim(),
				refundedAmount: refundedAmount ?? 0,
				expectedUpdatedAt: order.updatedAt,
			},
			api,
		).catch((error: unknown) => {
			setConfirming(false);
			throw error;
		});
		const text = refundedAmount
			? `Pedido ${order.orderNumber} cancelado. Se devolvieron ${formatMoney(refundedAmount)}.`
			: `Pedido ${order.orderNumber} cancelado.`;
		onSaved(...saved(text, order, leadCard));
	};
	const who = clientName ?? 'este cliente';

	return (
		<form
			ref={work.form}
			noValidate
			aria-label={`Cancelar ${order.orderNumber}`}
			onSubmit={work.onSubmit(validate, () => {
				if (confirming) void work.send(save, () => (hasPaid ? 'refund' : 'reason'));
				else setConfirming(true);
			})}
		>
			{confirming ? (
				<>
					<CancelQuestion>
						¿Cancelar el pedido {order.orderNumber} de <strong>{who}</strong> por{' '}
						<strong>{formatMoney(order.totalAmount)}</strong>?{' '}
						{hasPaid &&
							`Pagó ${formatMoney(order.amountPaid)} y se le devuelven ${formatMoney(refundedAmount ?? 0)}. `}
						{(order.referrerCreditAwarded ?? 0) > 0 &&
							`Se retira el saldo a favor de ${formatMoney(order.referrerCreditAwarded ?? 0)} que este pedido dio a quien recomendó; lo que ya haya usado no se le cobra. `}
						Esto no se puede deshacer.
					</CancelQuestion>
					<WorkButtons
						label="Sí, cancelar el pedido"
						saving={saving}
						back="Corregir"
						danger
						onCancel={() => {
							returnsToForm.current = true;
							setConfirming(false);
						}}
					/>
				</>
			) : (
				<>
					<p className="clients__meta">
						Para un cliente que ya no quiere su pedido o nunca pagó. Deja de contar en
						el resumen.
					</p>
					<ReasonField value={reason} error={errors.reason} onChange={setReason} />
					{hasPaid && (
						<Field
							id="work-refund"
							label="¿Cuánto se le devuelve?"
							error={errors.refund}
							hint={`Pagó ${formatMoney(order.amountPaid)}.`}
						>
							{(control) => (
								<input
									{...control}
									inputMode="decimal"
									autoComplete="off"
									value={refund}
									onChange={(event) => setRefund(event.target.value)}
								/>
							)}
						</Field>
					)}
					<WorkButtons label="Revisar cancelación" saving={saving} onCancel={onCancel} />
				</>
			)}
		</form>
	);
}

/** A test order leaves the summary and this screen, and never reaches Meta. */
export function MarkTestForm({ order, onSaved, onInterrupted, onCancel }: WorkFormProps) {
	const [reason, setReason] = useState('');
	const work = useWorkForm<'reason'>(onInterrupted);
	const { errors, saving } = work;
	const save = async () => {
		await runQuickSaleAction(order.id, { action: 'mark-test', reason: reason.trim() }, api);
		onSaved(
			`El pedido ${order.orderNumber} quedó como prueba: ya no cuenta, no se envía a Meta y no aparece aquí.`,
		);
	};
	return (
		<form
			ref={work.form}
			noValidate
			aria-label={`Marcar ${order.orderNumber} como prueba`}
			onSubmit={work.onSubmit(
				(): typeof errors => (isReason(reason) ? {} : { reason: REASON_MESSAGE }),
				() => void work.send(save, () => 'reason'),
			)}
		>
			<p className="clients__meta">
				Solo para pedidos de prueba, no para ventas reales. Desaparece de esta pantalla.
			</p>
			<ReasonField value={reason} error={errors.reason} onChange={setReason} />
			<WorkButtons label="Marcar como prueba" saving={saving} onCancel={onCancel} />
		</form>
	);
}

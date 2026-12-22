import { useRef, useState, type FormEvent } from 'react';
import {
	SALE_SOURCES,
	SALE_SOURCE_LABELS,
	type SaleSource,
} from '@/lib/commercial/quick-sale/sale-sources';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import type { QuickSaleRecord } from '@/lib/commercial/quick-sale/sales-summary';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';
import {
	editQuickSale,
	isPaymentAlreadySaved,
	mayHaveBeenSaved,
	runQuickSaleAction,
	type QuickSaleEdit,
} from '@/components/dashboard/sales/quick-sale-api';
import {
	balanceDue,
	formatMoney,
	parseMoney,
	saleDateInput,
} from '@/components/dashboard/sales/quick-sale-form';

export type QuickSalePanel = 'edit' | 'payment' | 'correct-price' | 'cancel' | 'mark-test';

interface Props {
	sale: QuickSaleRecord;
	panel: QuickSalePanel;
	today: string;
	onDone: (text: string, leadCard?: LeadCardSync) => void;
	onClose: () => void;
}

function errorText(error: unknown): string {
	if (error instanceof Error && !mayHaveBeenSaved(error)) return error.message;
	return 'No se pudo guardar por un problema de conexión. Intente de nuevo.';
}

function editChanges(
	sale: QuickSaleRecord,
	values: {
		customerName: string;
		saleSource: SaleSource;
		soldAt: string;
		eventType: string;
		charged: string;
	},
): QuickSaleEdit | string {
	const changes: QuickSaleEdit = {};
	const customerName = values.customerName.trim();
	if (customerName.length < 2) return 'Escriba el nombre del cliente.';
	if (customerName !== (sale.customerName ?? '')) changes.customerName = customerName;
	// A cancelled sale only takes a new client name.
	if (sale.status === 'cancelled')
		return Object.keys(changes).length > 0 ? changes : 'No hay cambios que guardar.';
	if (values.saleSource !== (sale.saleSource ?? 'unknown'))
		changes.saleSource = values.saleSource;
	if (values.soldAt !== saleDateInput(sale.soldAt)) changes.soldAt = values.soldAt;
	if (values.eventType !== sale.eventType) changes.eventType = values.eventType;
	const charged = parseMoney(values.charged);
	if (charged === null) return 'Escriba el precio con números, por ejemplo 1899.';
	if (charged !== sale.totalAmount) changes.chargedAmount = charged;
	return Object.keys(changes).length > 0 ? changes : 'No hay cambios que guardar.';
}

function EditPanel({ sale, today, onDone, onClose }: Omit<Props, 'panel'>) {
	const nameOnly = sale.status === 'cancelled';
	const [customerName, setCustomerName] = useState(sale.customerName ?? '');
	const [saleSource, setSaleSource] = useState<SaleSource>(sale.saleSource ?? 'unknown');
	const [soldAt, setSoldAt] = useState(saleDateInput(sale.soldAt));
	const [eventType, setEventType] = useState(sale.eventType);
	const [charged, setCharged] = useState(String(sale.totalAmount));
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (soldAt > today) return setError('La fecha no puede ser futura.');
		const changes = editChanges(sale, { customerName, saleSource, soldAt, eventType, charged });
		if (typeof changes === 'string') return setError(changes);
		setBusy(true);
		setError('');
		try {
			const { leadCard } = await editQuickSale(sale.id, changes);
			onDone(`Venta ${sale.orderNumber} actualizada.`, leadCard);
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="quick-sale-panel"
			onSubmit={submit}
			aria-label={`Editar ${sale.orderNumber}`}
		>
			<label className="quick-sale-form__field quick-sale-form__field--wide">
				<span>Nombre del cliente</span>
				<input
					value={customerName}
					maxLength={160}
					onChange={(event) => setCustomerName(event.target.value)}
				/>
			</label>
			{nameOnly ? null : (
				<EditSaleFields
					today={today}
					saleSource={saleSource}
					soldAt={soldAt}
					eventType={eventType}
					charged={charged}
					onSaleSource={setSaleSource}
					onSoldAt={setSoldAt}
					onEventType={setEventType}
					onCharged={setCharged}
				/>
			)}
			<PanelFooter
				busy={busy}
				error={error}
				submitLabel="Guardar cambios"
				onClose={onClose}
			/>
		</form>
	);
}

function EditSaleFields(props: {
	today: string;
	saleSource: SaleSource;
	soldAt: string;
	eventType: string;
	charged: string;
	onSaleSource: (value: SaleSource) => void;
	onSoldAt: (value: string) => void;
	onEventType: (value: string) => void;
	onCharged: (value: string) => void;
}) {
	const { today, saleSource, soldAt, eventType, charged } = props;
	return (
		<>
			<label className="quick-sale-form__field">
				<span>Origen</span>
				<select
					value={saleSource}
					onChange={(event) => props.onSaleSource(event.target.value as SaleSource)}
				>
					{SALE_SOURCES.map((source) => (
						<option key={source} value={source}>
							{SALE_SOURCE_LABELS[source]}
						</option>
					))}
				</select>
			</label>
			<label className="quick-sale-form__field">
				<span>Fecha de la venta</span>
				<input
					type="date"
					value={soldAt}
					max={today}
					onChange={(event) => props.onSoldAt(event.target.value)}
				/>
			</label>
			<label className="quick-sale-form__field">
				<span>Tipo de evento</span>
				<select
					value={eventType}
					onChange={(event) => props.onEventType(event.target.value)}
				>
					{Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
			</label>
			<label className="quick-sale-form__field">
				<span>Precio cobrado</span>
				<input
					inputMode="decimal"
					value={charged}
					onChange={(event) => props.onCharged(event.target.value)}
				/>
			</label>
		</>
	);
}

function PaymentPanel({ sale, today, onDone, onClose }: Omit<Props, 'panel'>) {
	const due = balanceDue(sale);
	const [amount, setAmount] = useState(due > 0 ? String(due) : '');
	const [paidAt, setPaidAt] = useState(today);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const key = useRef<string | null>(null);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const value = parseMoney(amount);
		if (!value) return setError('Escriba el monto del pago.');
		if (value > due) return setError('El pago rebasa lo que falta por cobrar.');
		key.current ??= crypto.randomUUID();
		setBusy(true);
		setError('');
		try {
			const { leadCard } = await runQuickSaleAction(sale.id, {
				action: 'payment',
				amount: value,
				paidAt,
				idempotencyKey: key.current,
			});
			onDone(`Pago de ${formatMoney(value)} registrado en ${sale.orderNumber}.`, leadCard);
		} catch (caught) {
			// Any other refusal says nothing about an earlier attempt whose answer was lost, so the
			// key stays, even if the amount is edited: the payment cannot be recorded twice.
			if (isPaymentAlreadySaved(caught)) key.current = null;
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="quick-sale-panel"
			onSubmit={submit}
			aria-label={`Pago de ${sale.orderNumber}`}
		>
			<p className="quick-sale-panel__note">Falta por cobrar: {formatMoney(due)}</p>
			<label className="quick-sale-form__field">
				<span>Monto del pago</span>
				<input
					inputMode="decimal"
					value={amount}
					onChange={(event) => setAmount(event.target.value)}
				/>
			</label>
			<label className="quick-sale-form__field">
				<span>Fecha del pago</span>
				<input
					type="date"
					value={paidAt}
					max={today}
					onChange={(event) => setPaidAt(event.target.value)}
				/>
			</label>
			<PanelFooter busy={busy} error={error} submitLabel="Registrar pago" onClose={onClose} />
		</form>
	);
}

function CorrectPricePanel({ sale, onDone, onClose }: Omit<Props, 'panel' | 'today'>) {
	const [courtesy, setCourtesy] = useState(false);
	const [price, setPrice] = useState(sale.totalAmount > 0 ? String(sale.totalAmount) : '');
	const [reason, setReason] = useState('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	async function submit(event: FormEvent) {
		event.preventDefault();
		const newTotal = courtesy ? 0 : parseMoney(price);
		if (newTotal === null || (!courtesy && newTotal <= 0))
			return setError('Escriba el precio correcto con números, por ejemplo 899.');
		if (newTotal > sale.totalAmount)
			return setError(
				balanceDue(sale) > 0
					? 'La corrección solo baja el precio. Para subirlo, use «Editar».'
					: 'La corrección solo baja el precio. Para subir el de una venta liquidada, cancélela y regístrela de nuevo.',
			);
		if (reason.trim().length < 3) return setError('Escriba el motivo (mínimo 3 letras).');
		setBusy(true);
		setError('');
		try {
			const { leadCard } = await runQuickSaleAction(sale.id, {
				action: 'correct-price',
				newTotal,
				reason: reason.trim(),
				courtesy,
			});
			onDone(
				courtesy
					? `Venta ${sale.orderNumber} marcada como cortesía (sin costo).`
					: `Precio de ${sale.orderNumber} corregido a ${formatMoney(newTotal)}.`,
				leadCard,
			);
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="quick-sale-panel"
			onSubmit={submit}
			aria-label={`Corregir precio de ${sale.orderNumber}`}
		>
			<p className="quick-sale-panel__note">
				Para bajar el precio, aunque la venta ya esté pagada. Lo pagado de más se ajusta y
				el cambio queda registrado con su motivo.
			</p>
			<label className="quick-sale-form__check">
				<input
					type="checkbox"
					checked={courtesy}
					onChange={(event) => setCourtesy(event.target.checked)}
				/>
				<span>Cortesía (sin costo)</span>
			</label>
			{courtesy ? null : (
				<label className="quick-sale-form__field">
					<span>Precio correcto</span>
					<input
						inputMode="decimal"
						value={price}
						onChange={(event) => setPrice(event.target.value)}
					/>
				</label>
			)}
			<label className="quick-sale-form__field quick-sale-form__field--wide">
				<span>Motivo</span>
				<input value={reason} onChange={(event) => setReason(event.target.value)} />
			</label>
			<PanelFooter
				busy={busy}
				error={error}
				submitLabel={courtesy ? 'Marcar como cortesía' : 'Corregir precio'}
				onClose={onClose}
			/>
		</form>
	);
}

function ReasonPanel({ sale, panel, onDone, onClose }: Omit<Props, 'today'>) {
	const isCancel = panel === 'cancel';
	const [reason, setReason] = useState('');
	const [refund, setRefund] = useState('0');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	async function submit(event: FormEvent) {
		event.preventDefault();
		if (reason.trim().length < 3) return setError('Escriba el motivo (mínimo 3 letras).');
		const refundedAmount = parseMoney(refund);
		if (refundedAmount === null || refundedAmount > sale.amountPaid)
			return setError(
				`El reembolso no puede pasar de lo pagado (${formatMoney(sale.amountPaid)}).`,
			);
		setBusy(true);
		setError('');
		try {
			const { leadCard } = await runQuickSaleAction(
				sale.id,
				isCancel
					? { action: 'cancel', reason: reason.trim(), refundedAmount }
					: { action: 'mark-test', reason: reason.trim() },
			);
			onDone(
				isCancel
					? `Venta ${sale.orderNumber} marcada como cancelada.`
					: `Venta ${sale.orderNumber} marcada como prueba; ya no cuenta ni se envía a Meta.`,
				leadCard,
			);
		} catch (caught) {
			setError(errorText(caught));
		} finally {
			setBusy(false);
		}
	}

	return (
		<form
			className="quick-sale-panel"
			onSubmit={submit}
			aria-label={`${isCancel ? 'Cancelar' : 'Marcar como prueba'} ${sale.orderNumber}`}
		>
			<p className="quick-sale-panel__note">
				{isCancel
					? 'Para un cliente que se echó para atrás o nunca pagó. La venta deja de contar en el resumen. Esto no se puede deshacer.'
					: 'Use esto solo para pedidos de prueba: se quitan del resumen y nunca se envían a Meta.'}
			</p>
			{isCancel && (sale.referrerCreditAwarded ?? 0) > 0 ? (
				<p className="quick-sale-panel__note">
					Se retira el saldo a favor de {formatMoney(sale.referrerCreditAwarded ?? 0)} que
					este pedido dio a quien recomendó. Lo que ya haya usado no se le cobra.
				</p>
			) : null}
			<label className="quick-sale-form__field quick-sale-form__field--wide">
				<span>Motivo</span>
				<input value={reason} onChange={(event) => setReason(event.target.value)} />
			</label>
			{isCancel && sale.amountPaid > 0 ? (
				<label className="quick-sale-form__field">
					<span>Monto reembolsado</span>
					<input
						inputMode="decimal"
						value={refund}
						onChange={(event) => setRefund(event.target.value)}
					/>
				</label>
			) : null}
			<PanelFooter
				busy={busy}
				error={error}
				submitLabel={isCancel ? 'Marcar como cancelada' : 'Marcar como prueba'}
				onClose={onClose}
				danger={isCancel}
			/>
		</form>
	);
}

function PanelFooter({
	busy,
	error,
	submitLabel,
	onClose,
	danger = false,
}: {
	busy: boolean;
	error: string;
	submitLabel: string;
	onClose: () => void;
	danger?: boolean;
}) {
	return (
		<div className="quick-sale-panel__footer">
			<button
				type="submit"
				className={danger ? 'btn-secondary quick-sale-panel__danger' : 'btn-primary'}
				disabled={busy}
			>
				{busy ? 'Guardando…' : submitLabel}
			</button>
			<button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
				Cerrar
			</button>
			{error ? (
				<p
					className="quick-sale-form__message quick-sale-form__message--error"
					role="alert"
				>
					{error}
				</p>
			) : null}
		</div>
	);
}

export default function QuickSaleActionPanel(props: Props) {
	if (props.panel === 'edit') return <EditPanel {...props} />;
	if (props.panel === 'payment') return <PaymentPanel {...props} />;
	if (props.panel === 'correct-price') return <CorrectPricePanel {...props} />;
	return <ReasonPanel {...props} />;
}

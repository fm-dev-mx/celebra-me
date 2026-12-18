import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
	quickSalePackageOptions,
	SALE_SOURCES,
	SALE_SOURCE_LABELS,
	findQuickSalePackage,
	type SaleSource,
} from '@/lib/commercial/quick-sale/sale-sources';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';
import {
	createQuickSale,
	QuickSaleMutationError,
	type InvitationForSale,
} from '@/components/dashboard/sales/quick-sale-api';
import {
	buildQuickSalePayload,
	discountHint,
	cancelledPastSale,
	emptyQuickSaleForm,
	formatMoney,
	parseMoney,
	validateQuickSaleForm,
	type PaymentChoice,
	type QuickSaleFormErrors,
	type QuickSaleFormState,
} from '@/components/dashboard/sales/quick-sale-form';

interface Props {
	today: string;
	invitations: InvitationForSale[];
	initialInvitationId: string | null;
	onSaved: (orderNumber: string) => void;
}

const EVENT_TYPES = Object.entries(EVENT_TYPE_LABELS);

function formFromInvitation(
	form: QuickSaleFormState,
	invitation: InvitationForSale | undefined,
): QuickSaleFormState {
	if (!invitation) return { ...form, invitationId: '' };
	return {
		...form,
		invitationId: invitation.id,
		customerName: invitation.clientName || form.customerName,
		customerEmail: invitation.clientEmail || form.customerEmail,
		customerPhone: invitation.clientWhatsapp || form.customerPhone,
		eventType: EVENT_TYPE_LABELS[invitation.eventType] ? invitation.eventType : form.eventType,
	};
}

function initialForm(
	today: string,
	invitations: InvitationForSale[],
	invitationId: string | null,
): QuickSaleFormState {
	const invitation = invitations.find((item) => item.id === invitationId && !item.order);
	return formFromInvitation(emptyQuickSaleForm(today), invitation);
}

/** A past sale can be registered as cancelled: the client dropped out or never paid. */
function CancelledSaleFields({
	form,
	errors,
	update,
}: {
	form: QuickSaleFormState;
	errors: QuickSaleFormErrors;
	update: <K extends keyof QuickSaleFormState>(key: K, value: QuickSaleFormState[K]) => void;
}) {
	if (!form.isRetroactive) return null;
	return (
		<>
			<label className="quick-sale-form__check">
				<input
					type="checkbox"
					checked={form.isCancelled}
					onChange={(event) => update('isCancelled', event.target.checked)}
				/>
				<span>
					La venta se canceló
					<small>
						El cliente se echó para atrás o nunca pagó. Se registra sin pagos y no
						cuenta en el resumen.
					</small>
				</span>
			</label>
			{form.isCancelled ? (
				<label className="quick-sale-form__field quick-sale-form__field--wide">
					<span>Motivo de la cancelación</span>
					<input
						value={form.cancelReason}
						onChange={(event) => update('cancelReason', event.target.value)}
						aria-invalid={Boolean(errors.cancelReason)}
						aria-describedby="quick-sale-cancel-error"
					/>
					<FieldError id="quick-sale-cancel-error" message={errors.cancelReason} />
				</label>
			) : null}
		</>
	);
}

function FieldError({ id, message }: { id: string; message?: string }) {
	if (!message) return null;
	return (
		<span className="quick-sale-form__error" id={id} role="alert">
			{message}
		</span>
	);
}

export default function QuickSaleForm({ today, invitations, initialInvitationId, onSaved }: Props) {
	const [form, setForm] = useState(() => initialForm(today, invitations, initialInvitationId));
	const [errors, setErrors] = useState<QuickSaleFormErrors>({});
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(
		null,
	);
	const idempotencyKey = useRef<string | null>(null);

	const hint = useMemo(
		() => discountHint(form.packageId, form.chargedAmount),
		[form.packageId, form.chargedAmount],
	);
	const presetMissing =
		initialInvitationId !== null && form.invitationId !== initialInvitationId && !message;

	function update<K extends keyof QuickSaleFormState>(key: K, value: QuickSaleFormState[K]) {
		setForm((current) => ({ ...current, [key]: value }));
		idempotencyKey.current = null;
	}

	function choosePackage(packageId: string) {
		const pkg = findQuickSalePackage(packageId);
		setForm((current) => ({
			...current,
			packageId,
			chargedAmount: pkg?.regularPrice ? String(pkg.regularPrice) : '',
		}));
		idempotencyKey.current = null;
	}

	function chooseInvitation(invitationId: string) {
		setForm((current) =>
			formFromInvitation(
				current,
				invitations.find((item) => item.id === invitationId),
			),
		);
		idempotencyKey.current = null;
	}

	function toggleRetroactive(isRetroactive: boolean) {
		setForm((current) => ({
			...current,
			isRetroactive,
			isCancelled: isRetroactive ? current.isCancelled : false,
			saleSource: isRetroactive && !current.saleSource ? 'unknown' : current.saleSource,
		}));
		idempotencyKey.current = null;
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		const found = validateQuickSaleForm(form, today);
		setErrors(found);
		if (Object.keys(found).length > 0) {
			setMessage({ tone: 'error', text: 'Revise los campos marcados.' });
			return;
		}
		idempotencyKey.current ??= crypto.randomUUID();
		setSaving(true);
		setMessage(null);
		try {
			const saved = await createQuickSale(
				buildQuickSalePayload(form, idempotencyKey.current),
			);
			idempotencyKey.current = null;
			setForm({ ...emptyQuickSaleForm(today), isRetroactive: form.isRetroactive });
			setMessage({
				tone: 'success',
				text: cancelledPastSale(form)
					? `Venta ${saved.orderNumber} registrada como cancelada.`
					: `Venta ${saved.orderNumber} registrada.`,
			});
			onSaved(saved.orderNumber);
		} catch (error) {
			// Network failures and server errors keep the same key, so a retry cannot duplicate the sale.
			const retryable =
				!(error instanceof QuickSaleMutationError) ||
				error.status >= 500 ||
				error.status === 408;
			setMessage({
				tone: 'error',
				text: retryable
					? 'No se pudo guardar por un problema de conexión. Sus datos siguen aquí; intente de nuevo.'
					: error.message,
			});
		} finally {
			setSaving(false);
		}
	}

	const pkg = findQuickSalePackage(form.packageId);
	const packageOptions = quickSalePackageOptions(form.packageId);
	return (
		<form className="quick-sale-form" onSubmit={submit} noValidate aria-label="Registrar venta">
			<label className="quick-sale-form__check">
				<input
					type="checkbox"
					checked={form.isRetroactive}
					onChange={(event) => toggleRetroactive(event.target.checked)}
				/>
				<span>
					Venta pasada (captura retroactiva)
					<small>El precio y el origen pueden quedar como desconocidos.</small>
				</span>
			</label>

			<CancelledSaleFields form={form} errors={errors} update={update} />

			{presetMissing ? (
				<p className="quick-sale-form__notice" role="status">
					Esa invitación ya tiene venta o no está disponible. Elija otra o déjela sin
					invitación.
				</p>
			) : null}

			<label className="quick-sale-form__field quick-sale-form__field--wide">
				<span>Invitación (opcional)</span>
				<select
					value={form.invitationId}
					onChange={(event) => chooseInvitation(event.target.value)}
				>
					<option value="">Sin invitación</option>
					{invitations.map((item) => (
						<option key={item.id} value={item.id} disabled={Boolean(item.order)}>
							{item.title}
							{item.order ? ` — ya tiene la venta ${item.order.orderNumber}` : ''}
						</option>
					))}
				</select>
			</label>

			<label className="quick-sale-form__field quick-sale-form__field--wide">
				<span>Nombre del cliente</span>
				<input
					value={form.customerName}
					onChange={(event) => update('customerName', event.target.value)}
					autoComplete="off"
					aria-invalid={Boolean(errors.customerName)}
					aria-describedby="quick-sale-name-error"
				/>
				<FieldError id="quick-sale-name-error" message={errors.customerName} />
			</label>

			<label className="quick-sale-form__field">
				<span>WhatsApp (opcional)</span>
				<input
					type="tel"
					value={form.customerPhone}
					onChange={(event) => update('customerPhone', event.target.value)}
					autoComplete="off"
				/>
			</label>

			<label className="quick-sale-form__field">
				<span>Correo (opcional)</span>
				<input
					type="email"
					value={form.customerEmail}
					onChange={(event) => update('customerEmail', event.target.value)}
					autoComplete="off"
					aria-invalid={Boolean(errors.customerEmail)}
					aria-describedby="quick-sale-email-error"
				/>
				<FieldError id="quick-sale-email-error" message={errors.customerEmail} />
			</label>

			<label className="quick-sale-form__field">
				<span>Tipo de evento</span>
				<select
					value={form.eventType}
					onChange={(event) => update('eventType', event.target.value)}
				>
					{EVENT_TYPES.map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
				<FieldError id="quick-sale-event-error" message={errors.eventType} />
			</label>

			<label className="quick-sale-form__field">
				<span>Paquete</span>
				<select
					value={form.packageId}
					onChange={(event) => choosePackage(event.target.value)}
				>
					{packageOptions.map((item) => (
						<option key={item.id} value={item.id}>
							{item.regularPrice
								? `${item.name} · ${formatMoney(item.regularPrice)}`
								: item.name}
						</option>
					))}
				</select>
				<FieldError id="quick-sale-package-error" message={errors.packageId} />
			</label>

			<label className="quick-sale-form__field">
				<span>{form.isRetroactive ? 'Precio cobrado (opcional)' : 'Precio cobrado'}</span>
				<input
					inputMode="decimal"
					value={form.chargedAmount}
					placeholder={form.isRetroactive ? 'Desconocido' : undefined}
					onChange={(event) => update('chargedAmount', event.target.value)}
					aria-invalid={Boolean(errors.chargedAmount)}
					aria-describedby="quick-sale-price-error quick-sale-price-hint"
				/>
				{hint ? (
					<small className="quick-sale-form__hint" id="quick-sale-price-hint">
						{hint}
					</small>
				) : null}
				{!pkg?.regularPrice ? (
					<small className="quick-sale-form__hint">
						Precio fuera de catálogo, sin descuento.
					</small>
				) : null}
				<FieldError id="quick-sale-price-error" message={errors.chargedAmount} />
			</label>
			{pkg?.regularPrice && pkg.promoPrice ? (
				<div
					className="quick-sale-form__price-presets"
					role="group"
					aria-label="Precio rápido"
				>
					<button
						type="button"
						className="quick-sale-form__preset"
						aria-pressed={parseMoney(form.chargedAmount) === pkg.regularPrice}
						onClick={() => update('chargedAmount', String(pkg.regularPrice))}
					>
						Precio regular {formatMoney(pkg.regularPrice)}
					</button>
					<button
						type="button"
						className="quick-sale-form__preset"
						aria-pressed={parseMoney(form.chargedAmount) === pkg.promoPrice}
						onClick={() => update('chargedAmount', String(pkg.promoPrice))}
					>
						Precio promoción {formatMoney(pkg.promoPrice)}
					</button>
					<small className="quick-sale-form__hint">
						El precio promoción se guarda como descuento sobre el precio regular.
					</small>
				</div>
			) : null}

			{cancelledPastSale(form) ? null : (
				<label className="quick-sale-form__field">
					<span>Pago</span>
					<select
						value={form.payment}
						onChange={(event) => update('payment', event.target.value as PaymentChoice)}
					>
						<option value="full">Pagó completo</option>
						<option value="partial">Pago parcial (anticipo)</option>
						<option value="none">Todavía no paga</option>
					</select>
				</label>
			)}

			{form.payment === 'partial' && !cancelledPastSale(form) ? (
				<label className="quick-sale-form__field">
					<span>Monto pagado</span>
					<input
						inputMode="decimal"
						value={form.amountPaid}
						onChange={(event) => update('amountPaid', event.target.value)}
						aria-invalid={Boolean(errors.amountPaid)}
						aria-describedby="quick-sale-paid-error"
					/>
					<FieldError id="quick-sale-paid-error" message={errors.amountPaid} />
				</label>
			) : (
				<FieldError id="quick-sale-paid-error" message={errors.amountPaid} />
			)}

			<label className="quick-sale-form__field">
				<span>Fecha de la venta</span>
				<input
					type="date"
					value={form.soldAt}
					max={today}
					onChange={(event) => update('soldAt', event.target.value)}
					aria-invalid={Boolean(errors.soldAt)}
					aria-describedby="quick-sale-date-error"
				/>
				<FieldError id="quick-sale-date-error" message={errors.soldAt} />
			</label>

			<label className="quick-sale-form__field">
				<span>{form.isRetroactive ? 'Origen (opcional)' : 'Origen'}</span>
				<select
					value={form.saleSource}
					onChange={(event) =>
						update('saleSource', event.target.value as SaleSource | '')
					}
					aria-invalid={Boolean(errors.saleSource)}
					aria-describedby="quick-sale-source-error"
				>
					<option value="">Elija el origen</option>
					{SALE_SOURCES.map((source) => (
						<option key={source} value={source}>
							{SALE_SOURCE_LABELS[source]}
						</option>
					))}
				</select>
				<FieldError id="quick-sale-source-error" message={errors.saleSource} />
			</label>

			<div className="quick-sale-form__actions">
				<button type="submit" className="btn-primary" disabled={saving}>
					{saving ? 'Guardando…' : 'Registrar venta'}
				</button>
				{message ? (
					<p
						className={`quick-sale-form__message quick-sale-form__message--${message.tone}`}
						role={message.tone === 'error' ? 'alert' : 'status'}
					>
						{message.text}
					</p>
				) : null}
			</div>
		</form>
	);
}

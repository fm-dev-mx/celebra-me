import { useMemo, useRef, useState, type FormEvent } from 'react';
import { PRICE_HOLD_DAYS } from '@/data/promo-campaign.data';
import {
	packagePriceOn,
	quickSalePackageOptions,
	SALE_SOURCES,
	SALE_SOURCE_LABELS,
	findQuickSalePackage,
	type CustomerChoice,
	type SaleSource,
} from '@/lib/commercial/quick-sale/sale-sources';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';
import type { SaleLead } from '@/lib/commercial/quick-sale/sale-lead';
import type { LeadCardOutcome } from '@/components/dashboard/commercial/LeadCardNotice';
import LeadCodeField from '@/components/dashboard/sales/LeadCodeField';
import {
	createQuickSale,
	customerChoices,
	isSaleAlreadySaved,
	leadCodeError,
	mayHaveBeenSaved,
	type InvitationForSale,
} from '@/components/dashboard/sales/quick-sale-api';
import {
	buildQuickSalePayload,
	discountHint,
	cancelledPastSale,
	emptyQuickSaleForm,
	formatMoney,
	parseMoney,
	proposedPrice,
	validateQuickSaleForm,
	type PaymentChoice,
	type QuickSaleFormErrors,
	type QuickSaleFormState,
} from '@/components/dashboard/sales/quick-sale-form';

interface Props {
	today: string;
	invitations: InvitationForSale[];
	initialInvitationId: string | null;
	/** Receives the text that tells what was saved; the parent then starts a clean form. */
	onSaved: (notice: string, outcome: LeadCardOutcome) => void;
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

/** The price in force on the day the client wrote, next to the regular one. */
function PriceSuggestion({
	form,
	today,
	onQuotedOn,
	onPrice,
}: {
	form: QuickSaleFormState;
	today: string;
	onQuotedOn: (day: string) => void;
	onPrice: (price: string) => void;
}) {
	const regular = findQuickSalePackage(form.packageId)?.regularPrice;
	const day = form.quotedOn || today;
	const inForce = packagePriceOn(form.packageId, day);
	if (!regular || inForce === null) return null;
	const inForceLabel = day === today ? 'Precio vigente' : 'Precio de ese día';
	const options = [{ label: inForceLabel, price: inForce }];
	if (regular !== inForce) options.push({ label: 'Precio regular', price: regular });
	return (
		<>
			<label className="quick-sale-form__field">
				<span>Día en que escribió el cliente</span>
				<input
					type="date"
					value={form.quotedOn}
					max={today}
					onChange={(event) => onQuotedOn(event.target.value)}
					aria-describedby="quick-sale-quoted-hint"
				/>
				<small className="quick-sale-form__hint" id="quick-sale-quoted-hint">
					Propone el precio de ese día, que se respeta {PRICE_HOLD_DAYS} días.
				</small>
			</label>
			<div
				className="quick-sale-form__price-presets"
				role="group"
				aria-label="Precio propuesto"
			>
				{options.map(({ label, price }) => (
					<button
						key={label}
						type="button"
						className="quick-sale-form__preset"
						aria-pressed={parseMoney(form.chargedAmount) === price}
						onClick={() => onPrice(String(price))}
					>
						{label} {formatMoney(price)}
					</button>
				))}
				<small className="quick-sale-form__hint">
					Un precio menor al regular se guarda como descuento.
				</small>
			</div>
		</>
	);
}

/** Asks whose sale it is when the email and the phone belong to different customers. */
function CustomerChoiceField({
	choices,
	customerId,
	onChoose,
}: {
	choices: CustomerChoice[];
	customerId: string;
	onChoose: (id: string) => void;
}) {
	if (choices.length === 0) return null;
	return (
		<fieldset className="quick-sale-form__choice">
			<legend>¿De quién es la venta?</legend>
			{choices.map((choice) => (
				<label key={choice.id} className="quick-sale-form__check">
					<input
						type="radio"
						name="quick-sale-customer"
						checked={customerId === choice.id}
						onChange={() => onChoose(choice.id)}
					/>
					<span>
						{choice.name}
						<small>
							{choice.matchedBy === 'email'
								? 'Tiene el correo que escribió'
								: 'Tiene el WhatsApp que escribió'}
						</small>
					</span>
				</label>
			))}
		</fieldset>
	);
}

export default function QuickSaleForm({ today, invitations, initialInvitationId, onSaved }: Props) {
	const [form, setForm] = useState(() => initialForm(today, invitations, initialInvitationId));
	const [errors, setErrors] = useState<QuickSaleFormErrors>({});
	const [saving, setSaving] = useState(false);
	const [message, setMessage] = useState('');
	const [choices, setChoices] = useState<CustomerChoice[]>([]);
	const [customerId, setCustomerId] = useState('');
	// One key per sale, whatever is edited between attempts: a failed attempt may have been saved,
	// and only the same key lets the server find it instead of recording the sale twice.
	const idempotencyKey = useRef<string | null>(null);
	const failedPayloads = useRef(new Set<string>());
	/** Origin filled in from the folio, so another folio can replace it. */
	const suggestedSource = useRef<SaleSource | null>(null);

	const hint = useMemo(
		() => discountHint(form.packageId, form.chargedAmount),
		[form.packageId, form.chargedAmount],
	);
	const presetMissing =
		initialInvitationId !== null && form.invitationId !== initialInvitationId && !message;

	function update<K extends keyof QuickSaleFormState>(key: K, value: QuickSaleFormState[K]) {
		setForm((current) => ({ ...current, [key]: value }));
		if (key === 'customerEmail' || key === 'customerPhone') forgetChoices();
	}

	function changeLeadCode(leadCode: string) {
		update('leadCode', leadCode);
		setErrors((current) => ({ ...current, leadCode: undefined }));
	}

	/** Fills in the origin the card tells, never over one the person chose. */
	function suggestSource(lead: SaleLead) {
		const previous = suggestedSource.current;
		suggestedSource.current = lead.saleSource;
		setForm((current) => {
			const isEmpty = current.saleSource === '' || current.saleSource === 'unknown';
			if (!isEmpty && current.saleSource !== previous) return current;
			const fallback = isEmpty ? current.saleSource : '';
			return { ...current, saleSource: lead.saleSource ?? fallback };
		});
	}

	function chooseSource(saleSource: SaleSource | '') {
		suggestedSource.current = null;
		update('saleSource', saleSource);
	}

	function forgetChoices() {
		setChoices([]);
		setCustomerId('');
	}

	function choosePackage(packageId: string) {
		setForm((current) => ({
			...current,
			packageId,
			chargedAmount: proposedPrice(packageId, current.quotedOn || today),
		}));
	}

	function chooseQuotedOn(quotedOn: string) {
		setForm((current) => ({
			...current,
			quotedOn,
			chargedAmount: quotedOn
				? proposedPrice(current.packageId, quotedOn)
				: current.chargedAmount,
		}));
	}

	function chooseInvitation(invitationId: string) {
		forgetChoices();
		setForm((current) =>
			formFromInvitation(
				current,
				invitations.find((item) => item.id === invitationId),
			),
		);
	}

	function toggleRetroactive(isRetroactive: boolean) {
		setForm((current) => ({
			...current,
			isRetroactive,
			isCancelled: isRetroactive ? current.isCancelled : false,
			saleSource: isRetroactive && !current.saleSource ? 'unknown' : current.saleSource,
		}));
	}

	/** Text for a saved sale. One saved by an earlier attempt may not hold the last edits. */
	function savedNotice(orderNumber: string, foundSaved: boolean, payload: string): string {
		const edited = [...failedPayloads.current].some((failed) => failed !== payload);
		if (foundSaved && edited)
			return `La venta ${orderNumber} ya había quedado guardada en un intento anterior y no se creó otra. Revísela en «Ventas recientes»: si le faltan sus últimos cambios, use «Editar».`;
		return cancelledPastSale(form)
			? `Venta ${orderNumber} registrada como cancelada.`
			: `Venta ${orderNumber} registrada.`;
	}

	async function submit(event: FormEvent) {
		event.preventDefault();
		const found = validateQuickSaleForm(form, today);
		setErrors(found);
		if (Object.keys(found).length > 0) return setMessage('Revise los campos marcados.');
		if (choices.length > 0 && !customerId) return setMessage('Elija de quién es la venta.');
		idempotencyKey.current ??= crypto.randomUUID();
		const payload = {
			...buildQuickSalePayload(form, idempotencyKey.current),
			...(customerId ? { customerId } : {}),
		};
		const sent = JSON.stringify(payload);
		setSaving(true);
		setMessage('');
		try {
			const saved = await createQuickSale(payload);
			onSaved(savedNotice(saved.orderNumber, saved.replayed === true, sent), {
				orderId: saved.orderId,
				leadCard: saved.leadCard,
			});
		} catch (error) {
			const refusedFolio = leadCodeError(error);
			if (refusedFolio) {
				setErrors({ leadCode: refusedFolio });
				return setMessage('Revise el folio.');
			}
			failedPayloads.current.add(sent);
			if (isSaleAlreadySaved(error)) {
				idempotencyKey.current = null;
				failedPayloads.current.clear();
			}
			const customers = customerChoices(error);
			if (customers.length > 0) {
				setChoices(customers);
				setCustomerId('');
			}
			setMessage(
				error instanceof Error && !mayHaveBeenSaved(error)
					? error.message
					: 'No se pudo guardar por un problema de conexión. Sus datos siguen aquí; intente de nuevo.',
			);
		} finally {
			setSaving(false);
		}
	}

	const pkg = findQuickSalePackage(form.packageId);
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

			<LeadCodeField
				value={form.leadCode}
				error={errors.leadCode}
				onChange={changeLeadCode}
				onFound={suggestSource}
			/>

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
					{quickSalePackageOptions(form.packageId).map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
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
			<PriceSuggestion
				form={form}
				today={today}
				onQuotedOn={chooseQuotedOn}
				onPrice={(price) => update('chargedAmount', price)}
			/>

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
					onChange={(event) => chooseSource(event.target.value as SaleSource | '')}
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

			<CustomerChoiceField
				choices={choices}
				customerId={customerId}
				onChoose={setCustomerId}
			/>

			<div className="quick-sale-form__actions">
				<button type="submit" className="btn-primary" disabled={saving}>
					{saving ? 'Guardando…' : 'Registrar venta'}
				</button>
				{message ? (
					<p
						className="quick-sale-form__message quick-sale-form__message--error"
						role="alert"
					>
						{message}
					</p>
				) : null}
			</div>
		</form>
	);
}

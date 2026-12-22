import { clientTitle } from '@/components/dashboard/clients/ClientTags';
import Field from '@/components/dashboard/clients/Field';
import type { OrderFormErrors, OrderFormState } from '@/components/dashboard/clients/order-form';
import type { ContactLookup } from '@/components/dashboard/clients/use-contact-lookup';
import {
	discountHint,
	formatMoney,
	parseMoney,
	type PaymentChoice,
} from '@/components/dashboard/sales/quick-sale-form';
import type { LeadReferral } from '@/lib/commercial/quick-sale/sale-lead';
import {
	packagePriceOn,
	quickSalePackageOptions,
	type CustomerChoice,
} from '@/lib/commercial/quick-sale/sale-sources';
import { REFERRAL_REWARD_MXN } from '@/lib/commercial/referrals';

function lookupText(lookup: ContactLookup): string {
	if (lookup.status === 'loading') return 'Buscando…';
	if (lookup.status === 'offline') return 'No se pudo buscar de quién es.';
	if (lookup.status === 'unknown') return 'Nadie tiene este teléfono: es un cliente nuevo.';
	if (lookup.status !== 'found')
		return 'Con el folio (CM-AB12CD) o los 10 números se llenan sus datos.';
	const { lead, detail } = lookup;
	if (lead)
		return `Prospecto ${lead.leadCode}: ${lead.name ?? 'sin nombre'}. ${lead.origin}. Este pedido se le agrega.`;
	return `Ya es cliente: ${detail ? clientTitle(detail.client) : ''}. El pedido se agrega a su ficha.`;
}

export function ContactField({
	value,
	error,
	lookup,
	onChange,
	onRetry,
}: {
	value: string;
	error?: string;
	lookup: ContactLookup;
	onChange: (value: string) => void;
	onRetry: () => void;
}) {
	return (
		<>
			<Field
				id="order-contact"
				label="Folio o teléfono"
				error={error ?? (lookup.status === 'rejected' ? lookup.message : undefined)}
				hint={lookupText(lookup)}
				live
			>
				{(control) => (
					<input
						{...control}
						autoComplete="off"
						spellCheck={false}
						maxLength={20}
						value={value}
						onChange={(event) => onChange(event.target.value)}
					/>
				)}
			</Field>
			{lookup.status === 'offline' && (
				<button type="button" className="btn-secondary" onClick={onRetry}>
					Buscar de nuevo
				</button>
			)}
		</>
	);
}

function referralHint(value: string, referral: LeadReferral | null): string {
	if (!referral) return 'Del cliente que lo recomendó. Descuenta 10 % del precio al guardar.';
	const { name, code } = referral;
	const written = value.trim().toUpperCase();
	const effect =
		written === code
			? `El cliente paga 10 % menos y ${name} recibe $${REFERRAL_REWARD_MXN} de saldo con el primer pago.`
			: written
				? `Con otro código, los $${REFERRAL_REWARD_MXN} de saldo son para su dueño y no para ${name}.`
				: `Sin código no hay descuento ni saldo para ${name}.`;
	return `Recomendó: ${name} (${code}). ${effect}`;
}

/** The code decides the discount and who is rewarded, also for a client who came from a link. */
export function ReferralField({
	value,
	error,
	referral,
	onChange,
}: {
	value: string;
	error?: string;
	/** Who shared the link the client came from. */
	referral: LeadReferral | null;
	onChange: (code: string) => void;
}) {
	return (
		<>
			<Field
				id="order-referral"
				label="Código de recomendación (opcional)"
				error={error}
				hint={referralHint(value, referral)}
				live={Boolean(referral)}
			>
				{(control) => (
					<input
						{...control}
						autoComplete="off"
						maxLength={16}
						value={value}
						onChange={(event) => onChange(event.target.value)}
					/>
				)}
			</Field>
			{referral && value.trim().toUpperCase() !== referral.code && (
				<button
					type="button"
					className="btn-secondary"
					onClick={() => onChange(referral.code)}
				>
					Usar {referral.code}
				</button>
			)}
		</>
	);
}

/** Asks whose order it is when the phone and the email belong to different people. */
export function CustomerChoices({
	choices,
	value,
	onChoose,
}: {
	choices: CustomerChoice[];
	value: string;
	onChoose: (id: string) => void;
}) {
	if (!choices.length) return null;
	return (
		<fieldset>
			<legend>¿De quién es el pedido?</legend>
			{choices.map((choice) => (
				<label key={choice.id} className="clients__choice">
					<input
						type="radio"
						name="order-customer"
						checked={value === choice.id}
						onChange={() => onChoose(choice.id)}
					/>
					{choice.name}, tiene{' '}
					{choice.matchedBy === 'email' ? 'el correo' : 'el teléfono'}
				</label>
			))}
		</fieldset>
	);
}

/** Package and price, with the price in force always in sight. */
export function PriceFields({
	form,
	errors,
	today,
	onPackage,
	onPrice,
}: {
	form: OrderFormState;
	errors: OrderFormErrors;
	today: string;
	onPackage: (packageId: string) => void;
	onPrice: (price: string) => void;
}) {
	const inForce = packagePriceOn(form.packageId, today);
	const quoted = form.quotedOn ? packagePriceOn(form.packageId, form.quotedOn) : null;
	const proposals = [{ label: 'Precio vigente', price: inForce }];
	if (quoted !== inForce) proposals.push({ label: 'Precio del día que escribió', price: quoted });
	const charged = parseMoney(form.chargedAmount);
	return (
		<>
			<Field id="order-package" label="Paquete" error={errors.packageId}>
				{(control) => (
					<select
						{...control}
						value={form.packageId}
						onChange={(event) => onPackage(event.target.value)}
					>
						{quickSalePackageOptions(form.packageId).map((item) => (
							<option key={item.id} value={item.id}>
								{item.name}
							</option>
						))}
					</select>
				)}
			</Field>
			<Field
				id="order-price"
				label={form.isRetroactive ? 'Precio (opcional)' : 'Precio'}
				error={errors.chargedAmount}
				hint={discountHint(form.packageId, form.chargedAmount)}
			>
				{(control) => (
					<input
						{...control}
						inputMode="decimal"
						autoComplete="off"
						value={form.chargedAmount}
						onChange={(event) => onPrice(event.target.value)}
					/>
				)}
			</Field>
			{inForce === null && (
				<p className="clients__meta">Este precio está fuera del catálogo: escríbalo.</p>
			)}
			{proposals.map(
				({ label, price }) =>
					price !== null && (
						<div key={label} className="clients__price">
							<span>
								{label}: <strong>{formatMoney(price)}</strong>
							</span>
							{charged !== price && (
								<button
									type="button"
									className="btn-secondary"
									onClick={() => onPrice(String(price))}
								>
									Usar {formatMoney(price)}
								</button>
							)}
						</div>
					),
			)}
		</>
	);
}

const PAYMENT_LABELS: [PaymentChoice, string][] = [
	['none', 'Aún no'],
	['full', 'Sí, todo'],
	['partial', 'Una parte'],
];

/** Nothing is chosen beforehand, so a payment is never recorded by accident. */
export function PaymentFields({
	form,
	errors,
	onChange,
}: {
	form: OrderFormState;
	errors: OrderFormErrors;
	onChange: (change: Partial<Pick<OrderFormState, 'payment' | 'amountPaid'>>) => void;
}) {
	return (
		<>
			<fieldset
				data-invalid={Boolean(errors.payment)}
				aria-describedby={errors.payment ? 'order-payment-note' : undefined}
			>
				<legend>¿Ya pagó?</legend>
				<div className="clients__row">
					{PAYMENT_LABELS.map(([value, label]) => (
						<label key={value} className="clients__choice">
							<input
								type="radio"
								name="order-payment"
								checked={form.payment === value}
								onChange={() => onChange({ payment: value })}
							/>
							{label}
						</label>
					))}
				</div>
				{errors.payment && (
					<p id="order-payment-note" className="clients__field-error">
						{errors.payment}
					</p>
				)}
			</fieldset>
			{form.payment === 'partial' && (
				<Field id="order-paid" label="¿Cuánto pagó?" error={errors.amountPaid}>
					{(control) => (
						<input
							{...control}
							inputMode="decimal"
							autoComplete="off"
							value={form.amountPaid}
							onChange={(event) => onChange({ amountPaid: event.target.value })}
						/>
					)}
				</Field>
			)}
		</>
	);
}

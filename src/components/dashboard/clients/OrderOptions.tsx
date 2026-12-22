import { useEffect, useState } from 'react';
import { PRICE_HOLD_DAYS } from '@/data/promo-campaign.data';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import {
	contactKind,
	type OrderFormErrors,
	type OrderFormState,
} from '@/components/dashboard/clients/order-form';
import { ReferralField } from '@/components/dashboard/clients/OrderFields';
import {
	loadInvitationsForSale,
	type InvitationForSale,
} from '@/components/dashboard/sales/quick-sale-api';
import type { OrderDraftField } from '@/lib/client/order-draft';
import type { LeadReferral } from '@/lib/commercial/quick-sale/sale-lead';
import { SALE_SOURCE_LABELS, SALE_SOURCES } from '@/lib/commercial/quick-sale/sale-sources';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';

/** The invitation an order is for, among the ones no other order has. */
export function InvitationField({
	value,
	orderId,
	error,
	onChoose,
}: {
	value: string;
	/** The order being edited: its own invitation can be chosen again. */
	orderId?: string;
	error?: string;
	onChoose: (invitationId: string, invitation: InvitationForSale | undefined) => void;
}) {
	const [invitations, setInvitations] = useState<InvitationForSale[] | null>(null);
	const [failed, setFailed] = useState(false);

	const load = () => {
		setFailed(false);
		loadInvitationsForSale(api).then(setInvitations, () => setFailed(true));
	};
	useEffect(load, []);
	const soldTo = ({ order }: InvitationForSale) => (order?.id === orderId ? null : order);

	return (
		<>
			<Field
				id="order-invitation"
				label="Invitación ya creada (opcional)"
				error={error}
				hint={
					failed
						? 'No se pudieron cargar las invitaciones.'
						: !invitations && 'Cargando invitaciones…'
				}
				live
			>
				{(control) => (
					<select
						{...control}
						value={value}
						disabled={!invitations && !value}
						onChange={({ target }) =>
							onChoose(
								target.value,
								invitations?.find((item) => item.id === target.value),
							)
						}
					>
						<option value="">Sin invitación</option>
						{value && !invitations?.some((item) => item.id === value) && (
							<option value={value}>La invitación elegida</option>
						)}
						{invitations?.map((item) => (
							<option key={item.id} value={item.id} disabled={Boolean(soldTo(item))}>
								{item.title}
								{soldTo(item) && ` (ya vendida: ${soldTo(item)?.orderNumber})`}
							</option>
						))}
					</select>
				)}
			</Field>
			{failed && (
				<button type="button" className="btn-secondary" onClick={load}>
					Cargar invitaciones de nuevo
				</button>
			)}
		</>
	);
}

/** The fields inside «Más opciones», which opens when one of them has to be corrected. */
export const OPTION_FIELDS: readonly (keyof OrderFormState)[] = [
	'customerPhone',
	'customerEmail',
	'eventType',
	'eventDate',
	'quotedOn',
	'soldAt',
	'saleSource',
	'invitationId',
	'referralCode',
	'cancelReason',
];

interface Props {
	form: OrderFormState;
	errors: OrderFormErrors;
	today: string;
	/** Who recommended the client: their code is then in sight, outside these options. */
	referral: LeadReferral | null;
	open: boolean;
	onToggle: (open: boolean) => void;
	onChange: (field: OrderDraftField, value: string) => void;
	onRetroactive: (isRetroactive: boolean) => void;
	onInvitation: (invitationId: string, invitation: InvitationForSale | undefined) => void;
}

/** What only a new order can be: a quote, or one with the reward of a recommendation. */
function NewSaleFields({
	form,
	errors,
	referral,
	onChange,
}: Pick<Props, 'form' | 'errors' | 'referral' | 'onChange'>) {
	const isQuote = form.orderStatus === 'quoted';
	return (
		<>
			<label className="clients__choice">
				<input
					type="checkbox"
					checked={isQuote}
					onChange={(event) =>
						onChange('orderStatus', event.target.checked ? 'quoted' : 'confirmed')
					}
				/>
				Es una cotización: el cliente aún no confirma
			</label>
			{!referral && (
				<ReferralField
					value={form.referralCode}
					error={errors.referralCode}
					referral={null}
					onChange={(code) => onChange('referralCode', code)}
				/>
			)}
			<label className="clients__choice">
				<input
					type="checkbox"
					checked={!isQuote && form.useCredit !== ''}
					disabled={isQuote}
					onChange={(event) => onChange('useCredit', event.target.checked ? 'yes' : '')}
				/>
				{isQuote
					? 'Saldo a favor: no se usa en una cotización'
					: 'Usar el saldo a favor del cliente, si tiene'}
			</label>
		</>
	);
}

/** What most orders do not need to touch. The summary still shows it before saving. */
export default function OrderOptions({
	form,
	errors,
	today,
	referral,
	open,
	onChange,
	...on
}: Props) {
	return (
		<details open={open} onToggle={(event) => on.onToggle(event.currentTarget.open)}>
			<summary>Más opciones</summary>
			{open && (
				<div className="clients__options">
					{contactKind(form.contact) !== 'phone' && (
						<Field
							id="order-phone"
							label="WhatsApp (opcional)"
							error={errors.customerPhone}
						>
							{(control) => (
								<input
									{...control}
									type="tel"
									autoComplete="off"
									value={form.customerPhone}
									onChange={(event) =>
										onChange('customerPhone', event.target.value)
									}
								/>
							)}
						</Field>
					)}
					<Field id="order-email" label="Correo (opcional)" error={errors.customerEmail}>
						{(control) => (
							<input
								{...control}
								type="email"
								autoComplete="off"
								value={form.customerEmail}
								onChange={(event) => onChange('customerEmail', event.target.value)}
							/>
						)}
					</Field>
					<Field id="order-event" label="Tipo de evento" error={errors.eventType}>
						{(control) => (
							<select
								{...control}
								value={form.eventType}
								onChange={(event) => onChange('eventType', event.target.value)}
							>
								{Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</select>
						)}
					</Field>
					<Field
						id="order-event-date"
						label="Fecha del evento (opcional)"
						error={errors.eventDate}
					>
						{(control) => (
							<input
								{...control}
								type="date"
								value={form.eventDate}
								onChange={(event) => onChange('eventDate', event.target.value)}
							/>
						)}
					</Field>
					<Field
						id="order-quoted"
						label="Día en que escribió el cliente"
						error={errors.quotedOn}
						hint={`Propone el precio de ese día, que se respeta ${PRICE_HOLD_DAYS} días.`}
					>
						{(control) => (
							<input
								{...control}
								type="date"
								max={today}
								value={form.quotedOn}
								onChange={(event) => onChange('quotedOn', event.target.value)}
							/>
						)}
					</Field>
					{(form.isRetroactive || form.orderStatus !== 'quoted') && (
						<Field
							id="order-date"
							label="Fecha de la venta"
							error={errors.soldAt}
							hint="También es la fecha del pago que registre aquí."
						>
							{(control) => (
								<input
									{...control}
									type="date"
									max={today}
									value={form.soldAt}
									onChange={(event) => onChange('soldAt', event.target.value)}
								/>
							)}
						</Field>
					)}
					<Field id="order-source" label="Origen" error={errors.saleSource}>
						{(control) => (
							<select
								{...control}
								value={form.saleSource}
								onChange={(event) => onChange('saleSource', event.target.value)}
							>
								{SALE_SOURCES.map((source) => (
									<option key={source} value={source}>
										{SALE_SOURCE_LABELS[source]}
									</option>
								))}
							</select>
						)}
					</Field>
					<InvitationField
						value={form.invitationId}
						error={errors.invitationId}
						onChoose={on.onInvitation}
					/>
					{!form.isRetroactive && (
						<NewSaleFields
							form={form}
							errors={errors}
							referral={referral}
							onChange={onChange}
						/>
					)}
					<label className="clients__choice">
						<input
							type="checkbox"
							checked={form.isRetroactive}
							onChange={(event) => on.onRetroactive(event.target.checked)}
						/>
						Es una venta pasada: el precio puede quedar vacío si no se conoce
					</label>
					{form.isRetroactive && (
						<Field
							id="order-cancel-reason"
							label="Si esa venta se canceló, escriba el motivo (opcional)"
							error={errors.cancelReason}
						>
							{(control) => (
								<input
									{...control}
									autoComplete="off"
									maxLength={500}
									value={form.cancelReason}
									onChange={(event) =>
										onChange('cancelReason', event.target.value)
									}
								/>
							)}
						</Field>
					)}
				</div>
			)}
		</details>
	);
}

import { useState } from 'react';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import { InvitationField } from '@/components/dashboard/clients/OrderOptions';
import {
	CancelOrderForm,
	ConfirmQuoteForm,
	CorrectPriceForm,
	MarkTestForm,
	useWorkForm,
	WorkButtons,
	type WorkFormProps,
} from '@/components/dashboard/clients/OrderWorkForms';
import PaymentForm from '@/components/dashboard/clients/PaymentForm';
import InvitationDataPanel from '@/components/dashboard/commercial/InvitationDataPanel';
import { leadCardText } from '@/components/dashboard/commercial/LeadCardNotice';
import {
	editQuickSale,
	invitationError,
	type QuickSaleEdit,
} from '@/components/dashboard/sales/quick-sale-api';
import {
	parseMoney,
	saleDateInput,
	todayInCommercialZone,
} from '@/components/dashboard/sales/quick-sale-form';
import type { ClientOrderView, OrderWork as Kind } from '@/lib/commercial/client-view';
import {
	quickSalePackageOptions,
	SALE_SOURCE_LABELS,
	SALE_SOURCES,
	type SaleSource,
} from '@/lib/commercial/quick-sale/sale-sources';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';

const valuesOf = (order: ClientOrderView, clientName: string | null) => ({
	customerName: clientName ?? '',
	packageId: order.packageId ?? 'custom',
	chargedAmount: String(order.totalAmount),
	eventType: order.eventType ?? '',
	eventDate: order.eventDate ?? '',
	soldAt: saleDateInput(order.soldAt),
	saleSource: (order.saleSource ?? 'unknown') as string,
	invitationId: order.invitationId ?? '',
});

type Values = ReturnType<typeof valuesOf>;
type EditField = keyof Values;
type Errors = Partial<Record<EditField, string>>;

function validate(values: Values, changed: (field: EditField) => boolean, today: string): Errors {
	const errors: Errors = {};
	if (changed('customerName') && values.customerName.trim().length < 2)
		errors.customerName = 'Escriba el nombre del cliente.';
	if (parseMoney(values.chargedAmount) === null)
		errors.chargedAmount = 'Escriba el precio con números, por ejemplo 1899.';
	if (changed('soldAt')) {
		if (!values.soldAt) errors.soldAt = 'Elija la fecha de la venta.';
		else if (values.soldAt > today) errors.soldAt = 'La fecha no puede ser futura.';
	}
	return errors;
}

/** Only what the person changed is sent, so the rest keeps whatever it has. */
function toChanges(values: Values, changed: (field: EditField) => boolean): QuickSaleEdit {
	return {
		...(changed('customerName') && { customerName: values.customerName.trim() }),
		...(changed('packageId') && { packageId: values.packageId }),
		...(changed('chargedAmount') && { chargedAmount: parseMoney(values.chargedAmount) ?? 0 }),
		...(changed('eventType') && { eventType: values.eventType }),
		...(changed('eventDate') && { eventDate: values.eventDate || null }),
		...(changed('soldAt') && { soldAt: values.soldAt }),
		...(changed('saleSource') && { saleSource: values.saleSource as SaleSource }),
		...(changed('invitationId') && { invitationId: values.invitationId || null }),
	};
}

/** Corrects what was recorded of an order. A cancelled one only takes the client's name. */
function EditOrderForm(props: WorkFormProps) {
	const { order, clientName, onSaved, onInterrupted, onCancel } = props;
	const [today] = useState(() => todayInCommercialZone());
	const [initial] = useState(() => valuesOf(order, clientName));
	const [values, setValues] = useState(initial);
	const work = useWorkForm<EditField>(onInterrupted);
	const { errors, saving } = work;
	const isCancelled = order.orderStatus === 'cancelled';
	const changed = (field: EditField) => values[field].trim() !== initial[field];
	const set = (field: EditField, value: string) =>
		setValues((current) => ({ ...current, [field]: value }));

	const changedFields = (Object.keys(values) as EditField[]).filter(changed);
	const save = async () => {
		const { leadCard } = await editQuickSale(
			order.id,
			{ ...toChanges(values, changed), expectedUpdatedAt: order.updatedAt },
			api,
		);
		onSaved(`Pedido ${order.orderNumber} actualizado. ${leadCardText(leadCard)}`.trim(), {
			orderId: order.id,
			leadCard,
		});
	};
	/** The server checks the invitation, the price and the date, in that order of likelihood. */
	const fieldOf = (error: unknown): EditField => {
		if (invitationError(error)) return 'invitationId';
		const price: EditField[] = ['chargedAmount', 'packageId'];
		if (changedFields.some((field) => price.includes(field))) return 'chargedAmount';
		return changedFields[0] ?? 'customerName';
	};

	return (
		<form
			ref={work.form}
			noValidate
			aria-label={`Editar ${order.orderNumber}`}
			onSubmit={work.onSubmit(
				() =>
					changedFields.length
						? validate(values, changed, today)
						: { customerName: 'No ha cambiado nada todavía.' },
				() => void work.send(save, fieldOf),
			)}
		>
			<Field id="edit-name" label="Nombre del cliente" error={errors.customerName}>
				{(control) => (
					<input
						{...control}
						autoComplete="off"
						maxLength={160}
						value={values.customerName}
						onChange={(event) => set('customerName', event.target.value)}
					/>
				)}
			</Field>
			{!isCancelled && (
				<>
					<Field id="edit-package" label="Paquete" error={errors.packageId}>
						{(control) => (
							<select
								{...control}
								value={values.packageId}
								onChange={(event) => set('packageId', event.target.value)}
							>
								{quickSalePackageOptions(values.packageId).map((item) => (
									<option key={item.id} value={item.id}>
										{item.name}
									</option>
								))}
							</select>
						)}
					</Field>
					<Field
						id="edit-price"
						label="Precio"
						error={errors.chargedAmount}
						hint="Si ya pagó algo y quiere bajarlo, use «Corregir precio»."
					>
						{(control) => (
							<input
								{...control}
								inputMode="decimal"
								autoComplete="off"
								value={values.chargedAmount}
								onChange={(event) => set('chargedAmount', event.target.value)}
							/>
						)}
					</Field>
					<Field id="edit-event" label="Tipo de evento" error={errors.eventType}>
						{(control) => (
							<select
								{...control}
								value={values.eventType}
								onChange={(event) => set('eventType', event.target.value)}
							>
								{!initial.eventType && <option value="">Sin tipo</option>}
								{Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</select>
						)}
					</Field>
					<Field
						id="edit-event-date"
						label="Fecha del evento (opcional)"
						error={errors.eventDate}
					>
						{(control) => (
							<input
								{...control}
								type="date"
								value={values.eventDate}
								onChange={(event) => set('eventDate', event.target.value)}
							/>
						)}
					</Field>
					{order.orderStatus !== 'quoted' && (
						<Field id="edit-sold" label="Fecha de la venta" error={errors.soldAt}>
							{(control) => (
								<input
									{...control}
									type="date"
									max={today}
									value={values.soldAt}
									onChange={(event) => set('soldAt', event.target.value)}
								/>
							)}
						</Field>
					)}
					<Field id="edit-source" label="Origen" error={errors.saleSource}>
						{(control) => (
							<select
								{...control}
								value={values.saleSource}
								onChange={(event) => set('saleSource', event.target.value)}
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
						value={values.invitationId}
						orderId={order.id}
						error={errors.invitationId}
						onChoose={(invitationId) => set('invitationId', invitationId)}
					/>
				</>
			)}
			<WorkButtons label="Guardar cambios" saving={saving} onCancel={onCancel} />
		</form>
	);
}

/** Whether an order still takes that change; the server checks it again. */
export function allowsWork(order: ClientOrderView, kind: Kind): boolean {
	const isCancelled = order.orderStatus === 'cancelled';
	const isQuote = order.orderStatus === 'quoted';
	if (kind === 'pago') return order.balanceDue > 0;
	if (kind === 'confirmar') return isQuote;
	if (kind === 'datos') return !isQuote && !isCancelled;
	return kind === 'editar' || kind === 'prueba' || !isCancelled;
}

interface Props extends WorkFormProps {
	kind: Kind;
	onUncertain: (isOpen: boolean) => void;
	onReviewed: () => void;
}

/** The form open on an order, in the place of its actions. */
export default function OrderWork({ kind, onUncertain, onReviewed, ...form }: Props) {
	const { order } = form;
	switch (kind) {
		case 'pago':
			return (
				<PaymentForm
					order={order}
					onSaved={form.onSaved}
					onUncertain={onUncertain}
					onInterrupted={form.onInterrupted}
					onCancel={form.onCancel}
				/>
			);
		case 'confirmar':
			return <ConfirmQuoteForm {...form} />;
		case 'editar':
			return <EditOrderForm {...form} />;
		case 'precio':
			return <CorrectPriceForm {...form} />;
		case 'cancelar':
			return <CancelOrderForm {...form} />;
		case 'prueba':
			return <MarkTestForm {...form} />;
		case 'datos':
			return (
				<div className="clients__data">
					<InvitationDataPanel orderId={order.id} onReviewed={onReviewed} />
					<button type="button" className="btn-ghost" onClick={form.onCancel}>
						Cerrar
					</button>
				</div>
			);
	}
}

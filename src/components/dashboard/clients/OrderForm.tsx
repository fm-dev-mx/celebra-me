import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import {
	applyIdentity,
	contactKey,
	contactKind,
	identityOf,
	invitationFields,
	toOrderExtras,
	toSaleForm,
	validateOrderForm,
	type OrderFormErrors,
	type OrderFormState,
} from '@/components/dashboard/clients/order-form';
import {
	ContactField,
	CustomerChoices,
	PaymentFields,
	PriceFields,
	ReferralField,
} from '@/components/dashboard/clients/OrderFields';
import OrderOptions, { OPTION_FIELDS } from '@/components/dashboard/clients/OrderOptions';
import OrderSummary from '@/components/dashboard/clients/OrderSummary';
import { useContactLookup } from '@/components/dashboard/clients/use-contact-lookup';
import type { LeadCardOutcome } from '@/components/dashboard/commercial/LeadCardNotice';
import {
	createQuickSale,
	customerChoices,
	invitationError,
	isSaleAlreadySaved,
	leadCodeError,
	mayHaveBeenSaved,
	referralCodeError,
	type InvitationForSale,
} from '@/components/dashboard/sales/quick-sale-api';
import { buildQuickSalePayload, proposedPrice } from '@/components/dashboard/sales/quick-sale-form';
import {
	clearOrderDraft,
	readOrderDraft,
	saveOrderDraft,
	type OrderDraftField,
} from '@/lib/client/order-draft';
import type { CustomerChoice } from '@/lib/commercial/quick-sale/sale-sources';

export interface SavedOrder {
	orderNumber: string;
	notice: string;
	outcome: LeadCardOutcome;
}

export interface OrderStart {
	form: OrderFormState;
	edited: OrderDraftField[];
	/** Of a restored draft, whose last attempt may have been saved. */
	idempotencyKey: string | null;
}

interface Props {
	userId: string;
	/** The client it was opened from, as the address has it. */
	client: string | null;
	today: string;
	start: OrderStart;
	onSaved: (saved: SavedOrder) => void;
	onCancel: () => void;
}

const without = (errors: OrderFormErrors, fields: readonly (keyof OrderFormState)[]) =>
	Object.fromEntries(
		Object.entries(errors).filter(([field]) => !fields.includes(field as keyof OrderFormState)),
	) as OrderFormErrors;

/** The fields that can point to two people at once. */
const CONTACT_FIELDS = ['contact', 'customerPhone', 'customerEmail'] as const;

function conflictErrors(customers: CustomerChoice[], contact: string): OrderFormErrors {
	const phoneField = contactKind(contact) === 'phone' ? 'contact' : 'customerPhone';
	return Object.fromEntries(
		customers.map(({ matchedBy, name }) =>
			matchedBy === 'email'
				? ['customerEmail', `Este correo es de ${name}.`]
				: [phoneField, `Este teléfono es de ${name}.`],
		),
	);
}

/** The new order: fill it in, review what will be saved, save it. */
export default function OrderForm({ userId, client, today, start, onSaved, onCancel }: Props) {
	const [form, setForm] = useState(start.form);
	const [edited, setEdited] = useState(start.edited);
	const [errors, setErrors] = useState<OrderFormErrors>({});
	const [message, setMessage] = useState('');
	const [reviewing, setReviewing] = useState(false);
	const [optionsOpen, setOptionsOpen] = useState(false);
	const [choices, setChoices] = useState<CustomerChoice[]>([]);
	const [customerId, setCustomerId] = useState('');
	const [saving, setSaving] = useState(false);
	const element = useRef<HTMLFormElement>(null);
	const focusInvalid = useRef(false);
	/** Stops the second of two taps, which comes before the button is drawn as disabled. */
	const busy = useRef(false);
	/** One per order, whatever is edited between attempts: it is what keeps a retry safe. */
	const [idempotencyKey, setIdempotencyKey] = useState(
		() => start.idempotencyKey ?? crypto.randomUUID(),
	);
	const failedPayloads = useRef(new Set<string>());

	const { lookup, search } = useContactLookup(({ detail, lead }) =>
		setForm((current) => applyIdentity(current, identityOf(detail, lead), edited)),
	);
	useEffect(() => void search(contactKey(start.form.contact)), [search, start]);

	useEffect(() => {
		if (edited.length || form.isRetroactive)
			saveOrderDraft({
				userId,
				client,
				idempotencyKey,
				isRetroactive: form.isRetroactive,
				fields: form,
				edited,
			});
	}, [userId, client, edited, form, idempotencyKey]);

	useEffect(() => {
		if (!focusInvalid.current) return;
		focusInvalid.current = false;
		const invalid = '[aria-invalid="true"], [data-invalid="true"] input';
		const target =
			element.current?.querySelector<HTMLElement>(invalid) ??
			element.current?.querySelector<HTMLElement>('input');
		target?.focus();
	}, [errors]);

	function change(fields: Partial<OrderFormState>, written: OrderDraftField[]) {
		setForm((current) => ({ ...current, ...fields }));
		setEdited((current) => [...new Set([...current, ...written])]);
		setErrors((current) => without(current, Object.keys(fields) as (keyof OrderFormState)[]));
	}

	function forgetChoices() {
		if (choices.length) setErrors((current) => without(current, CONTACT_FIELDS));
		setChoices([]);
		setCustomerId('');
	}

	function changeContact(contact: string) {
		forgetChoices();
		change({ contact }, ['contact']);
		const key = contactKey(contact);
		if (key === contactKey(form.contact)) return;
		// What the previous folio or phone filled in belongs to someone else.
		setForm((current) => applyIdentity(current, {}, edited));
		void search(key);
	}

	const priceOn = (packageId: string, day: string) => ({
		chargedAmount: proposedPrice(packageId, day || today),
	});

	function changeOption(field: OrderDraftField, value: string) {
		if (field === 'customerEmail' || field === 'customerPhone') forgetChoices();
		const price = field === 'quotedOn' && value ? priceOn(form.packageId, value) : {};
		change({ [field]: value, ...price }, [field]);
	}

	function chooseInvitation(invitationId: string, invitation?: InvitationForSale) {
		const filled = invitationFields(form, edited, invitationId, invitation);
		forgetChoices();
		change(filled, Object.keys(filled) as OrderDraftField[]);
	}

	function refuse(found: OrderFormErrors, text: string) {
		focusInvalid.current = true;
		setErrors(found);
		setMessage(text);
		if (OPTION_FIELDS.some((field) => found[field])) setOptionsOpen(true);
		setReviewing(false);
	}

	const chosen = choices.find((choice) => choice.id === customerId);
	// The folio, typed or found, is of the phone's owner: it is not sent for the email's.
	const isForAnother = chosen?.matchedBy === 'email';
	const foundFolio = lookup.status === 'found' ? (lookup.lead?.leadCode ?? null) : null;
	const referral =
		lookup.status === 'found' && !isForAnother && !form.isRetroactive
			? (lookup.lead?.referral ?? null)
			: null;
	// Nor is the code that folio filled in.
	const order =
		isForAnother && !edited.includes('referralCode') ? { ...form, referralCode: '' } : form;
	const payload = {
		...buildQuickSalePayload(toSaleForm(form, foundFolio, isForAnother), idempotencyKey),
		...toOrderExtras(order, referral !== null || edited.includes('referralCode')),
		...(customerId ? { customerId } : {}),
	};

	function review(event: FormEvent) {
		event.preventDefault();
		const found = validateOrderForm(order, today);
		if (lookup.status === 'rejected') found.contact = lookup.message;
		if (choices.length && !customerId)
			Object.assign(found, conflictErrors(choices, form.contact));
		if (Object.keys(found).length) return refuse(found, 'Revise los campos marcados.');
		setErrors({});
		setMessage('');
		setReviewing(true);
	}

	function explain(error: unknown) {
		if (mayHaveBeenSaved(error))
			return setMessage(
				'No se pudo confirmar por un problema de conexión. Sus datos siguen aquí: puede intentar de nuevo y no se duplicará.',
			);
		const text = error instanceof Error ? error.message : '';
		const folio = leadCodeError(error);
		if (folio) return refuse({ contact: folio }, 'Revise los campos marcados.');
		const invitation = invitationError(error);
		if (invitation) return refuse({ invitationId: invitation }, 'Revise los campos marcados.');
		const referral = referralCodeError(error);
		if (referral) return refuse({ referralCode: referral }, 'Revise los campos marcados.');
		const customers = customerChoices(error);
		if (customers.length) {
			setChoices(customers);
			setCustomerId('');
			return refuse(
				conflictErrors(customers, form.contact),
				'El teléfono y el correo son de personas distintas. Elija de quién es el pedido o corrija el dato.',
			);
		}
		if (isSaleAlreadySaved(error)) {
			setIdempotencyKey(crypto.randomUUID());
			failedPayloads.current.clear();
		}
		refuse({}, text);
	}

	/** An order saved by an earlier attempt may not hold the last edits. */
	function savedNotice(orderNumber: string, replayed: boolean | undefined, sent: string) {
		const failed = [...failedPayloads.current];
		if (replayed && (!failed.length || failed.some((attempt) => attempt !== sent)))
			return `El pedido ${orderNumber} ya había quedado guardado en un intento anterior y no se creó otro. Revise que tenga sus últimos cambios.`;
		return `Pedido ${orderNumber} registrado.`;
	}

	async function save() {
		if (busy.current) return;
		busy.current = true;
		setSaving(true);
		setMessage('');
		const sent = JSON.stringify(payload);
		// Also when nothing was typed: the key must outlive a lost answer.
		saveOrderDraft({
			userId,
			client,
			idempotencyKey,
			isRetroactive: form.isRetroactive,
			fields: form,
			edited,
		});
		try {
			const saved = await createQuickSale(payload, api);
			// Another order may be open by now, with a draft of its own.
			if (readOrderDraft(userId, client)?.idempotencyKey === idempotencyKey)
				clearOrderDraft();
			onSaved({
				orderNumber: saved.orderNumber,
				notice: savedNotice(saved.orderNumber, saved.replayed, sent),
				outcome: { orderId: saved.orderId, leadCard: saved.leadCard },
			});
		} catch (error) {
			failedPayloads.current.add(sent);
			explain(error);
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}

	if (reviewing)
		return (
			<OrderSummary
				order={payload}
				lookup={lookup}
				referral={referral}
				chosen={chosen}
				saving={saving}
				error={message}
				onSave={() => void save()}
				onEdit={() => refuse({}, '')}
			/>
		);

	return (
		<form ref={element} noValidate aria-label="Nuevo pedido" onSubmit={review}>
			{message && (
				<p role="alert" className="clients__error">
					{message}
				</p>
			)}
			<ContactField
				value={form.contact}
				error={errors.contact}
				lookup={lookup}
				onChange={changeContact}
				onRetry={() => void search(contactKey(form.contact))}
			/>
			<CustomerChoices
				choices={choices}
				value={customerId}
				onChoose={(id) => {
					setCustomerId(id);
					setErrors((current) => without(current, CONTACT_FIELDS));
				}}
			/>
			<Field id="order-name" label="Nombre del cliente" error={errors.customerName}>
				{(control) => (
					<input
						{...control}
						autoComplete="off"
						maxLength={160}
						value={form.customerName}
						onChange={(event) =>
							change({ customerName: event.target.value }, ['customerName'])
						}
					/>
				)}
			</Field>
			<PriceFields
				form={form}
				errors={errors}
				today={today}
				onPackage={(packageId) =>
					change({ packageId, ...priceOn(packageId, form.quotedOn) }, ['packageId'])
				}
				onPrice={(chargedAmount) => change({ chargedAmount }, ['chargedAmount'])}
			/>
			{referral && (
				<ReferralField
					value={order.referralCode}
					error={errors.referralCode}
					referral={referral}
					onChange={(code) => changeOption('referralCode', code)}
				/>
			)}
			<PaymentFields form={form} errors={errors} onChange={(fields) => change(fields, [])} />
			<OrderOptions
				form={order}
				errors={errors}
				today={today}
				referral={referral}
				open={optionsOpen}
				onToggle={setOptionsOpen}
				onChange={changeOption}
				onRetroactive={(isRetroactive) => change({ isRetroactive }, [])}
				onInvitation={chooseInvitation}
			/>
			<div className="clients__row">
				<button
					type="submit"
					className="btn-primary"
					disabled={lookup.status === 'loading'}
				>
					Revisar pedido
				</button>
				<button type="button" className="btn-ghost" onClick={onCancel}>
					Cancelar
				</button>
			</div>
		</form>
	);
}

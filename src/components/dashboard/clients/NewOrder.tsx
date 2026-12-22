import { useCallback, useEffect, useState, type RefObject } from 'react';
import { api, fetchClient } from '@/components/dashboard/clients/clients-api';
import {
	emptyOrderForm,
	invitationFields,
	orderFormFromClient,
	orderFormFromDraft,
	type OrderFormState,
} from '@/components/dashboard/clients/order-form';
import OrderForm, {
	type OrderStart,
	type SavedOrder,
} from '@/components/dashboard/clients/OrderForm';
import { loadInvitationsForSale } from '@/components/dashboard/sales/quick-sale-api';
import { todayInCommercialZone } from '@/components/dashboard/sales/quick-sale-form';
import { clearOrderDraft, readOrderDraft, type OrderDraftField } from '@/lib/client/order-draft';
import { clientHref } from '@/lib/commercial/client-view';

interface Props {
	/** Who is signed in: a draft is only offered to the person who wrote it. */
	userId: string;
	/** The client it was opened from, as the address has it; null for someone new. */
	client: string | null;
	/** The invitation it was opened from, as the address has it. */
	invitation: string | null;
	heading: RefObject<HTMLHeadingElement | null>;
	onBack: () => void;
	onSaved: (saved: SavedOrder) => void;
}

/** The order that already has the invitation, so another one cannot be made for it. */
class InvitationSoldError extends Error {
	constructor(readonly orderNumber: string) {
		super('The invitation already has an order');
	}
}

async function startFrom(
	client: string | null,
	invitationId: string | null,
	today: string,
): Promise<OrderStart> {
	const base: OrderFormState = client
		? orderFormFromClient(await fetchClient(client), today)
		: emptyOrderForm(today);
	if (!invitationId) return { form: base, edited: [], idempotencyKey: null };
	const invitation = (await loadInvitationsForSale(api)).find(({ id }) => id === invitationId);
	if (invitation?.order) throw new InvitationSoldError(invitation.order.orderNumber);
	const filled = invitationFields(base, [], invitationId, invitation);
	return {
		form: { ...base, ...filled },
		edited: Object.keys(filled) as OrderDraftField[],
		idempotencyKey: null,
	};
}

/** Decides what the new order starts with: what was left unsaved, known data, or nothing. */
export default function NewOrder({ userId, client, invitation, heading, onBack, onSaved }: Props) {
	const [today] = useState(() => todayInCommercialZone());
	const [draft] = useState(() => {
		const kept = readOrderDraft(userId, client);
		// What was left unsaved for another invitation is not this one's order.
		return invitation && kept?.fields.invitationId !== invitation ? null : kept;
	});
	const [start, setStart] = useState<OrderStart | null>(() => {
		if (draft)
			return {
				form: orderFormFromDraft(draft, today),
				edited: draft.edited,
				idempotencyKey: draft.idempotencyKey,
			};
		return client || invitation
			? null
			: { form: emptyOrderForm(today), edited: [], idempotencyKey: null };
	});
	const [failed, setFailed] = useState(false);
	const [soldAs, setSoldAs] = useState<string | null>(null);
	const needsData = start === null;

	const load = useCallback(() => {
		if (!needsData) return undefined;
		let current = true;
		setFailed(false);
		startFrom(client, invitation, today).then(
			(found) => {
				if (current) setStart(found);
			},
			(error: unknown) => {
				if (!current) return;
				if (error instanceof InvitationSoldError) setSoldAs(error.orderNumber);
				else setFailed(true);
			},
		);
		return () => {
			current = false;
		};
	}, [client, invitation, needsData, today]);
	useEffect(load, [load]);

	return (
		<>
			<button type="button" className="btn-ghost clients__back" onClick={onBack}>
				← Volver
			</button>
			<h3 ref={heading} tabIndex={-1} className="clients__title">
				Nuevo pedido
			</h3>
			{draft && (
				<p role="status" className="clients__notice">
					Aquí está lo que dejó sin guardar. Revise el precio e indique otra vez si ya
					pagó.
				</p>
			)}
			{needsData && !failed && !soldAs && <p role="status">Cargando sus datos…</p>}
			{soldAs && (
				<div role="alert" className="clients__error">
					<p>Esa invitación ya tiene el pedido {soldAs}.</p>
					<a className="btn-secondary" href={clientHref(soldAs)}>
						Abrir el pedido
					</a>
				</div>
			)}
			{failed && (
				<div role="alert" className="clients__error">
					<p>
						{client
							? 'No se pudieron cargar los datos de este cliente.'
							: 'No se pudieron cargar los datos de la invitación.'}
					</p>
					<button type="button" className="btn-secondary" onClick={() => void load()}>
						Reintentar
					</button>
				</div>
			)}
			{start && (
				<OrderForm
					userId={userId}
					client={client}
					today={today}
					start={start}
					onSaved={onSaved}
					onCancel={() => {
						clearOrderDraft();
						onBack();
					}}
				/>
			)}
		</>
	);
}

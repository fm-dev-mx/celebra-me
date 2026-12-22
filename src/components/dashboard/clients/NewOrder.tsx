import { useCallback, useEffect, useState, type RefObject } from 'react';
import { fetchClient } from '@/components/dashboard/clients/clients-api';
import {
	emptyOrderForm,
	orderFormFromClient,
	orderFormFromDraft,
} from '@/components/dashboard/clients/order-form';
import OrderForm, {
	type OrderStart,
	type SavedOrder,
} from '@/components/dashboard/clients/OrderForm';
import { todayInCommercialZone } from '@/components/dashboard/sales/quick-sale-form';
import { clearOrderDraft, readOrderDraft } from '@/lib/client/order-draft';

interface Props {
	/** Who is signed in: a draft is only offered to the person who wrote it. */
	userId: string;
	/** The client it was opened from, as the address has it; null for someone new. */
	client: string | null;
	heading: RefObject<HTMLHeadingElement | null>;
	onBack: () => void;
	onSaved: (saved: SavedOrder) => void;
}

/** Decides what the new order starts with: what was left unsaved, the client's data, or nothing. */
export default function NewOrder({ userId, client, heading, onBack, onSaved }: Props) {
	const [today] = useState(() => todayInCommercialZone());
	const [draft] = useState(() => readOrderDraft(userId, client));
	const [start, setStart] = useState<OrderStart | null>(() => {
		if (draft)
			return {
				form: orderFormFromDraft(draft, today),
				edited: draft.edited,
				idempotencyKey: draft.idempotencyKey,
			};
		return client ? null : { form: emptyOrderForm(today), edited: [], idempotencyKey: null };
	});
	const [failed, setFailed] = useState(false);
	const needsClient = client !== null && start === null;

	const load = useCallback(() => {
		if (!needsClient) return undefined;
		let current = true;
		setFailed(false);
		fetchClient(client).then(
			(detail) => {
				if (current)
					setStart({
						form: orderFormFromClient(detail, today),
						edited: [],
						idempotencyKey: null,
					});
			},
			() => {
				if (current) setFailed(true);
			},
		);
		return () => {
			current = false;
		};
	}, [client, needsClient, today]);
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
			{needsClient && !failed && <p role="status">Cargando sus datos…</p>}
			{failed && (
				<div role="alert" className="clients__error">
					<p>No se pudieron cargar los datos de este cliente.</p>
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

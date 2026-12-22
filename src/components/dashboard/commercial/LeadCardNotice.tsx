import { useEffect, useRef, useState } from 'react';
import type { LeadCardSync } from '@/lib/commercial/lead-card-sync';
import { labelLeadStage } from '@/lib/commercial/lead-record';
import { postData } from '@/components/dashboard/orders/orders-api';

/** What a saved change did to the card of the order's client. */
export interface LeadCardOutcome {
	orderId: string;
	leadCard?: LeadCardSync;
}

/**
 * The failure still to be solved after a new answer: another order's success never hides it, and
 * the same order's success does.
 */
export function pendingLeadCard(
	current: LeadCardOutcome | null,
	next: LeadCardOutcome | undefined,
): LeadCardOutcome | null {
	if (!next?.leadCard) return current;
	if (next.leadCard.status === 'failed') return next;
	return current?.orderId === next.orderId ? null : current;
}

/** «Ficha del cliente: Pedido confirmado.» after a card moved; empty otherwise. */
export function leadCardText(leadCard: LeadCardSync | undefined): string {
	return leadCard?.status === 'moved' && leadCard.stage
		? `Ficha del cliente: ${labelLeadStage(leadCard.stage)}.`
		: '';
}

/** The sale was saved but its client's card did not move: says so and lets the person retry. */
export default function LeadCardNotice({ outcome }: { outcome: LeadCardOutcome | null }) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [solved, setSolved] = useState('');
	const box = useRef<HTMLDivElement>(null);

	useEffect(() => {
		setError('');
		setSolved('');
		if (outcome) box.current?.scrollIntoView?.({ block: 'nearest' });
	}, [outcome]);

	if (!outcome) return null;
	const { orderId } = outcome;

	async function retry() {
		setBusy(true);
		setError('');
		try {
			const { leadCard } = await postData<{ leadCard: LeadCardSync }>(
				`/api/dashboard/commercial/quick-sales/${orderId}`,
				{ action: 'sync-lead' },
			);
			if (leadCard.status === 'failed') setError('Todavía no se pudo mover la ficha.');
			else setSolved(leadCardText(leadCard) || 'La ficha del cliente ya está al día.');
		} catch {
			setError('No se pudo conectar. Intente de nuevo.');
		} finally {
			setBusy(false);
		}
	}

	if (solved)
		return (
			<p className="lead-card-notice lead-card-notice--solved" role="status">
				{solved}
			</p>
		);
	return (
		<div className="lead-card-notice" role="alert" ref={box}>
			<p>La venta sí quedó guardada, pero la ficha del cliente no se movió. {error}</p>
			<button
				type="button"
				className="btn-secondary"
				disabled={busy}
				onClick={() => void retry()}
			>
				{busy ? 'Reintentando…' : 'Reintentar'}
			</button>
		</div>
	);
}

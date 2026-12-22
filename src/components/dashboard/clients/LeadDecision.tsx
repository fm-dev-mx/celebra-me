import { useState } from 'react';
import { ClientsApiError, saveLeadStage } from '@/components/dashboard/clients/clients-api';
import type { ClientDetail } from '@/lib/commercial/client-view';
import {
	LEAD_LOST_REASON_LABELS,
	LEAD_LOST_REASONS,
	type LeadLostReason,
} from '@/lib/commercial/lead-record';

/** The two answers of a prospect that are saved here: interested, or did not buy and why. */
export default function LeadDecision({
	lead,
	onSaved,
}: {
	lead: NonNullable<ClientDetail['openLead']>;
	onSaved: (message: string) => void;
}) {
	const [asksReason, setAsksReason] = useState(false);
	const [reason, setReason] = useState<LeadLostReason | ''>('');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');

	async function save(decision: Parameters<typeof saveLeadStage>[1], message: string) {
		setBusy(true);
		setError('');
		try {
			await saveLeadStage(lead.id, decision);
			onSaved(message);
		} catch (failure) {
			const detail = failure instanceof ClientsApiError ? failure.message : '';
			setError(detail || 'No se pudo guardar. Intente de nuevo.');
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="clients__decision">
			<div className="clients__row">
				{lead.stage === 'new' && (
					<button
						type="button"
						className="btn-secondary"
						disabled={busy}
						onClick={() => void save({ stage: 'qualified' }, 'Guardado: le interesa.')}
					>
						Le interesa
					</button>
				)}
				<button
					type="button"
					className="btn-secondary"
					aria-expanded={asksReason}
					disabled={busy}
					onClick={() => setAsksReason(!asksReason)}
				>
					No compró
				</button>
			</div>
			{asksReason && (
				<form
					aria-label="Por qué no compró"
					onSubmit={(event) => {
						event.preventDefault();
						if (reason)
							void save(
								{ stage: 'lost', lostReason: reason },
								'Guardado: no compró.',
							);
						else setError('Seleccione el motivo.');
					}}
				>
					<label htmlFor="client-lost-reason">Motivo</label>
					<select
						id="client-lost-reason"
						value={reason}
						aria-invalid={Boolean(error) && !reason}
						onChange={(event) => setReason(event.target.value as LeadLostReason | '')}
					>
						<option value="">Seleccione el motivo</option>
						{LEAD_LOST_REASONS.map((value) => (
							<option key={value} value={value}>
								{LEAD_LOST_REASON_LABELS[value]}
							</option>
						))}
					</select>
					<button type="submit" className="btn-secondary" disabled={busy}>
						{busy ? 'Guardando…' : 'Guardar motivo'}
					</button>
				</form>
			)}
			{error && (
				<p role="alert" className="clients__error">
					{error}
				</p>
			)}
		</div>
	);
}

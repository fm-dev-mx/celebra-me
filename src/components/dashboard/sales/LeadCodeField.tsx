import { useEffect, useRef, useState } from 'react';
import { LEAD_CODE_FORMAT_MESSAGE, type SaleLead } from '@/lib/commercial/quick-sale/sale-lead';
import { normalizeLeadCode } from '@/lib/tracking/lead-origin';
import { lookUpLead } from '@/components/dashboard/sales/quick-sale-api';

interface Props {
	value: string;
	/** Refusal of the last attempt to save. */
	error?: string;
	onChange: (value: string) => void;
	onFound: (lead: SaleLead) => void;
}

type Lookup =
	{ status: 'idle' | 'loading' | 'offline' } | { status: 'found'; lead: SaleLead } | Rejected;
interface Rejected {
	status: 'rejected';
	message: string;
}

const IDLE: Lookup = { status: 'idle' };

function lookupText(lookup: Lookup): string {
	if (lookup.status === 'loading') return 'Buscando la ficha…';
	if (lookup.status === 'offline')
		return 'No se pudo buscar el folio ahora. Se revisará al registrar la venta.';
	if (lookup.status === 'found')
		return `Ficha de ${lookup.lead.name ?? 'cliente sin nombre'}. ${lookup.lead.origin}.`;
	return 'Con el folio, la ficha del cliente avanza sola.';
}

/** Optional folio of the client's card: shows whose card it is and where the client came from. */
export default function LeadCodeField({ value, error, onChange, onFound }: Props) {
	const [lookup, setLookup] = useState<Lookup>(IDLE);
	// Only the newest search may answer.
	const generation = useRef(0);
	useEffect(
		() => () => {
			generation.current += 1;
		},
		[],
	);

	async function search(leadCode: string) {
		const current = ++generation.current;
		setLookup({ status: 'loading' });
		const answer = await lookUpLead(leadCode);
		if (current !== generation.current) return;
		setLookup(answer);
		if (answer.status === 'found') onFound(answer.lead);
	}

	function change(text: string) {
		onChange(text);
		const leadCode = normalizeLeadCode(text);
		if (leadCode && leadCode === normalizeLeadCode(value)) return;
		if (leadCode) return void search(leadCode);
		generation.current += 1;
		setLookup(IDLE);
	}

	function checkShape() {
		if (value.trim() && !normalizeLeadCode(value))
			setLookup({ status: 'rejected', message: LEAD_CODE_FORMAT_MESSAGE });
	}

	const refusal = error ?? (lookup.status === 'rejected' ? lookup.message : undefined);
	return (
		<label className="quick-sale-form__field quick-sale-form__field--wide">
			<span>Folio (opcional)</span>
			<input
				value={value}
				placeholder="CM-AB12CD"
				maxLength={20}
				autoComplete="off"
				autoCapitalize="characters"
				spellCheck={false}
				onChange={(event) => change(event.target.value)}
				onBlur={checkShape}
				aria-invalid={Boolean(refusal)}
				aria-describedby="quick-sale-folio-help"
			/>
			{refusal ? (
				<span className="quick-sale-form__error" id="quick-sale-folio-help" role="alert">
					{refusal}
				</span>
			) : (
				<small className="quick-sale-form__hint" id="quick-sale-folio-help" role="status">
					{lookupText(lookup)}
				</small>
			)}
		</label>
	);
}

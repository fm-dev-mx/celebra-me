import { useEffect, useRef, useState } from 'react';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import { API, getData } from '@/components/dashboard/orders/orders-api';
import type { ConversationChannel } from '@/lib/commercial/chats/conversation';
import type { ChatIdentity } from '@/lib/commercial/chats/chat-summary';
import { labelLeadStage } from '@/lib/commercial/lead-record';
import type { LeadAdCode, LeadRecord } from '@/lib/commercial/lead-record.service';
import { EVENT_TYPE_LABELS } from '@/lib/tracking/commercial-presentation';

export interface NewLeadDraft {
	name: string;
	phone: string;
	eventType: string;
	eventDate: string;
	adCode: string;
}

export const EMPTY_NEW_LEAD: NewLeadDraft = {
	name: '',
	phone: '',
	eventType: '',
	eventDate: '',
	adCode: '',
};

/** The card the chat goes to: one that exists, a new one, or none chosen yet. */
export type ChatLead =
	{ kind: 'none' } | { kind: 'existing'; id: string; leadCode: string } | { kind: 'new' };

const findLeads = (query: string) =>
	getData<LeadRecord[]>(`${API}/lead-records?q=${encodeURIComponent(query)}`, api);

type Match = { leads: LeadRecord[]; reason: string };

/** First the folio written in the chat, then the phone. The ad code never decides. */
async function matchLeads(identity: ChatIdentity): Promise<Match> {
	for (const leadCode of identity.leadCodes) {
		const leads = await findLeads(leadCode);
		if (leads.length > 0) return { leads, reason: 'Encontrada por el folio del chat.' };
	}
	if (identity.phone) {
		const leads = await findLeads(identity.phone);
		if (leads.length > 0) return { leads, reason: 'Encontrada por el teléfono del chat.' };
	}
	return { leads: [], reason: 'No hay una ficha con ese folio o teléfono. Búsquela o créela.' };
}

interface Props {
	channel: ConversationChannel;
	/** What the file says about the customer; null when the form is filled in by hand. */
	identity: ChatIdentity | null;
	adCodes: LeadAdCode[];
	lead: ChatLead;
	newLead: NewLeadDraft;
	error?: string;
	onLead: (lead: ChatLead) => void;
	onNewLead: (draft: NewLeadDraft) => void;
}

const EXPLAIN = 'Escriba un folio, un teléfono o un nombre.';

/** Links the chat to a card: found by itself, chosen by hand or created here. */
export default function ChatLeadPicker(props: Props) {
	const { channel, identity, adCodes, lead, newLead, error, onLead, onNewLead } = props;
	const [query, setQuery] = useState('');
	const [found, setFound] = useState<LeadRecord[]>([]);
	const [note, setNote] = useState(EXPLAIN);
	// Only the newest search may answer.
	const generation = useRef(0);
	useEffect(
		() => () => {
			generation.current += 1;
		},
		[],
	);

	async function search(read: () => Promise<Match>, choosesFirst: boolean) {
		const current = ++generation.current;
		setNote('Buscando la ficha…');
		try {
			const { leads, reason } = await read();
			if (current !== generation.current) return;
			setFound(leads);
			setNote(reason);
			if (choosesFirst && leads[0])
				onLead({ kind: 'existing', id: leads[0].id, leadCode: leads[0].leadCode });
		} catch (failure) {
			if (current !== generation.current) return;
			setNote(failure instanceof Error ? failure.message : 'No se pudo buscar.');
		}
	}

	useEffect(() => {
		generation.current += 1;
		setFound([]);
		setNote(EXPLAIN);
		if (identity) void search(() => matchLeads(identity), true);
		// A new file starts over; `search` only reads the newest props.
	}, [identity]);

	function searchByHand() {
		if (!query.trim()) return setNote(EXPLAIN);
		void search(async () => {
			const leads = await findLeads(query);
			return {
				leads,
				reason: leads.length > 0 ? 'Elija la ficha.' : 'No hay fichas con ese dato.',
			};
		}, false);
	}

	const change = (part: Partial<NewLeadDraft>) => onNewLead({ ...newLead, ...part });
	return (
		<fieldset className="clients__options">
			<legend>Ficha del cliente</legend>
			<Field id="chat-lead-search" label="Buscar ficha" hint={note} error={error} live>
				{(control) => (
					<input
						{...control}
						type="search"
						autoComplete="off"
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						onKeyDown={(event) => {
							// Enter searches; it does not save the chat.
							if (event.key !== 'Enter') return;
							event.preventDefault();
							searchByHand();
						}}
					/>
				)}
			</Field>
			<button type="button" className="btn-secondary" onClick={searchByHand}>
				Buscar
			</button>
			<div>
				{found.map((record) => (
					<label key={record.id} className="clients__choice">
						<input
							type="radio"
							name="chat-lead"
							checked={lead.kind === 'existing' && lead.id === record.id}
							onChange={() =>
								onLead({
									kind: 'existing',
									id: record.id,
									leadCode: record.leadCode,
								})
							}
						/>
						{[record.leadCode, record.name, record.phone, labelLeadStage(record.stage)]
							.filter(Boolean)
							.join(' · ')}
					</label>
				))}
				<label className="clients__choice">
					<input
						type="radio"
						name="chat-lead"
						checked={lead.kind === 'new'}
						onChange={() => onLead({ kind: 'new' })}
					/>
					Crear una ficha nueva
				</label>
			</div>
			{lead.kind === 'new' && (
				<>
					<Field
						id="chat-lead-phone"
						label={channel === 'whatsapp' ? 'Teléfono' : 'Teléfono (opcional)'}
						hint="Diez dígitos, o con su lada de país."
					>
						{(control) => (
							<input
								{...control}
								type="tel"
								autoComplete="off"
								required={channel === 'whatsapp'}
								value={newLead.phone}
								onChange={(event) => change({ phone: event.target.value })}
							/>
						)}
					</Field>
					<Field
						id="chat-lead-name"
						label={channel === 'whatsapp' ? 'Nombre (opcional)' : 'Nombre'}
					>
						{(control) => (
							<input
								{...control}
								autoComplete="off"
								maxLength={160}
								required={channel !== 'whatsapp' && !newLead.phone.trim()}
								value={newLead.name}
								onChange={(event) => change({ name: event.target.value })}
							/>
						)}
					</Field>
					<Field id="chat-lead-event" label="Tipo de evento (opcional)">
						{(control) => (
							<select
								{...control}
								value={newLead.eventType}
								onChange={(event) => change({ eventType: event.target.value })}
							>
								<option value="">Sin dato</option>
								{Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</select>
						)}
					</Field>
					<Field id="chat-lead-date" label="Fecha del evento (opcional)">
						{(control) => (
							<input
								{...control}
								type="date"
								value={newLead.eventDate}
								onChange={(event) => change({ eventDate: event.target.value })}
							/>
						)}
					</Field>
					{adCodes.length > 0 && (
						<Field
							id="chat-lead-ad"
							label="Código de anuncio (opcional)"
							hint="Solo llena el origen de la ficha."
						>
							{(control) => (
								<select
									{...control}
									value={newLead.adCode}
									onChange={(event) => change({ adCode: event.target.value })}
								>
									<option value="">Sin código</option>
									{adCodes.map(({ code, label }) => (
										<option key={code} value={code}>
											{code} · {label}
										</option>
									))}
								</select>
							)}
						</Field>
					)}
				</>
			)}
		</fieldset>
	);
}

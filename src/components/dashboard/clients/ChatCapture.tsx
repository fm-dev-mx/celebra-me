import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
	draftFromSummary,
	EMPTY_CHAT_DRAFT,
	summaryFromDraft,
	type ChatDraft,
	type ChatErrors,
} from '@/components/dashboard/clients/chat-form';
import ChatLeadPicker, {
	EMPTY_NEW_LEAD,
	type ChatLead,
} from '@/components/dashboard/clients/ChatLeadPicker';
import { api } from '@/components/dashboard/clients/clients-api';
import Field from '@/components/dashboard/clients/Field';
import { API, getData, postData } from '@/components/dashboard/orders/orders-api';
import { readChatFile } from '@/lib/commercial/chats/chat-file';
import {
	identifyChat,
	listSenders,
	proposeBusinessSender,
	summarizeChat,
	type ChatIdentity,
} from '@/lib/commercial/chats/chat-summary';
import {
	CONVERSATION_CHANNEL_LABELS,
	CONVERSATION_CHANNELS,
	CONVERSATION_SENDER_LABELS,
	CONVERSATION_SENDERS,
	CONVERSATION_TOPIC_LABELS,
	CONVERSATION_TOPICS,
	type ConversationChannel,
	type ConversationSender,
	type ConversationTopic,
	type LeadConversation,
	type LeadConversationInput,
} from '@/lib/commercial/chats/conversation';
import { parseWhatsAppExport, type ChatMessage } from '@/lib/commercial/chats/whatsapp-export';
import { clientHref } from '@/lib/commercial/client-view';
import type { LeadAdCode, LeadRecord } from '@/lib/commercial/lead-record.service';

/** A chat read from a file. It stays in the memory of this page and is never sent. */
interface OpenChat {
	fileName: string;
	messages: ChatMessage[];
}

const NOT_UNDERSTOOD =
	'No se entendió el archivo y no se guardó nada. Use el .txt o el .zip que da WhatsApp en «Exportar chat».';
const NOBODY_WROTE = 'El archivo no tiene mensajes. No se guardó nada.';

type DateField = Exclude<keyof ChatDraft, 'lastSender' | 'topics'>;

/** Reads or takes by hand the summary of a chat, and saves it in the card of the client. */
export default function ChatCapture({ onChanged }: { onChanged: () => void }) {
	const [channel, setChannel] = useState<ConversationChannel>('whatsapp');
	const [chat, setChat] = useState<OpenChat | null>(null);
	const [business, setBusiness] = useState('');
	const [draft, setDraft] = useState<ChatDraft>(EMPTY_CHAT_DRAFT);
	const [identity, setIdentity] = useState<ChatIdentity | null>(null);
	const [adCodes, setAdCodes] = useState<LeadAdCode[]>([]);
	const [lead, setLead] = useState<ChatLead>({ kind: 'none' });
	const [newLead, setNewLead] = useState(EMPTY_NEW_LEAD);
	const [errors, setErrors] = useState<ChatErrors & { lead?: string }>({});
	const [fileError, setFileError] = useState('');
	const [failure, setFailure] = useState('');
	const [busy, setBusy] = useState(false);
	const [savedCode, setSavedCode] = useState('');
	const fileInput = useRef<HTMLInputElement>(null);
	/** Only the newest file may fill in the form. */
	const reading = useRef(0);
	/** A chat opened before the ad codes arrive waits for them. */
	const codesReady = useRef<Promise<LeadAdCode[]>>(Promise.resolve([]));

	// Without the codes the chat is still saved; only the origin of a new card stays empty.
	useEffect(() => {
		codesReady.current = getData<LeadAdCode[]>(`${API}/lead-ad-codes`, api).then(
			(codes) => codes.filter((code) => code.active),
			() => [],
		);
		void codesReady.current.then(setAdCodes);
	}, []);

	function clear() {
		reading.current += 1;
		setChat(null);
		setBusiness('');
		setDraft(EMPTY_CHAT_DRAFT);
		setIdentity(null);
		setLead({ kind: 'none' });
		setNewLead(EMPTY_NEW_LEAD);
		setErrors({});
		setFileError('');
		setFailure('');
	}

	function changeChannel(next: ConversationChannel) {
		clear();
		setSavedCode('');
		setChannel(next);
	}

	/** Everything that depends on who the business is. */
	function readAs(open: OpenChat, sender: string, codes: LeadAdCode[]) {
		setBusiness(sender);
		setErrors({});
		setLead({ kind: 'none' });
		if (!sender) {
			setDraft(EMPTY_CHAT_DRAFT);
			setIdentity(null);
			return;
		}
		const found = identifyChat(
			open.messages,
			sender,
			open.fileName,
			codes.map(({ code }) => code),
		);
		setDraft(draftFromSummary(summarizeChat(open.messages, sender)));
		setIdentity(found);
		setNewLead({
			...EMPTY_NEW_LEAD,
			name: found.name ?? '',
			phone: found.phone ?? '',
			adCode: found.adCode ?? '',
		});
	}

	async function openFile(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		clear();
		setSavedCode('');
		if (!file) return;
		const current = reading.current;
		const [text, codes] = await Promise.all([readChatFile(file), codesReady.current]);
		if (current !== reading.current) return;
		const read = text === null ? null : parseWhatsAppExport(text);
		if (!read?.ok) {
			setFileError(read?.reason === 'empty' ? NOBODY_WROTE : NOT_UNDERSTOOD);
			return;
		}
		const open = { fileName: file.name, messages: read.messages };
		setChat(open);
		readAs(open, proposeBusinessSender(read.messages) ?? '', codes);
	}

	async function save(event: FormEvent) {
		event.preventDefault();
		setFailure('');
		setSavedCode('');
		const result = summaryFromDraft(draft, channel);
		const found: typeof errors = 'errors' in result ? { ...result.errors } : {};
		if (lead.kind === 'none') found.lead = 'Elija una ficha o cree una nueva.';
		setErrors(found);
		if (!('summary' in result) || lead.kind === 'none') return;
		setBusy(true);
		try {
			let target = lead;
			if (target.kind === 'new') {
				const created = await postData<LeadRecord>(
					`${API}/lead-records`,
					{ ...newLead, channel },
					api,
				);
				// If the chat fails below, trying again must not create a second card.
				target = { kind: 'existing', id: created.id, leadCode: created.leadCode };
				setLead(target);
			}
			// Only this summary leaves the browser. The server refuses anything else.
			const body: LeadConversationInput = { leadId: target.id, ...result.summary };
			await postData<LeadConversation>(`${API}/lead-conversations`, body, api);
			clear();
			if (fileInput.current) fileInput.current.value = '';
			setSavedCode(target.leadCode);
		} catch (error) {
			setFailure(error instanceof Error ? error.message : 'No se pudo guardar.');
		} finally {
			setBusy(false);
			// A card may have been created even when the chat was not saved.
			onChanged();
		}
	}

	const change = (part: Partial<ChatDraft>) => setDraft((current) => ({ ...current, ...part }));
	const toggle = (topic: ConversationTopic) =>
		change({
			topics: draft.topics.includes(topic)
				? draft.topics.filter((other) => other !== topic)
				: [...draft.topics, topic],
		});
	const dateField = (field: DateField, label: string, hint?: string) => (
		<Field id={`chat-${field}`} label={label} error={errors[field]} hint={hint}>
			{(control) => (
				<input
					{...control}
					type="datetime-local"
					value={draft[field]}
					onChange={(event) => change({ [field]: event.target.value })}
				/>
			)}
		</Field>
	);

	return (
		<form aria-label="Registrar un chat" onSubmit={save}>
			{savedCode && (
				<p role="status" className="clients__notice">
					Chat guardado en la ficha {savedCode}.{' '}
					<a href={clientHref(savedCode)}>Abrir su ficha</a>
				</p>
			)}
			<fieldset>
				<legend>¿Dónde fue el chat?</legend>
				<div className="clients__row">
					{CONVERSATION_CHANNELS.map((value) => (
						<label key={value} className="clients__choice">
							<input
								type="radio"
								name="chat-channel"
								checked={channel === value}
								onChange={() => changeChannel(value)}
							/>
							{CONVERSATION_CHANNEL_LABELS[value]}
						</label>
					))}
				</div>
			</fieldset>
			{channel === 'whatsapp' ? (
				<Field
					id="chat-file"
					label="Archivo del chat (opcional)"
					error={fileError}
					hint="El .txt o el .zip de «Exportar chat». Se lee en este navegador: solo se guardan fechas, tiempos y temas, nunca los mensajes."
				>
					{(control) => (
						<input
							{...control}
							ref={fileInput}
							type="file"
							accept=".txt,.zip"
							onChange={(event) => void openFile(event)}
						/>
					)}
				</Field>
			) : (
				<p className="clients__meta">
					{CONVERSATION_CHANNEL_LABELS[channel]} no da un archivo del chat. Llene el
					resumen a mano, sin copiar los mensajes.
				</p>
			)}
			{chat && (
				<Field
					id="chat-business"
					label="¿Quién es Celebra-me en este chat?"
					hint="Se propone a quien dijo «te paso con un asesor». Si no es, cámbielo."
				>
					{(control) => (
						<select
							{...control}
							required
							value={business}
							onChange={(event) => readAs(chat, event.target.value, adCodes)}
						>
							<option value="">Elija el nombre</option>
							{listSenders(chat.messages).map((sender) => (
								<option key={sender} value={sender}>
									{sender}
								</option>
							))}
						</select>
					)}
				</Field>
			)}
			<fieldset className="clients__options">
				<legend>Resumen del chat</legend>
				<p className="clients__meta">
					Revíselo y corríjalo antes de guardar. Horas de Mazatlán.
				</p>
				{dateField('firstMessageAt', 'Primer mensaje')}
				{dateField('lastMessageAt', 'Último mensaje')}
				<Field
					id="chat-last-sender"
					label="¿Quién escribió al último?"
					error={errors.lastSender}
				>
					{(control) => (
						<select
							{...control}
							value={draft.lastSender}
							onChange={(event) =>
								change({
									lastSender: event.target.value as ConversationSender | '',
								})
							}
						>
							<option value="">Elija una opción</option>
							{CONVERSATION_SENDERS.map((sender) => (
								<option key={sender} value={sender}>
									{CONVERSATION_SENDER_LABELS[sender]}
								</option>
							))}
						</select>
					)}
				</Field>
				{draft.lastSender === 'business' &&
					dateField(
						'lastCustomerMessageAt',
						'Último mensaje del cliente',
						'De aquí se cuentan los seguimientos.',
					)}
				{dateField(
					'handoffAt',
					'Pase a asesor (opcional)',
					'Cuando el asistente dijo «te paso con un asesor».',
				)}
				{dateField(
					'handoffReplyAt',
					'Primera respuesta después del pase (opcional)',
					'Vacío si nadie ha contestado.',
				)}
			</fieldset>
			<fieldset>
				<legend>Temas del chat</legend>
				<div className="clients__row">
					{CONVERSATION_TOPICS.map((topic) => (
						<label key={topic} className="clients__choice">
							<input
								type="checkbox"
								checked={draft.topics.includes(topic)}
								onChange={() => toggle(topic)}
							/>
							{CONVERSATION_TOPIC_LABELS[topic]}
						</label>
					))}
				</div>
			</fieldset>
			<ChatLeadPicker
				channel={channel}
				identity={identity}
				adCodes={adCodes}
				lead={lead}
				newLead={newLead}
				error={errors.lead}
				onLead={setLead}
				onNewLead={setNewLead}
			/>
			{failure && (
				<p role="alert" className="clients__error">
					{failure}
				</p>
			)}
			<button type="submit" className="btn-primary" disabled={busy}>
				{busy ? 'Guardando…' : 'Guardar chat'}
			</button>
		</form>
	);
}

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import ClientOrigin from '@/components/dashboard/clients/ClientOrigin';
import { api } from '@/components/dashboard/clients/clients-api';
import { LeadRecordCard } from '@/components/dashboard/commercial/LeadRecordsWorkspace';
import { CustomerReferralPanel } from '@/components/dashboard/commercial/ReferralFields';
import { API, getData, postData } from '@/components/dashboard/orders/orders-api';
import type { ClientDetail } from '@/lib/commercial/client-view';
import type { Customer } from '@/lib/commercial/customer.types';
import { LEAD_STAGE_LABELS } from '@/lib/commercial/lead-record';
import type { LeadRecord } from '@/lib/commercial/lead-record.service';

/** Loaded only once the person opens it: most visits to a client do not need it. */
function Loaded<T>({
	load,
	children,
}: {
	load: () => Promise<T>;
	children: (data: T, replace: (data: T) => void) => ReactNode;
}) {
	const [data, setData] = useState<T | null>(null);
	const [failed, setFailed] = useState(false);
	const start = useCallback(() => {
		let current = true;
		setFailed(false);
		load().then(
			(found) => current && setData(() => found),
			() => current && setFailed(true),
		);
		return () => {
			current = false;
		};
	}, [load]);
	useEffect(start, [start]);

	if (data) return children(data, (next) => setData(() => next));
	if (!failed) return <p role="status">Cargando…</p>;
	return (
		<div role="alert" className="clients__error">
			<p>No se pudo cargar.</p>
			<button type="button" className="btn-secondary" onClick={start}>
				Reintentar
			</button>
		</div>
	);
}

/** What opens on demand: its content is mounted only while it is open. */
export function Disclosure({ title, children }: { title: string; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
			<summary>{title}</summary>
			{open && children}
		</details>
	);
}

async function findRecord(folio: string): Promise<LeadRecord[]> {
	const found = await getData<LeadRecord[]>(
		`${API}/lead-records?q=${encodeURIComponent(folio)}`,
		api,
	);
	return found.filter((record) => record.leadCode === folio);
}

function FolioRecord({ folio, onSaved }: { folio: string; onSaved: (message: string) => void }) {
	const load = useCallback(() => findRecord(folio), [folio]);
	const [open, setOpen] = useState(true);
	return (
		<Loaded load={load}>
			{([record], replace) =>
				record ? (
					<LeadRecordCard
						record={record}
						open={open}
						onToggle={() => setOpen(!open)}
						onSaved={(saved) => {
							replace([saved]);
							onSaved(`${saved.leadCode}: ${LEAD_STAGE_LABELS[saved.stage]}.`);
						}}
					/>
				) : (
					<p>El folio {folio} no tiene ficha.</p>
				)
			}
		</Loaded>
	);
}

function Referral({
	customerId,
	onCopied,
}: {
	customerId: string;
	onCopied: (text: string) => void;
}) {
	const [error, setError] = useState('');
	const load = useCallback(
		() => getData<Customer>(`${API}/customers?id=${encodeURIComponent(customerId)}`, api),
		[customerId],
	);
	return (
		<Loaded load={load}>
			{(customer) => (
				<>
					{!customer.referralCode && <p>Aún no tiene código de recomendación.</p>}
					<CustomerReferralPanel
						customer={customer}
						onSuccess={onCopied}
						onError={setError}
					/>
					{error && (
						<p role="alert" className="clients__error">
							{error}
						</p>
					)}
				</>
			)}
		</Loaded>
	);
}

/** For someone who writes to withdraw their permission, as the privacy notice offers. */
function AdsPermission({
	folios,
	onSaved,
}: {
	folios: string[];
	onSaved: (message: string) => void;
}) {
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState('');

	const withdraw = async () => {
		setSaving(true);
		setError('');
		try {
			await postData(`${API}/consent-withdrawals`, { leadCodes: folios }, api);
			onSaved('Permiso de anuncios retirado.');
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'No se pudo guardar.');
		} finally {
			setSaving(false);
		}
	};

	return (
		<>
			<p>
				Úselo cuando la persona pida que ya no usemos sus datos para anuncios. Dejamos de
				enviar a Meta sus datos y el avance de su pedido. No se puede deshacer desde aquí.
			</p>
			<p>
				Pídale que también apague los anuncios en «Configurar cookies», en cada teléfono o
				computadora que use. Si ya compró, quite su renglón del archivo de clientes cada vez
				que lo suba a Meta.
			</p>
			{folios.length > 0 ? (
				<button
					type="button"
					className="btn-secondary"
					disabled={saving}
					onClick={withdraw}
				>
					{saving ? 'Guardando…' : 'Retirar permiso de anuncios'}
				</button>
			) : (
				<p>Este cliente no tiene folio: no enviamos a Meta el avance de sus pedidos.</p>
			)}
			{error && (
				<p role="alert" className="clients__error">
					{error}
				</p>
			)}
		</>
	);
}

/** The prospect card of each folio, with its dates and stage, the ads permission and the referral link. */
export default function ClientRecords({
	detail,
	reference,
	onSaved,
	onCopied,
}: {
	detail: ClientDetail;
	reference: string;
	onSaved: (message: string) => void;
	onCopied: (message: string) => void;
}) {
	return (
		<>
			<ClientOrigin folios={detail.folios} reference={reference} />
			{detail.folios.map((folio) => (
				<Disclosure key={folio} title={`Ficha ${folio}: etapa, fechas y origen`}>
					<FolioRecord folio={folio} onSaved={onSaved} />
				</Disclosure>
			))}
			{(detail.folios.length > 0 || detail.customerId) && (
				<Disclosure title="Permiso para anuncios">
					<AdsPermission folios={detail.folios} onSaved={onSaved} />
				</Disclosure>
			)}
			{detail.customerId && (
				<Disclosure title="Recomendaciones y saldo a favor">
					<Referral customerId={detail.customerId} onCopied={onCopied} />
				</Disclosure>
			)}
		</>
	);
}

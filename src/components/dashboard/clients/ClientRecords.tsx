import { useState, type ReactNode } from 'react';
import ClientOrigin from '@/components/dashboard/clients/ClientOrigin';
import { api } from '@/components/dashboard/clients/clients-api';
import { API, postData } from '@/components/dashboard/orders/orders-api';
import type { ClientDetail } from '@/lib/commercial/client-view';

/** What opens on demand: its content is mounted only while it is open. */
function Disclosure({ title, children }: { title: string; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
			<summary>{title}</summary>
			{open && children}
		</details>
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
				computadora que use. Si ya compró, quite también su renglón de cualquier lista de
				clientes que vaya a subir a Meta.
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

/** Where the client came from and the ads permission. */
export default function ClientRecords({
	detail,
	reference,
	onSaved,
}: {
	detail: ClientDetail;
	reference: string;
	onSaved: (message: string) => void;
}) {
	return (
		<>
			<ClientOrigin folios={detail.folios} reference={reference} />
			{(detail.folios.length > 0 || detail.customerId) && (
				<Disclosure title="Permiso para anuncios">
					<AdsPermission folios={detail.folios} onSaved={onSaved} />
				</Disclosure>
			)}
		</>
	);
}

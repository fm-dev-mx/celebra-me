import React, { useCallback, useEffect, useState } from 'react';
import { dashboardApi } from '@/lib/dashboard/api-client';

interface GuestDoorAccessCardProps {
	show: boolean;
	eventId: string | null | undefined;
	eventTitle?: string;
}

interface DoorAccessStatus {
	/** The invitation prints door QR codes on its passes; otherwise the card stays hidden. */
	available: boolean;
	enabled: boolean;
	createdAt: string | null;
}

interface LinkQr {
	size: number;
	path: string;
}

function unwrap<T>(data: unknown): T {
	if (data && typeof data === 'object' && 'data' in data) return (data as { data: T }).data;
	return data as T;
}

/**
 * Door check-in link for the host: whoever opens it on their phone scans the guests' pass QR at
 * the entrance. Creating a new link turns the previous one off.
 */
const GuestDoorAccessCard: React.FC<GuestDoorAccessCardProps> = ({ show, eventId, eventTitle }) => {
	const [status, setStatus] = useState<DoorAccessStatus | null>(null);
	const [link, setLink] = useState('');
	const [qr, setQr] = useState<LinkQr | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [copied, setCopied] = useState(false);
	const endpoint = `/api/dashboard/door-access?eventId=${encodeURIComponent(eventId ?? '')}`;

	const load = useCallback(async () => {
		if (!show || !eventId) return;
		const result = await dashboardApi.get<unknown>(endpoint);
		if (result.ok) setStatus(unwrap<DoorAccessStatus>(result.data));
	}, [endpoint, eventId, show]);

	useEffect(() => {
		setLink('');
		setQr(null);
		void load();
	}, [load]);

	const create = async () => {
		setBusy(true);
		setError('');
		const result = await dashboardApi.post<unknown>(endpoint, {});
		setBusy(false);
		if (!result.ok) {
			setError('No se pudo crear el enlace. Intente de nuevo.');
			return;
		}
		const created = unwrap<{ url: string; qr?: LinkQr }>(result.data);
		setLink(created.url);
		setQr(created.qr ?? null);
		void load();
	};

	const disable = async () => {
		setBusy(true);
		setError('');
		const result = await dashboardApi.delete<unknown>(endpoint);
		setBusy(false);
		if (!result.ok) {
			setError('No se pudo desactivar el enlace. Intente de nuevo.');
			return;
		}
		setLink('');
		setQr(null);
		void load();
	};

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(link);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2000);
		} catch {
			setCopied(false);
		}
	};

	const whatsappText = encodeURIComponent(
		`Enlace para registrar la entrada${eventTitle ? ` de ${eventTitle}` : ''}. Ábralo en su celular el día del evento y escanee el QR del pase de cada invitado: ${link}`,
	);

	if (!show || !status?.available) return null;

	return (
		<section className="guest-door-access" aria-labelledby="guest-door-access-title">
			<div className="guest-door-access__text">
				<strong id="guest-door-access-title">Acceso para la entrada</strong>
				<span>
					{status?.enabled
						? 'Hay un enlace activo para la persona que recibirá a sus invitados.'
						: 'Cree un enlace para quien recibirá a sus invitados: con su celular escanea el QR de cada pase.'}
				</span>
				{link && (
					<span className="guest-door-access__link">
						Guárdelo ahora; por seguridad no se vuelve a mostrar.
						<code>{link}</code>
					</span>
				)}
				{link && qr && (
					<figure className="guest-door-access__qr">
						<svg
							viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`}
							shapeRendering="crispEdges"
							role="img"
							aria-label="Código QR del enlace de la entrada"
						>
							<path d={qr.path} fill="currentColor" />
						</svg>
						<figcaption>
							¿Está en la computadora? Escanee este código con el celular de quien
							recibirá a sus invitados y el enlace se abrirá ahí.
						</figcaption>
					</figure>
				)}
				{error && <span role="alert">{error}</span>}
			</div>
			<div className="guest-door-access__actions">
				{link ? (
					<>
						<button type="button" className="btn-primary btn--compact" onClick={copy}>
							{copied ? 'Copiado' : 'Copiar enlace'}
						</button>
						<a
							className="btn-secondary btn--compact"
							href={`https://wa.me/?text=${whatsappText}`}
							target="_blank"
							rel="noopener noreferrer"
						>
							Enviar por WhatsApp
						</a>
					</>
				) : (
					<button
						type="button"
						className="btn-primary btn--compact"
						onClick={create}
						disabled={busy}
					>
						{status?.enabled ? 'Crear enlace nuevo' : 'Crear enlace'}
					</button>
				)}
				{status?.enabled && (
					<button
						type="button"
						className="btn-secondary btn--compact"
						onClick={disable}
						disabled={busy}
					>
						Desactivar
					</button>
				)}
			</div>
		</section>
	);
};

export default GuestDoorAccessCard;

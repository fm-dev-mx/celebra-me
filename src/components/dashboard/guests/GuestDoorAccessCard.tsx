import React, { useCallback, useEffect, useState } from 'react';
import ModalShell from '@/components/dashboard/ModalShell';
import { dashboardApi } from '@/lib/dashboard/api-client';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import { GuestDoorPrintAction } from '@/components/dashboard/guests/GuestDoorPrintList';

interface GuestDoorAccessCardProps {
	show: boolean;
	eventId: string | null | undefined;
	eventTitle?: string;
	/** The host's guest list, for the paper backup the door asks for when it has no signal. */
	guests?: readonly DashboardGuestItem[];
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

/** Both cut every door phone off at once, so each asks first. */
type Confirming = 'rotate' | 'disable' | null;

const CONFIRM_COPY = {
	rotate: {
		title: '¿Crear un enlace nuevo?',
		text: 'El enlace actual dejará de funcionar de inmediato en todos los celulares de la entrada. Tendrá que enviar el nuevo a quien recibe a sus invitados.',
		action: 'Crear enlace nuevo',
	},
	disable: {
		title: '¿Desactivar el enlace?',
		text: 'Los celulares de la entrada dejarán de registrar invitados de inmediato.',
		action: 'Desactivar',
	},
} as const;

function unwrap<T>(data: unknown): T {
	if (data && typeof data === 'object' && 'data' in data) return (data as { data: T }).data;
	return data as T;
}

/**
 * Door check-in link for the host: whoever opens it on their phone scans the guests' pass QR at
 * the entrance. Creating a new link turns the previous one off.
 */
const GuestDoorAccessCard: React.FC<GuestDoorAccessCardProps> = ({
	show,
	eventId,
	eventTitle,
	guests,
}) => {
	const [status, setStatus] = useState<DoorAccessStatus | null>(null);
	const [link, setLink] = useState('');
	const [qr, setQr] = useState<LinkQr | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const [copied, setCopied] = useState(false);
	const [confirming, setConfirming] = useState<Confirming>(null);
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
		setConfirming(null);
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
		setConfirming(null);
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
						onClick={() => (status?.enabled ? setConfirming('rotate') : void create())}
						disabled={busy}
					>
						{status?.enabled ? 'Crear enlace nuevo' : 'Crear enlace'}
					</button>
				)}
				{status?.enabled && (
					<button
						type="button"
						className="btn-secondary btn--compact"
						onClick={() => setConfirming('disable')}
						disabled={busy}
					>
						Desactivar
					</button>
				)}
				<GuestDoorPrintAction guests={guests} eventTitle={eventTitle} />
			</div>
			{confirming && (
				<ModalShell
					title={CONFIRM_COPY[confirming].title}
					variant="confirm"
					onClose={() => setConfirming(null)}
					footer={
						<>
							<button
								type="button"
								className="btn-secondary"
								onClick={() => setConfirming(null)}
							>
								Cancelar
							</button>
							<button
								type="button"
								className="btn-primary btn-primary--danger"
								onClick={() =>
									void (confirming === 'rotate' ? create() : disable())
								}
							>
								{CONFIRM_COPY[confirming].action}
							</button>
						</>
					}
				>
					<p className="dashboard-modal__confirm-text">{CONFIRM_COPY[confirming].text}</p>
				</ModalShell>
			)}
		</section>
	);
};

export default GuestDoorAccessCard;

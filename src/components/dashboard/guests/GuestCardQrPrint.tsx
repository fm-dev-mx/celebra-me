import React, { useMemo } from 'react';
import { createPortal } from 'react-dom';
import ModalShell from '@/components/dashboard/ModalShell';
import { buildCardQrSheet, type CardQr } from '@/components/dashboard/guests/card-qr-sheet';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';

interface GuestCardQrPrintProps {
	guests: readonly DashboardGuestItem[];
	inviteBaseUrl: string;
	onClose: () => void;
}

const CardQrSheet: React.FC<{ cards: CardQr[]; className: string; ariaHidden?: boolean }> = ({
	cards,
	className,
	ariaHidden,
}) => (
	<ul className={className} aria-label="Códigos QR por invitado" aria-hidden={ariaHidden}>
		{cards.map(({ inviteId, fullName, address, qr }) => (
			<li key={inviteId} className="guest-card-qr__card">
				<p className="guest-card-qr__name">{fullName}</p>
				<svg
					viewBox={`0 0 ${qr.size} ${qr.size}`}
					shapeRendering="crispEdges"
					role="img"
					aria-label={`Código QR de ${fullName}`}
				>
					<path d={qr.path} fill="currentColor" />
				</svg>
				<p className="guest-card-qr__hint">Escanee para ver su pase y confirmar</p>
				<p className="guest-card-qr__address">{address}</p>
			</li>
		))}
	</ul>
);

/**
 * Personal QR of every guest, to cut out and glue to their printed invitation. Like the door
 * list, it keeps a copy outside the modal that only the printer sees, so it flows across pages.
 */
const GuestCardQrPrint: React.FC<GuestCardQrPrintProps> = ({ guests, inviteBaseUrl, onClose }) => {
	const cards = useMemo(() => buildCardQrSheet(guests, inviteBaseUrl), [guests, inviteBaseUrl]);

	return (
		<>
			<ModalShell
				title="QR para invitaciones impresas"
				subtitle="Cada código es de un solo invitado: abre su pase, sirve para confirmar y, si su evento registra la entrada con QR, también para entrar."
				size="lg"
				onClose={onClose}
				footer={
					<>
						<button type="button" className="btn-secondary" onClick={onClose}>
							Cerrar
						</button>
						<button
							type="button"
							className="btn-primary"
							onClick={() => window.print()}
							disabled={cards.length === 0}
						>
							Imprimir
						</button>
					</>
				}
			>
				<div className="dashboard-modal__content">
					{cards.length === 0 ? (
						<p>Aún no hay invitados en la lista.</p>
					) : (
						<>
							<p>
								Imprima al 100 % de tamaño, recorte por la línea punteada y pegue
								cada código en la tarjeta de la persona que nombra. Si elimina a un
								invitado, su código deja de funcionar.
							</p>
							<CardQrSheet
								cards={cards}
								className="guest-card-qr guest-card-qr--preview"
							/>
						</>
					)}
				</div>
			</ModalShell>
			{cards.length > 0 &&
				createPortal(
					<CardQrSheet
						cards={cards}
						className="guest-card-qr guest-card-qr--paper"
						ariaHidden
					/>,
					document.body,
				)}
		</>
	);
};

export default GuestCardQrPrint;

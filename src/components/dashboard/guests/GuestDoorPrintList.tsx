import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ModalShell from '@/components/dashboard/ModalShell';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import {
	buildDoorPrintList,
	type DoorPrintList,
} from '@/components/dashboard/guests/door-print-list';

interface GuestDoorPrintListProps {
	guests: readonly DashboardGuestItem[];
	eventTitle?: string;
	onClose: () => void;
}

interface DoorPrintSheetProps {
	list: DoorPrintList;
	eventTitle?: string;
	printedOn: string;
	className: string;
	ariaHidden?: boolean;
}

const DoorPrintSheet: React.FC<DoorPrintSheetProps> = ({
	list,
	eventTitle,
	printedOn,
	className,
	ariaHidden,
}) => (
	<section className={className} aria-label="Lista para la entrada" aria-hidden={ariaHidden}>
		<header className="guest-door-print__header">
			<p className="guest-door-print__eyebrow">Lista para la entrada</p>
			{eventTitle && <p className="guest-door-print__title">{eventTitle}</p>}
			<p className="guest-door-print__hint">
				Marque la casilla cuando llegue cada invitación. Impresa el {printedOn}.
			</p>
		</header>
		{list.rows.length === 0 ? (
			<p className="guest-door-print__empty">Aún no hay invitados en la lista.</p>
		) : (
			<table className="guest-door-print__table">
				<thead>
					<tr>
						<th scope="col" className="guest-door-print__check-col">
							<span className="sr-only">Llegó</span>
						</th>
						<th scope="col">Nombre</th>
						<th scope="col">Personas del pase</th>
						<th scope="col">Respuesta</th>
					</tr>
				</thead>
				<tbody>
					{list.rows.map((row) => (
						<tr key={row.inviteId}>
							<td className="guest-door-print__check-col">
								<span className="guest-door-print__box" aria-hidden="true" />
							</td>
							<td>{row.fullName}</td>
							<td className="guest-door-print__num">{row.passPeople}</td>
							<td>{row.answer}</td>
						</tr>
					))}
				</tbody>
			</table>
		)}
		<footer className="guest-door-print__footer">
			<span>Invitaciones: {list.rows.length}</span>
			<span>Personas esperadas: {list.expectedPeople}</span>
		</footer>
	</section>
);

/**
 * Paper backup for the entrance: when the door phone has no signal, whoever receives the guests
 * checks names on this list. A preview in the modal, and a copy outside the modal that only the
 * printer sees, so long lists flow across pages.
 */
const GuestDoorPrintList: React.FC<GuestDoorPrintListProps> = ({ guests, eventTitle, onClose }) => {
	const list = useMemo(() => buildDoorPrintList(guests), [guests]);
	const printedOn = useMemo(
		() =>
			new Date().toLocaleDateString('es-MX', {
				day: 'numeric',
				month: 'long',
				year: 'numeric',
			}),
		[],
	);

	return (
		<>
			<ModalShell
				title="Lista para la entrada"
				subtitle="Por si el celular de la entrada se queda sin señal. No incluye teléfonos ni correos."
				size="lg"
				className="guest-door-print-modal"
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
							disabled={list.rows.length === 0}
						>
							Imprimir
						</button>
					</>
				}
			>
				<div className="dashboard-modal__content">
					<DoorPrintSheet
						list={list}
						eventTitle={eventTitle}
						printedOn={printedOn}
						className="guest-door-print guest-door-print--preview"
					/>
				</div>
			</ModalShell>
			{typeof document !== 'undefined' &&
				createPortal(
					<DoorPrintSheet
						list={list}
						eventTitle={eventTitle}
						printedOn={printedOn}
						className="guest-door-print guest-door-print--paper"
						ariaHidden
					/>,
					document.body,
				)}
		</>
	);
};

/** The card's button: opens the list only when asked, so the card stays light. */
export const GuestDoorPrintAction: React.FC<{
	guests?: readonly DashboardGuestItem[];
	eventTitle?: string;
}> = ({ guests = [], eventTitle }) => {
	const [open, setOpen] = useState(false);
	return (
		<>
			<button
				type="button"
				className="btn-secondary btn--compact"
				onClick={() => setOpen(true)}
			>
				Imprimir lista para la entrada
			</button>
			{open && (
				<GuestDoorPrintList
					guests={guests}
					eventTitle={eventTitle}
					onClose={() => setOpen(false)}
				/>
			)}
		</>
	);
};

export default GuestDoorPrintList;

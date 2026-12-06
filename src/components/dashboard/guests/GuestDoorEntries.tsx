import React, { useCallback, useEffect, useState } from 'react';
import { guestsApi } from '@/lib/dashboard/guests-api';
import type { DashboardGuestItem } from '@/interfaces/dashboard/guest.interface';
import type { DoorCheckInEntry } from '@/lib/door/door.types';
import { formatCheckInLabel } from '@/components/dashboard/guests/guest-presenter';

interface GuestDoorEntriesProps {
	item: DashboardGuestItem;
	/** The pass count after a void, so the list and totals follow without a reload. */
	onCheckInsChanged: (guestId: string, checkedInCount: number) => void;
}

const entryTimeFormat = new Intl.DateTimeFormat('es-MX', {
	day: 'numeric',
	month: 'short',
	hour: '2-digit',
	minute: '2-digit',
});

function formatEntryTime(iso: string): string {
	const time = Date.parse(iso);
	return Number.isNaN(time) ? '' : entryTimeFormat.format(time);
}

function peopleLabel(people: number): string {
	return people === 1 ? '1 persona' : `${people} personas`;
}

/**
 * Door entries of one pass, with «Quitar entrada» for each. A void gives the places back, so the
 * pass reads green at the door again. Shown only once someone came in, or right after a void.
 */
const GuestDoorEntries: React.FC<GuestDoorEntriesProps> = ({ item, onCheckInsChanged }) => {
	const checkedIn = item.checkedInCount ?? 0;
	const [entries, setEntries] = useState<DoorCheckInEntry[] | null>(null);
	const [confirmingId, setConfirmingId] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			const result = await guestsApi.listCheckIns(item.guestId);
			setEntries(result.entries);
			setError(null);
		} catch {
			setError('No se pudieron cargar las entradas. Intente de nuevo.');
		}
	}, [item.guestId]);

	useEffect(() => {
		if (checkedIn > 0) void load();
	}, [checkedIn, load]);

	const confirmVoid = async (entry: DoorCheckInEntry) => {
		setBusy(true);
		setError(null);
		try {
			const result = await guestsApi.voidCheckIn(item.guestId, entry.checkInId);
			const count = 'checkedInCount' in result ? result.checkedInCount : checkedIn;
			setConfirmingId(null);
			setNotice(
				`Entrada quitada. Ahora entraron ${count} de ${item.maxAllowedAttendees}; el pase puede volver a entrar.`,
			);
			onCheckInsChanged(item.guestId, count);
			await load();
		} catch {
			setError('No se pudo quitar la entrada. Intente de nuevo.');
		} finally {
			setBusy(false);
		}
	};

	if (checkedIn === 0 && !notice) return null;

	const active = (entries ?? []).filter((entry) => !entry.voidedAt);

	return (
		<section className="guest-door-entries" aria-label="Entrada al evento">
			<h3 className="guest-door-entries__title">
				{formatCheckInLabel(checkedIn, item.maxAllowedAttendees)}
			</h3>
			{notice && (
				<p className="guest-door-entries__notice" role="status">
					{notice}
				</p>
			)}
			{error && (
				<p className="guest-door-entries__error" role="alert">
					{error}
				</p>
			)}
			{entries === null && checkedIn > 0 && !error && (
				<p className="guest-door-entries__hint">Cargando entradas…</p>
			)}
			{active.length > 0 && (
				<ul className="guest-door-entries__list">
					{active.map((entry) => (
						<li key={entry.checkInId} className="guest-door-entries__item">
							<span className="guest-door-entries__entry">
								{peopleLabel(entry.people)} · {formatEntryTime(entry.createdAt)}
							</span>
							{confirmingId === entry.checkInId ? (
								<span className="guest-door-entries__confirm">
									<span className="guest-door-entries__question">
										¿Quitar esta entrada? El pase podrá volver a entrar.
									</span>
									<span className="guest-door-entries__actions">
										<button
											type="button"
											className="btn-secondary btn--compact"
											disabled={busy}
											onClick={() => setConfirmingId(null)}
										>
											Cancelar
										</button>
										<button
											type="button"
											className="btn-primary btn--compact"
											disabled={busy}
											onClick={() => {
												void confirmVoid(entry);
											}}
										>
											{busy ? 'Quitando…' : 'Sí, quitar'}
										</button>
									</span>
								</span>
							) : (
								<button
									type="button"
									className="guest-door-entries__remove"
									disabled={busy}
									aria-label={`Quitar entrada de ${peopleLabel(entry.people)}`}
									onClick={() => {
										setNotice(null);
										setConfirmingId(entry.checkInId);
									}}
								>
									Quitar entrada
								</button>
							)}
						</li>
					))}
				</ul>
			)}
		</section>
	);
};

export default GuestDoorEntries;

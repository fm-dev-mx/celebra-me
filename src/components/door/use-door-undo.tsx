import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { DoorGuest } from '@/components/door/door-client';

/** This phone may take back its last entry for this long (the server allows a little more). */
const UNDO_WINDOW_MS = 2 * 60 * 1000;
const MAX_DOTS = 12;

/** The last entry this phone recorded, while it can still be undone. */
interface LastEntry {
	checkInId: string;
	inviteId: string;
	fullName: string;
	people: number;
	expiresAt: number;
}

/** The amber screen after an undo, whatever its result. */
interface UndoOutcome {
	tone: 'warn';
	verb: string;
	title: string;
	detail: string;
	places?: { total: number; filled: number };
}

type Post = (url: string, init: RequestInit) => Promise<{ status: number; body: unknown }>;

interface UndoOptions {
	post: Post;
	show: (outcome: UndoOutcome) => void;
	/** The door link was rotated or switched off. */
	onExpiredLink: () => void;
	/** The pass after the undo, so the list shows the places back at once. */
	onGuestUpdate: (inviteId: string, changes: Partial<DoorGuest>) => void;
}

function UndoBar({ entry, busy, onUndo }: { entry: LastEntry; busy: boolean; onUndo: () => void }) {
	return (
		<div className="door-undo">
			<span className="door-undo__text">
				Entró {entry.fullName} ({entry.people})
			</span>
			<button type="button" className="door-undo__button" disabled={busy} onClick={onUndo}>
				{busy ? 'Deshaciendo…' : 'Deshacer'}
			</button>
		</div>
	);
}

function people(count: number): string {
	return `${count} ${count === 1 ? 'persona' : 'personas'}`;
}

/**
 * «Deshacer» for the last entry recorded on this phone, for 2 minutes: a mistaken tap at the door
 * is fixed on the spot. Older entries are the host's to take back from the panel.
 */
export function useDoorUndo({ post, show, onExpiredLink, onGuestUpdate }: UndoOptions): {
	remember: (entry: Omit<LastEntry, 'expiresAt'> | null) => void;
	undoBusy: boolean;
	undoBar: ReactNode;
} {
	const [lastEntry, setLastEntry] = useState<LastEntry | null>(null);
	const [undoBusy, setUndoBusy] = useState(false);

	// «Deshacer» goes away once its 2 minutes are over.
	useEffect(() => {
		if (!lastEntry) return;
		const handle = window.setTimeout(
			() => setLastEntry(null),
			Math.max(0, lastEntry.expiresAt - Date.now()),
		);
		return () => window.clearTimeout(handle);
	}, [lastEntry]);

	const remember = useCallback((entry: Omit<LastEntry, 'expiresAt'> | null) => {
		setLastEntry(entry ? { ...entry, expiresAt: Date.now() + UNDO_WINDOW_MS } : null);
	}, []);

	const undo = async (entry: LastEntry) => {
		if (undoBusy) return;
		setUndoBusy(true);
		const { status, body } = await post('/api/puerta/undo', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ checkInId: entry.checkInId }),
		});
		setUndoBusy(false);
		if (status === 401) return onExpiredLink();
		if (status === 409 || status === 404) {
			setLastEntry(null);
			return show({
				tone: 'warn',
				verb: 'Ya no se puede deshacer',
				title: entry.fullName,
				detail: 'Pasaron más de 2 minutos. La familia anfitriona puede quitarla desde su panel.',
			});
		}
		const result =
			body && typeof body === 'object' && 'data' in body
				? (body as { data: unknown }).data
				: body;
		const reply = (result ?? null) as ({ status?: string } & Partial<DoorGuest>) | null;
		if (status !== 200 || !reply || !['ok', 'already_voided'].includes(reply.status ?? '')) {
			// Kept: with signal back, the same entry can still be undone.
			return show({
				tone: 'warn',
				verb: 'No se pudo deshacer',
				title: entry.fullName,
				detail: 'Revise la señal e intente otra vez.',
			});
		}
		setLastEntry(null);
		const checkedIn = reply.checkedInCount ?? 0;
		const max = reply.maxAllowedAttendees ?? 0;
		onGuestUpdate(entry.inviteId, {
			checkedInCount: checkedIn,
			firstCheckedInAt: reply.firstCheckedInAt ?? null,
			lastCheckedInAt: reply.lastCheckedInAt ?? null,
		});
		return show({
			tone: 'warn',
			verb: 'Entrada deshecha',
			title: entry.fullName,
			detail: `Se quitó la entrada de ${people(entry.people)}. Ya entraron ${checkedIn} de ${max}.`,
			places: max > 0 && max <= MAX_DOTS ? { total: max, filled: checkedIn } : undefined,
		});
	};

	const undoBar = lastEntry ? (
		<UndoBar entry={lastEntry} busy={undoBusy} onUndo={() => void undo(lastEntry)} />
	) : null;

	return { remember, undoBusy, undoBar };
}

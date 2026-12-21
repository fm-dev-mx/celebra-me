import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import jsQR from 'jsqr';
import {
	DOOR_MAX_PEOPLE_PER_ENTRY,
	type DoorCheckInStatus,
	type DoorGuest,
	type DoorListFilter,
	countPassStates,
	defaultPeople,
	describeRsvp,
	filterDoorGuests,
	formatDoorTime,
	doorLookupQuery,
	passState,
	remainingPlaces,
} from '@/components/door/door-client';
import { useDoorUndo } from '@/components/door/use-door-undo';

interface DoorStats {
	expectedPeople: number;
	checkedInPeople: number;
	guests: number;
}

interface Props {
	eventTitle: string;
	/** A pass opened straight from its QR link: start on that guest. */
	initialInviteId?: string;
}

/**
 * Full-screen outcome, read at a glance from a step away: green lets people in, red stops them,
 * amber means the phone could not ask (no signal).
 */
interface Outcome {
	tone: 'go' | 'stop' | 'warn';
	verb: string;
	title: string;
	detail?: string;
	note?: string;
	/** Big number on a green screen: how many just came in. */
	people?: number;
	/** Pass places drawn as dots, filled for who already came in. */
	places?: { total: number; filled: number };
	/** A pass worth opening again from this screen, to see what the server holds now. */
	reopenInviteId?: string;
}

/** Times the camera reopens on its own after its track ends, before it asks for a tap instead. */
const CAMERA_REOPEN_LIMIT = 3;
/** How this device receives guests: reading pass QR codes, or picking names from the list. */
type Mode = 'scan' | 'list';
type View = 'loading' | Mode | 'guest' | 'outcome';

/** A green screen goes back home on its own so the queue keeps moving. */
const AUTO_NEXT_MS = 4000;
const MAX_DOTS = 12;
/** The pass just handled is read again only after it left the frame this long. */
const SAME_CODE_ABSENT_MS = 1000;
/** Decoding every frame at full size heats low-end phones: a few reads a second is plenty. */
const SCAN_INTERVAL_MS = 120;
const SCAN_MAX_WIDTH = 640;
/**
 * A mouse and no touch screen means a computer: its webcam faces the person at the keyboard, not
 * the pass, so the door starts on the guest list and the camera opens only when asked.
 */
const DESK_QUERY = '(hover: hover) and (pointer: fine)';
/**
 * On weak mobile data a request can hang for minutes with the button stuck on «Registrando…».
 * Past this the door gives up and says so in amber.
 */
const REQUEST_TIMEOUT_MS = 12000;
/** The mode picked on this device, so a door that works without QR codes stays on the list. */
const MODE_STORAGE_KEY = 'cm-door-mode';

type Device = 'unknown' | 'phone' | 'desk';

const FILTERS: { value: DoorListFilter; label: string }[] = [
	{ value: 'pending', label: 'Pendientes' },
	{ value: 'partial', label: 'Parcial' },
	{ value: 'complete', label: 'Completos' },
	{ value: 'all', label: 'Todos' },
];

function readStoredMode(): Mode | null {
	try {
		const value = window.localStorage.getItem(MODE_STORAGE_KEY);
		return value === 'scan' || value === 'list' ? value : null;
	} catch {
		return null;
	}
}

function storeMode(mode: Mode): void {
	try {
		window.localStorage.setItem(MODE_STORAGE_KEY, mode);
	} catch {
		// Private windows may refuse storage; the choice then lasts until the page reloads.
	}
}

async function getJson<T>(
	url: string,
	init?: RequestInit,
): Promise<{ status: number; body: T | null }> {
	const controller = new AbortController();
	const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		const response = await fetch(url, {
			credentials: 'same-origin',
			cache: 'no-store',
			...init,
			signal: controller.signal,
		});
		try {
			return { status: response.status, body: (await response.json()) as T };
		} catch (error) {
			// A page that is not JSON (a Wi-Fi sign-in page) is an answer; a body cut off on the way
			// is not: the server may have acted, so it reads as no reply at all.
			if (error instanceof SyntaxError) return { status: response.status, body: null };
			return { status: 0, body: null };
		}
	} catch {
		return { status: 0, body: null };
	} finally {
		window.clearTimeout(timer);
	}
}

/** Unwraps the `{ data }` envelope when the API uses one. */
function unwrap<T>(body: unknown): T | null {
	if (body && typeof body === 'object' && 'data' in body) return (body as { data: T }).data;
	return (body as T) ?? null;
}

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

function placesOf(guest: DoorGuest): Outcome['places'] {
	return guest.maxAllowedAttendees <= MAX_DOTS
		? { total: guest.maxAllowedAttendees, filled: guest.checkedInCount }
		: undefined;
}

function fullPassOutcome(guest: DoorGuest): Outcome {
	// No closing period: the time already ends in «p.m.».
	const since = guest.firstCheckedInAt
		? `, desde las ${formatDoorTime(guest.firstCheckedInAt)}`
		: '';
	return {
		tone: 'stop',
		verb: 'Pase completo',
		title: guest.fullName,
		detail: `Ya entraron ${guest.checkedInCount} de ${guest.maxAllowedAttendees}${since}`,
		note: 'No deje pasar sin hablar con la familia.',
		places: placesOf(guest),
	};
}

const EXPIRED_LINK: Outcome = {
	tone: 'stop',
	verb: 'Enlace vencido',
	title: 'Pida el enlace vigente',
	detail: 'La familia anfitriona creó uno nuevo o lo desactivó.',
};

const NOT_ON_LIST: Outcome = {
	tone: 'stop',
	verb: 'No está en la lista',
	title: 'Pase de otro evento',
	detail: 'Busque a la persona en la lista de invitados o hable con la familia.',
};

/** The server answered but could not tell; never a red «no» for a guest who may be valid. */
const SERVER_ERROR: Outcome = {
	tone: 'warn',
	verb: 'No se pudo confirmar',
	title: 'Intente de nuevo',
	detail: 'Inténtelo otra vez en un momento o busque el nombre en la lista impresa.',
};

/**
 * A check-in sent without a clear answer may still have been registered (the reply got lost on the
 * way back). Opening the pass again shows who already came in, so nobody is counted twice.
 */
function checkInUnsure(inviteId: string): Outcome {
	return {
		tone: 'warn',
		verb: 'No se pudo confirmar',
		title: 'Abra el pase otra vez antes de repetir',
		detail: 'Puede que sí haya quedado registrado. Sin señal, use la lista impresa.',
		reopenInviteId: inviteId,
	};
}

const OFFLINE: Outcome = {
	tone: 'warn',
	verb: 'Sin conexión',
	title: 'Use la lista impresa',
	detail: 'Palomee el nombre y anote cuántos entraron.',
};

function OutcomeScreen({
	outcome,
	onNext,
	onReopen,
	backLabel,
	extra,
}: {
	outcome: Outcome;
	onNext: () => void;
	onReopen: (inviteId: string) => void;
	backLabel: string;
	extra?: ReactNode;
}) {
	const { places } = outcome;
	return (
		<section className={`door-outcome door-outcome--${outcome.tone}`} role="alert">
			<p className="door-outcome__verb">{outcome.verb}</p>
			{outcome.people !== undefined && <p className="door-outcome__big">{outcome.people}</p>}
			<h2 className="door-outcome__title">{outcome.title}</h2>
			{outcome.detail && <p className="door-outcome__detail">{outcome.detail}</p>}
			{places && (
				<p className="door-outcome__dots" aria-hidden="true">
					{Array.from({ length: places.total }, (_, index) => (
						<span key={index} className={index < places.filled ? 'is-in' : undefined} />
					))}
				</p>
			)}
			{outcome.note && <p className="door-outcome__note">{outcome.note}</p>}
			{extra}
			{outcome.reopenInviteId && (
				<button
					type="button"
					className="door-outcome__next"
					onClick={() => onReopen(outcome.reopenInviteId ?? '')}
				>
					Abrir el pase otra vez
				</button>
			)}
			<button type="button" className="door-outcome__next" onClick={onNext}>
				{outcome.tone === 'go' ? 'Siguiente invitado' : backLabel}
			</button>
		</section>
	);
}

/** The two ways to receive guests; the choice is remembered on this device. */
function ModeSwitch({ mode, onMode }: { mode: Mode; onMode: (next: Mode) => void }) {
	return (
		<div className="door-mode" role="group" aria-label="Forma de registrar">
			<button type="button" aria-pressed={mode === 'scan'} onClick={() => onMode('scan')}>
				Escanear QR
			</button>
			<button type="button" aria-pressed={mode === 'list'} onClick={() => onMode('list')}>
				Lista de invitados
			</button>
		</div>
	);
}

interface GuestListProps {
	desk: boolean;
	/** Null while the first copy of the list is on its way. */
	guests: DoorGuest[] | null;
	offline: boolean;
	query: string;
	filter: DoorListFilter;
	onQuery: (value: string) => void;
	onFilter: (value: DoorListFilter) => void;
	onPick: (inviteId: string) => void;
	onRetry: () => void;
}

function listStatus(
	guests: DoorGuest[] | null,
	shown: number,
	offline: boolean,
	searching: boolean,
): string {
	if (offline) return 'Sin conexión. Use la lista impresa o intente de nuevo.';
	if (!guests) return 'Cargando la lista…';
	if (guests.length === 0) return 'Todavía no hay invitados en la lista.';
	if (shown === 0 && searching)
		return 'Nadie con ese nombre en este filtro. Revise «Todos» o la lista impresa.';
	if (shown === 0) return 'Ningún invitado en este filtro.';
	return plural(shown, 'invitado', 'invitados');
}

/** The whole guest list: browse it, filter it by where each pass stands, or type part of a name. */
function GuestList({
	desk,
	guests,
	offline,
	query,
	filter,
	onQuery,
	onFilter,
	onPick,
	onRetry,
}: GuestListProps) {
	const counts = useMemo(() => countPassStates(guests ?? []), [guests]);
	const shown = useMemo(
		() => filterDoorGuests(guests ?? [], query, filter),
		[guests, query, filter],
	);
	return (
		<form
			className="door-list"
			role="search"
			onSubmit={(event) => {
				event.preventDefault();
				// Enter on a keyboard opens the first guest on screen.
				if (shown[0]) onPick(shown[0].inviteId);
			}}
		>
			<label className="door-list__label" htmlFor="door-list-input">
				Buscar por nombre
			</label>
			<input
				id="door-list-input"
				className="door-list__input"
				type="text"
				inputMode="search"
				autoComplete="off"
				// Only a keyboard gets the focus: on a phone it would cover the list.
				autoFocus={desk}
				value={query}
				onChange={(event) => onQuery(event.target.value)}
				placeholder="Buscar por nombre o apellido"
			/>
			<div className="door-list__filters" role="group" aria-label="Mostrar">
				{FILTERS.map((item) => (
					<button
						key={item.value}
						type="button"
						aria-pressed={filter === item.value}
						onClick={() => onFilter(item.value)}
					>
						{item.label} {counts[item.value]}
					</button>
				))}
			</div>
			<p className="door-list__status" role="status">
				{listStatus(guests, shown.length, offline, query.trim() !== '')}
			</p>
			{offline && (
				<button type="button" className="door-list__retry" onClick={onRetry}>
					Intentar de nuevo
				</button>
			)}
			<ul className="door-list__results">
				{shown.map((item) => (
					<li key={item.inviteId}>
						<button type="button" onClick={() => onPick(item.inviteId)}>
							<span>{item.fullName}</span>
							<span className={`door-list__chip door-list__chip--${passState(item)}`}>
								{item.checkedInCount} de {item.maxAllowedAttendees}
							</span>
						</button>
					</li>
				))}
			</ul>
		</form>
	);
}

interface GuestAskProps {
	guest: DoorGuest;
	people: number;
	notice: string;
	busy: boolean;
	onPeople: (value: number) => void;
	onCheckIn: () => void;
	onCancel: () => void;
}

/** One pass, valid and with places left: how many of its people come in now. */
function GuestAsk({ guest, people, notice, busy, onPeople, onCheckIn, onCancel }: GuestAskProps) {
	const most = Math.min(remainingPlaces(guest), DOOR_MAX_PEOPLE_PER_ENTRY);
	return (
		<section className="door-ask" aria-labelledby="door-guest-name">
			<p className="door-ask__verb">Pase válido</p>
			<h2 id="door-guest-name" className="door-ask__name">
				{guest.fullName}
			</h2>
			<p className="door-ask__facts">
				Pase para {plural(guest.maxAllowedAttendees, 'persona', 'personas')} ·{' '}
				{describeRsvp(guest)}
				{guest.checkedInCount > 0 && ` · ya entraron ${guest.checkedInCount}`}
			</p>
			<div className="door-ask__stepper" role="group" aria-label="Personas que entran">
				<button
					type="button"
					onClick={() => onPeople(Math.max(1, people - 1))}
					disabled={people <= 1}
					aria-label="Una persona menos"
				>
					−
				</button>
				<output aria-live="polite">{people}</output>
				<button
					type="button"
					onClick={() => onPeople(Math.min(most, people + 1))}
					disabled={people >= most}
					aria-label="Una persona más"
				>
					+
				</button>
			</div>
			<p className="door-ask__hint">¿Cuántos entran ahora?</p>
			{notice && (
				<p className="door-ask__notice" role="status">
					{notice}
				</p>
			)}
			<button type="button" className="door-ask__go" onClick={onCheckIn} disabled={busy}>
				{busy ? 'Registrando…' : `Registrar ${plural(people, 'persona', 'personas')}`}
			</button>
			<button type="button" className="door-ask__cancel" onClick={onCancel} disabled={busy}>
				Cancelar
			</button>
		</section>
	);
}

export default function DoorApp({ eventTitle, initialInviteId }: Props) {
	const [stats, setStats] = useState<DoorStats | null>(null);
	const [view, setView] = useState<View>(initialInviteId ? 'loading' : 'scan');
	const [guest, setGuest] = useState<DoorGuest | null>(null);
	const [people, setPeople] = useState(1);
	const [outcome, setOutcome] = useState<Outcome | null>(null);
	const [guestNotice, setGuestNotice] = useState('');
	const [busy, setBusy] = useState(false);
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<DoorListFilter>('all');
	const [guests, setGuests] = useState<DoorGuest[] | null>(null);
	const [listOffline, setListOffline] = useState(false);
	const [listTry, setListTry] = useState(0);
	const [cameraError, setCameraError] = useState(false);
	const [cameraTry, setCameraTry] = useState(0);
	/** Read after mount: the server cannot know, and guessing would open a webcam by mistake. */
	const [device, setDevice] = useState<Device>('unknown');
	/** Phones start on the camera and computers on the list until someone picks otherwise. */
	const [mode, setMode] = useState<Mode>('scan');
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const frameRef = useRef<number>(0);
	/** The camera is released while the page is hidden (screen locked, another app in front). */
	const [visible, setVisible] = useState(true);
	/** Reopens since the last tap or return to the page; stops a camera another app holds. */
	const cameraReopensRef = useRef(0);
	/** Synchronous guard: a double tap must not send two check-ins. */
	const inFlightRef = useRef(false);
	/** Last code handled; ignored while it stays in front of the lens. */
	const lastCodeRef = useRef<{ data: string; absentSince: number | null } | null>(null);

	const loadStats = useCallback(async () => {
		const { status, body } = await getJson<unknown>('/api/puerta/stats');
		if (status === 200) setStats(unwrap<{ stats: DoorStats }>(body)?.stats ?? null);
	}, []);

	const show = useCallback((next: Outcome) => {
		setOutcome(next);
		setView('outcome');
	}, []);

	const { remember, undoBusy, undoBar } = useDoorUndo({
		post: getJson,
		show,
		onExpiredLink: () => show(EXPIRED_LINK),
		onGuestUpdate: (inviteId, changes) =>
			setGuests(
				(list) =>
					list?.map((item) =>
						item.inviteId === inviteId ? { ...item, ...changes } : item,
					) ?? list,
			),
	});

	const desk = device === 'desk';

	const goHome = useCallback(() => {
		setGuest(null);
		setOutcome(null);
		setGuestNotice('');
		// The next guest in line starts with an empty box, not the last name typed.
		setQuery('');
		setView(mode);
		void loadStats();
	}, [mode, loadStats]);

	const chooseMode = useCallback((next: Mode) => {
		storeMode(next);
		setMode(next);
		setView(next);
	}, []);

	useEffect(() => {
		const isDesk = window.matchMedia(DESK_QUERY).matches;
		const start = readStoredMode() ?? (isDesk ? 'list' : 'scan');
		setDevice(isDesk ? 'desk' : 'phone');
		setMode(start);
		setView((current) => (current === 'scan' ? start : current));
	}, []);

	const openGuest = useCallback(
		async (lookupQuery: string) => {
			setView('loading');
			const { status, body } = await getJson<unknown>(`/api/puerta/guest?${lookupQuery}`);
			if (status === 401) return show(EXPIRED_LINK);
			if (status === 0) return show(OFFLINE);
			if (status === 404) return show(NOT_ON_LIST);
			if (status !== 200) return show(SERVER_ERROR);
			const found = unwrap<{ guest: DoorGuest }>(body)?.guest ?? null;
			// A 200 without a guest (a venue Wi-Fi sign-in page) says nothing about the list.
			if (!found) return show(SERVER_ERROR);
			if (remainingPlaces(found) === 0) return show(fullPassOutcome(found));
			setGuest(found);
			setPeople(defaultPeople(found));
			setGuestNotice('');
			setView('guest');
		},
		[show],
	);

	const openInvite = useCallback(
		(inviteId: string) => openGuest(`inviteId=${encodeURIComponent(inviteId)}`),
		[openGuest],
	);

	const stopCamera = useCallback(() => {
		cancelAnimationFrame(frameRef.current);
		streamRef.current?.getTracks().forEach((track) => track.stop());
		streamRef.current = null;
	}, []);

	const onCode = useCallback(
		(data: string) => {
			stopCamera();
			// A scan proves the camera works: the next lost track gets the full retry budget.
			cameraReopensRef.current = 0;
			lastCodeRef.current = { data, absentSince: null };
			const lookupQuery = doorLookupQuery(data);
			if (lookupQuery) void openGuest(lookupQuery);
			else
				show({
					tone: 'stop',
					verb: 'Código no válido',
					title: 'No es un pase de esta fiesta',
					detail: 'Pida el pase de la invitación o busque a la persona en la lista.',
				});
		},
		[openGuest, show, stopCamera],
	);

	useEffect(() => {
		const sync = () => {
			const shown = document.visibilityState !== 'hidden';
			if (shown) cameraReopensRef.current = 0;
			setVisible(shown);
		};
		sync();
		document.addEventListener('visibilitychange', sync);
		return () => document.removeEventListener('visibilitychange', sync);
	}, []);

	// A door phone waits between guests: the screen must not lock under the camera. The browser
	// drops the lock whenever the page hides, so it is asked for again on every return.
	useEffect(() => {
		if (!visible || !('wakeLock' in navigator)) return;
		let released = false;
		let sentinel: WakeLockSentinel | null = null;
		const acquire = () => {
			navigator.wakeLock
				.request('screen')
				.then((lock) => {
					if (released) {
						void lock.release();
						return;
					}
					sentinel = lock;
					// The system may drop the lock (low battery) while the page stays in front.
					lock.addEventListener('release', () => {
						if (released || sentinel !== lock) return;
						sentinel = null;
						if (document.visibilityState !== 'hidden') acquire();
					});
				})
				.catch(() => {
					// Low battery mode or an old browser: the screen then follows its own timeout.
				});
		};
		acquire();
		return () => {
			released = true;
			void sentinel?.release().catch(() => undefined);
		};
	}, [visible]);

	// The camera runs only while the scan view is up and the page is in front; it opens on its own
	// and opens again when the phone comes back from a locked screen or another app.
	useEffect(() => {
		if (view !== 'scan' || device === 'unknown' || !visible) return;
		let cancelled = false;
		setCameraError(false);
		(async () => {
			try {
				const stream = await navigator.mediaDevices.getUserMedia({
					video: { facingMode: 'environment' },
					audio: false,
				});
				const video = videoRef.current;
				if (cancelled || !video) {
					stream.getTracks().forEach((track) => track.stop());
					return;
				}
				streamRef.current = stream;
				// Another app taking the camera ends the track without an error: open it again.
				for (const track of stream.getTracks()) {
					track.addEventListener('ended', () => {
						if (cancelled || streamRef.current !== stream) return;
						// A hidden page reopens it on return; here it would only fail.
						if (document.visibilityState === 'hidden') return;
						if (cameraReopensRef.current >= CAMERA_REOPEN_LIMIT) {
							stopCamera();
							setCameraError(true);
							return;
						}
						cameraReopensRef.current += 1;
						setCameraTry((value) => value + 1);
					});
				}
				video.srcObject = stream;
				await video.play();
				const canvas = document.createElement('canvas');
				const context = canvas.getContext('2d', { willReadFrequently: true });
				// A fresh camera must first see the last pass leave the frame before reading it again.
				if (lastCodeRef.current) lastCodeRef.current.absentSince = null;
				let lastRead = 0;
				const tick = (now: number) => {
					if (!streamRef.current || !context) return;
					if (
						now - lastRead >= SCAN_INTERVAL_MS &&
						video.readyState === video.HAVE_ENOUGH_DATA
					) {
						lastRead = now;
						const scale = Math.min(1, SCAN_MAX_WIDTH / video.videoWidth);
						canvas.width = Math.round(video.videoWidth * scale);
						canvas.height = Math.round(video.videoHeight * scale);
						context.drawImage(video, 0, 0, canvas.width, canvas.height);
						const image = context.getImageData(0, 0, canvas.width, canvas.height);
						const data =
							jsQR(image.data, image.width, image.height, {
								inversionAttempts: 'dontInvert',
							})?.data ?? '';
						const last = lastCodeRef.current;
						if (last && data === last.data) {
							last.absentSince = null;
						} else if (data) {
							return onCode(data);
						} else if (last) {
							last.absentSince ??= now;
							if (now - last.absentSince >= SAME_CODE_ABSENT_MS)
								lastCodeRef.current = null;
						}
					}
					frameRef.current = requestAnimationFrame(tick);
				};
				frameRef.current = requestAnimationFrame(tick);
			} catch {
				if (!cancelled) setCameraError(true);
			}
		})();
		return () => {
			cancelled = true;
			stopCamera();
		};
	}, [view, device, visible, cameraTry, onCode, stopCamera]);

	useEffect(() => {
		void loadStats();
		if (initialInviteId) void openInvite(initialInviteId);
	}, [initialInviteId, loadStats, openInvite]);

	useEffect(() => {
		if (view !== 'outcome' || outcome?.tone !== 'go' || undoBusy) return;
		const handle = window.setTimeout(goHome, AUTO_NEXT_MS);
		return () => window.clearTimeout(handle);
	}, [view, outcome, goHome, undoBusy]);

	// The list is read again each time it comes up, so it shows who came in at any door phone.
	useEffect(() => {
		if (view !== 'list') return;
		let stale = false;
		(async () => {
			const { status, body } = await getJson<unknown>('/api/puerta/guests');
			if (stale) return;
			if (status === 401) return show(EXPIRED_LINK);
			const found = unwrap<{ guests: DoorGuest[] }>(body)?.guests;
			if (status !== 200 || !found) return setListOffline(true);
			setListOffline(false);
			setGuests(found);
		})();
		return () => {
			stale = true;
		};
	}, [view, listTry, show]);

	const checkIn = async () => {
		if (!guest || people < 1 || inFlightRef.current) return;
		inFlightRef.current = true;
		setBusy(true);
		const { status, body } = await getJson<unknown>('/api/puerta/check-in', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ inviteId: guest.inviteId, people }),
		});
		inFlightRef.current = false;
		setBusy(false);
		if (status === 401) return show(EXPIRED_LINK);
		if (status === 404) return show(NOT_ON_LIST);
		// Never sent, lost on the way back or failed after the write: the pass tells which.
		if (status === 0 || status >= 500) return show(checkInUnsure(guest.inviteId));
		const result = unwrap<{ status: DoorCheckInStatus } & Partial<DoorGuest>>(body);
		const answered = ['ok', 'full', 'over_capacity'].includes(result?.status ?? '');
		if (status !== 200 || !result || !answered) return show(SERVER_ERROR);
		const updated = { ...guest, ...result } as DoorGuest;
		// The list shows the new count at once, before its next read comes back.
		setGuests(
			(list) =>
				list?.map((item) => (item.inviteId === updated.inviteId ? updated : item)) ?? list,
		);
		if (result.status === 'ok') {
			const checkInId = (result as { checkInId?: string | null }).checkInId;
			remember(
				checkInId
					? { checkInId, inviteId: updated.inviteId, fullName: updated.fullName, people }
					: null,
			);
			const left = remainingPlaces(updated);
			return show({
				tone: 'go',
				verb: 'Adelante',
				title: updated.fullName,
				people,
				detail:
					left === 0
						? 'Ya entraron todos los de este pase.'
						: `${left === 1 ? 'Queda' : 'Quedan'} ${plural(left, 'lugar', 'lugares')} en este pase.`,
				places: placesOf(updated),
			});
		}
		if (result.status === 'full') return show(fullPassOutcome(updated));
		if (result.status === 'over_capacity') {
			setGuest(updated);
			setPeople(defaultPeople(updated));
			setGuestNotice(
				`Solo ${remainingPlaces(updated) === 1 ? 'queda' : 'quedan'} ${plural(remainingPlaces(updated), 'lugar', 'lugares')}.`,
			);
		}
	};

	const progress =
		stats && stats.expectedPeople > 0
			? Math.min(100, Math.round((stats.checkedInPeople / stats.expectedPeople) * 100))
			: 0;

	const topBar = (
		<header className="door-top">
			<span className="door-top__event">{eventTitle}</span>
			{stats && (
				<span className="door-top__count" aria-live="polite">
					<strong>{stats.checkedInPeople}</strong> de {stats.expectedPeople} adentro
				</span>
			)}
			<progress className="door-top__meter" max={100} value={progress} aria-hidden="true" />
		</header>
	);

	if (view === 'outcome' && outcome) {
		return (
			<div className="door-app">
				<OutcomeScreen
					outcome={outcome}
					onNext={goHome}
					onReopen={(inviteId) => void openInvite(inviteId)}
					backLabel={mode === 'list' ? 'Volver a la lista' : 'Volver a la cámara'}
					extra={outcome.tone === 'go' ? undoBar : null}
				/>
			</div>
		);
	}

	if (view === 'guest' && guest) {
		return (
			<div className="door-app">
				<GuestAsk
					guest={guest}
					people={people}
					notice={guestNotice}
					busy={busy}
					onPeople={setPeople}
					onCheckIn={checkIn}
					onCancel={goHome}
				/>
			</div>
		);
	}

	if (view === 'list') {
		return (
			<div className="door-app">
				{topBar}
				{undoBar}
				<ModeSwitch mode="list" onMode={chooseMode} />
				<GuestList
					desk={desk}
					guests={guests}
					offline={listOffline}
					query={query}
					filter={filter}
					onQuery={setQuery}
					onFilter={setFilter}
					onPick={(inviteId) => void openInvite(inviteId)}
					onRetry={() => setListTry((value) => value + 1)}
				/>
			</div>
		);
	}

	return (
		<div className="door-app">
			{topBar}
			{undoBar}
			{device !== 'unknown' && view === 'scan' && (
				<ModeSwitch mode="scan" onMode={chooseMode} />
			)}
			<section className="door-scan" aria-label="Escanear pase">
				{view === 'loading' || device === 'unknown' ? (
					<p className="door-scan__status">
						{view === 'loading' ? 'Buscando el pase…' : 'Preparando…'}
					</p>
				) : cameraError ? (
					<div className="door-scan__error">
						<p>No se pudo abrir la cámara.</p>
						<p>Permita la cámara en el navegador o use la lista de invitados.</p>
						<button
							type="button"
							onClick={() => {
								cameraReopensRef.current = 0;
								setCameraTry((value) => value + 1);
							}}
						>
							Intentar de nuevo
						</button>
					</div>
				) : (
					<>
						<video ref={videoRef} className="door-scan__video" playsInline muted />
						<span className="door-scan__frame" aria-hidden="true" />
						<p className="door-scan__hint">
							{desk ? 'Muestre el QR del pase a la cámara' : 'Apunte al QR del pase'}
						</p>
					</>
				)}
			</section>
		</div>
	);
}

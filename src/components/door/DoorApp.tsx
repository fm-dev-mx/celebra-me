import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
	type DoorCheckInStatus,
	type DoorGuest,
	defaultPeople,
	describeRsvp,
	formatDoorTime,
	parseDoorQrPayload,
	remainingPlaces,
} from '@/components/door/door-client';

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
}

type View = 'loading' | 'scan' | 'search' | 'guest' | 'outcome';

/** A green screen goes back to the camera on its own so the queue keeps moving. */
const AUTO_NEXT_MS = 4000;
const MAX_DOTS = 12;
/** The pass just handled is read again only after it left the frame this long. */
const SAME_CODE_ABSENT_MS = 1000;
/** Decoding every frame at full size heats low-end phones: a few reads a second is plenty. */
const SCAN_INTERVAL_MS = 120;
const SCAN_MAX_WIDTH = 640;
/**
 * A mouse and no touch screen means a computer: its webcam faces the person at the keyboard, not
 * the pass, so the door starts on the name search and the camera opens only when asked.
 */
const DESK_QUERY = '(hover: hover) and (pointer: fine)';

type Device = 'unknown' | 'phone' | 'desk';

async function getJson<T>(
	url: string,
	init?: RequestInit,
): Promise<{ status: number; body: T | null }> {
	try {
		const response = await fetch(url, {
			credentials: 'same-origin',
			cache: 'no-store',
			...init,
		});
		const body = (await response.json().catch(() => null)) as T | null;
		return { status: response.status, body };
	} catch {
		return { status: 0, body: null };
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
	detail: 'Busque a la persona por nombre o hable con la familia.',
};

/** The server answered but could not tell; never a red «no» for a guest who may be valid. */
const SERVER_ERROR: Outcome = {
	tone: 'warn',
	verb: 'No se pudo confirmar',
	title: 'Intente de nuevo',
	detail: 'Escanee el pase otra vez en un momento o busque el nombre en la lista impresa.',
};

const OFFLINE: Outcome = {
	tone: 'warn',
	verb: 'Sin conexión',
	title: 'Use la lista impresa',
	detail: 'Palomee el nombre y anote cuántos entraron.',
};

function OutcomeScreen({
	outcome,
	onNext,
	backLabel,
}: {
	outcome: Outcome;
	onNext: () => void;
	backLabel: string;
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
			<button type="button" className="door-outcome__next" onClick={onNext}>
				{outcome.tone === 'go' ? 'Siguiente invitado' : backLabel}
			</button>
		</section>
	);
}

interface SearchPanelProps {
	desk: boolean;
	query: string;
	results: DoorGuest[];
	/** The list belongs to the text in the box (debounce and fetch done). */
	fresh: boolean;
	onQuery: (value: string) => void;
	onPick: (inviteId: string) => void;
	onCamera: () => void;
}

/** Name search: the fallback on a phone and the home screen on a computer. */
function SearchPanel({ desk, query, results, fresh, onQuery, onPick, onCamera }: SearchPanelProps) {
	return (
		<form
			className={`door-search${desk ? ' door-search--desk' : ''}`}
			role="search"
			onSubmit={(event) => {
				event.preventDefault();
				// Enter on a keyboard opens the first match, but never one left from an older search.
				if (fresh && results[0]) onPick(results[0].inviteId);
			}}
		>
			<div className="door-search__head">
				<label className="door-search__label" htmlFor="door-search-input">
					Buscar por nombre
				</label>
				<button type="button" className="door-search__close" onClick={onCamera}>
					{desk ? 'Usar la cámara' : 'Cámara'}
				</button>
			</div>
			<input
				id="door-search-input"
				className="door-search__input"
				type="text"
				inputMode="search"
				autoComplete="off"
				autoFocus
				aria-describedby="door-search-help"
				value={query}
				onChange={(event) => onQuery(event.target.value)}
				placeholder="Ej. Hernández"
			/>
			{query.trim().length < 2 && (
				<p className="door-search__empty" id="door-search-help">
					{desk
						? 'Escriba dos letras o más del nombre o del apellido. Enter abre el primero de la lista.'
						: 'Escriba dos letras o más del nombre o del apellido.'}
				</p>
			)}
			<ul className="door-search__results">
				{results.map((item) => {
					const left = remainingPlaces(item);
					const state = left === 0 ? 'full' : item.checkedInCount > 0 ? 'part' : 'none';
					return (
						<li key={item.inviteId}>
							<button type="button" onClick={() => onPick(item.inviteId)}>
								<span className="door-search__name">{item.fullName}</span>
								<span className={`door-search__chip door-search__chip--${state}`}>
									{item.checkedInCount} de {item.maxAllowedAttendees}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
			<p className="door-search__empty" role="status">
				{fresh && query.trim().length >= 2
					? results.length === 0
						? 'Sin resultados. Revise la lista impresa.'
						: plural(results.length, 'resultado', 'resultados')
					: ''}
			</p>
		</form>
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
	const [results, setResults] = useState<{ query: string; guests: DoorGuest[] }>({
		query: '',
		guests: [],
	});
	const [cameraError, setCameraError] = useState(false);
	const [cameraTry, setCameraTry] = useState(0);
	/** Read after mount: the server cannot know, and guessing would open a webcam by mistake. */
	const [device, setDevice] = useState<Device>('unknown');
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const frameRef = useRef<number>(0);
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

	const desk = device === 'desk';
	const home: View = desk ? 'search' : 'scan';

	const goHome = useCallback(() => {
		setGuest(null);
		setOutcome(null);
		setGuestNotice('');
		// The next guest in line starts with an empty box, not the last name typed.
		setQuery('');
		setView(home);
		void loadStats();
	}, [home, loadStats]);

	useEffect(() => {
		const isDesk = window.matchMedia(DESK_QUERY).matches;
		setDevice(isDesk ? 'desk' : 'phone');
		if (isDesk) setView((current) => (current === 'scan' ? 'search' : current));
	}, []);

	const openGuest = useCallback(
		async (inviteId: string) => {
			setView('loading');
			const { status, body } = await getJson<unknown>(
				`/api/puerta/guest?inviteId=${encodeURIComponent(inviteId)}`,
			);
			if (status === 401) return show(EXPIRED_LINK);
			if (status === 0) return show(OFFLINE);
			if (status === 404) return show(NOT_ON_LIST);
			if (status !== 200) return show(SERVER_ERROR);
			const found = unwrap<{ guest: DoorGuest }>(body)?.guest ?? null;
			if (!found) return show(NOT_ON_LIST);
			if (remainingPlaces(found) === 0) return show(fullPassOutcome(found));
			setGuest(found);
			setPeople(defaultPeople(found));
			setGuestNotice('');
			setView('guest');
		},
		[show],
	);

	const stopCamera = useCallback(() => {
		cancelAnimationFrame(frameRef.current);
		streamRef.current?.getTracks().forEach((track) => track.stop());
		streamRef.current = null;
	}, []);

	const onCode = useCallback(
		(data: string) => {
			stopCamera();
			lastCodeRef.current = { data, absentSince: null };
			const inviteId = parseDoorQrPayload(data);
			if (inviteId) void openGuest(inviteId);
			else
				show({
					tone: 'stop',
					verb: 'Código no válido',
					title: 'No es un pase de esta fiesta',
					detail: 'Pida el pase de la invitación o busque a la persona por nombre.',
				});
		},
		[openGuest, show, stopCamera],
	);

	// The camera runs only while the scan view is up; it opens on its own.
	useEffect(() => {
		if (view !== 'scan' || device === 'unknown') return;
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
	}, [view, device, cameraTry, onCode, stopCamera]);

	useEffect(() => {
		void loadStats();
		if (initialInviteId) void openGuest(initialInviteId);
	}, [initialInviteId, loadStats, openGuest]);

	useEffect(() => {
		if (view !== 'outcome' || outcome?.tone !== 'go') return;
		const handle = window.setTimeout(goHome, AUTO_NEXT_MS);
		return () => window.clearTimeout(handle);
	}, [view, outcome, goHome]);

	useEffect(() => {
		const term = query.trim();
		if (view !== 'search' || term.length < 2) {
			setResults({ query: term, guests: [] });
			return;
		}
		// A slower answer to an older query must not replace the list of the current one.
		let stale = false;
		const handle = window.setTimeout(async () => {
			const { status, body } = await getJson<unknown>(
				`/api/puerta/search?q=${encodeURIComponent(term)}`,
			);
			if (stale) return;
			setResults({
				query: term,
				guests: status === 200 ? (unwrap<{ guests: DoorGuest[] }>(body)?.guests ?? []) : [],
			});
		}, 250);
		return () => {
			stale = true;
			window.clearTimeout(handle);
		};
	}, [view, query]);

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
		if (status === 0) return show(OFFLINE);
		const result = unwrap<{ status: DoorCheckInStatus } & Partial<DoorGuest>>(body);
		if (status !== 200 || !result) return show(SERVER_ERROR);
		const updated = { ...guest, ...result } as DoorGuest;
		if (result.status === 'ok') {
			void loadStats();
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
			return;
		}
		show(NOT_ON_LIST);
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
					backLabel={desk ? 'Volver a buscar' : 'Volver a la cámara'}
				/>
			</div>
		);
	}

	if (view === 'guest' && guest) {
		const remaining = remainingPlaces(guest);
		return (
			<div className="door-app">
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
					<div
						className="door-ask__stepper"
						role="group"
						aria-label="Personas que entran"
					>
						<button
							type="button"
							onClick={() => setPeople((value) => Math.max(1, value - 1))}
							disabled={people <= 1}
							aria-label="Una persona menos"
						>
							−
						</button>
						<output aria-live="polite">{people}</output>
						<button
							type="button"
							onClick={() => setPeople((value) => Math.min(remaining, value + 1))}
							disabled={people >= remaining}
							aria-label="Una persona más"
						>
							+
						</button>
					</div>
					<p className="door-ask__hint">¿Cuántos entran ahora?</p>
					{guestNotice && (
						<p className="door-ask__notice" role="status">
							{guestNotice}
						</p>
					)}
					<button
						type="button"
						className="door-ask__go"
						onClick={checkIn}
						disabled={busy}
					>
						{busy
							? 'Registrando…'
							: `Registrar ${plural(people, 'persona', 'personas')}`}
					</button>
					<button
						type="button"
						className="door-ask__cancel"
						onClick={goHome}
						disabled={busy}
					>
						Cancelar
					</button>
				</section>
			</div>
		);
	}

	if (view === 'search') {
		return (
			<div className="door-app">
				{topBar}
				<SearchPanel
					desk={desk}
					query={query}
					results={results.guests}
					fresh={results.query === query.trim()}
					onQuery={setQuery}
					onPick={(inviteId) => void openGuest(inviteId)}
					onCamera={() => setView('scan')}
				/>
			</div>
		);
	}

	return (
		<div className="door-app">
			{topBar}
			<section className="door-scan" aria-label="Escanear pase">
				{view === 'loading' || device === 'unknown' ? (
					<p className="door-scan__status">
						{view === 'loading' ? 'Buscando el pase…' : 'Preparando…'}
					</p>
				) : cameraError ? (
					<div className="door-scan__error">
						<p>No se pudo abrir la cámara.</p>
						<p>Permita la cámara en el navegador o busque al invitado por nombre.</p>
						<button type="button" onClick={() => setCameraTry((value) => value + 1)}>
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
			<button type="button" className="door-app__search" onClick={() => setView('search')}>
				Buscar por nombre
			</button>
		</div>
	);
}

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

type Notice = { tone: 'ok' | 'error'; text: string } | null;

async function getJson<T>(
	url: string,
	init?: RequestInit,
): Promise<{ status: number; body: T | null }> {
	const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...init });
	const body = (await response.json().catch(() => null)) as T | null;
	return { status: response.status, body };
}

/** Unwraps the `{ data }` envelope when the API uses one. */
function unwrap<T>(body: unknown): T | null {
	if (body && typeof body === 'object' && 'data' in body) return (body as { data: T }).data;
	return (body as T) ?? null;
}

export default function DoorApp({ eventTitle, initialInviteId }: Props) {
	const [stats, setStats] = useState<DoorStats | null>(null);
	const [guest, setGuest] = useState<DoorGuest | null>(null);
	const [people, setPeople] = useState(1);
	const [notice, setNotice] = useState<Notice>(null);
	const [busy, setBusy] = useState(false);
	const [mode, setMode] = useState<'scan' | 'search'>('scan');
	const [query, setQuery] = useState('');
	const [results, setResults] = useState<DoorGuest[]>([]);
	const [scanning, setScanning] = useState(false);
	const [cameraError, setCameraError] = useState('');
	const videoRef = useRef<HTMLVideoElement>(null);
	const streamRef = useRef<MediaStream | null>(null);
	const frameRef = useRef<number>(0);

	const loadStats = useCallback(async () => {
		const { status, body } = await getJson<unknown>('/api/puerta/stats');
		if (status === 200) setStats(unwrap<{ stats: DoorStats }>(body)?.stats ?? null);
	}, []);

	const openGuest = useCallback(async (inviteId: string) => {
		setNotice(null);
		const { status, body } = await getJson<unknown>(
			`/api/puerta/guest?inviteId=${encodeURIComponent(inviteId)}`,
		);
		const found = status === 200 ? (unwrap<{ guest: DoorGuest }>(body)?.guest ?? null) : null;
		if (!found) {
			setGuest(null);
			setNotice({
				tone: 'error',
				text: 'Este código no pertenece a un pase de este evento.',
			});
			return;
		}
		setGuest(found);
		setPeople(defaultPeople(found));
	}, []);

	const stopCamera = useCallback(() => {
		cancelAnimationFrame(frameRef.current);
		streamRef.current?.getTracks().forEach((track) => track.stop());
		streamRef.current = null;
		setScanning(false);
	}, []);

	const startCamera = useCallback(async () => {
		setCameraError('');
		setNotice(null);
		try {
			const stream = await navigator.mediaDevices.getUserMedia({
				video: { facingMode: 'environment' },
				audio: false,
			});
			streamRef.current = stream;
			const video = videoRef.current;
			if (!video) return;
			video.srcObject = stream;
			await video.play();
			setScanning(true);
			const canvas = document.createElement('canvas');
			const context = canvas.getContext('2d', { willReadFrequently: true });
			const tick = () => {
				if (!streamRef.current || !context) return;
				if (video.readyState === video.HAVE_ENOUGH_DATA) {
					canvas.width = video.videoWidth;
					canvas.height = video.videoHeight;
					context.drawImage(video, 0, 0, canvas.width, canvas.height);
					const image = context.getImageData(0, 0, canvas.width, canvas.height);
					const code = jsQR(image.data, image.width, image.height, {
						inversionAttempts: 'dontInvert',
					});
					if (code?.data) {
						const inviteId = parseDoorQrPayload(code.data);
						stopCamera();
						if (inviteId) void openGuest(inviteId);
						else
							setNotice({
								tone: 'error',
								text: 'Ese código no es un pase de esta fiesta.',
							});
						return;
					}
				}
				frameRef.current = requestAnimationFrame(tick);
			};
			frameRef.current = requestAnimationFrame(tick);
		} catch {
			stopCamera();
			setCameraError(
				'No se pudo abrir la cámara. Permita el acceso a la cámara o busque al invitado por nombre.',
			);
		}
	}, [openGuest, stopCamera]);

	useEffect(() => {
		void loadStats();
		if (initialInviteId) void openGuest(initialInviteId);
		return () => stopCamera();
	}, [initialInviteId, loadStats, openGuest, stopCamera]);

	useEffect(() => {
		if (mode !== 'search' || query.trim().length < 2) {
			setResults([]);
			return;
		}
		const handle = window.setTimeout(async () => {
			const { status, body } = await getJson<unknown>(
				`/api/puerta/search?q=${encodeURIComponent(query.trim())}`,
			);
			if (status === 200) {
				setResults(unwrap<{ guests: DoorGuest[] }>(body)?.guests ?? []);
			}
		}, 250);
		return () => window.clearTimeout(handle);
	}, [mode, query]);

	const checkIn = async () => {
		if (!guest || people < 1) return;
		setBusy(true);
		const { status, body } = await getJson<unknown>('/api/puerta/check-in', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ inviteId: guest.inviteId, people }),
		});
		setBusy(false);
		const result = unwrap<{ status: DoorCheckInStatus } & Partial<DoorGuest>>(body);
		if (status === 401) {
			setNotice({
				tone: 'error',
				text: 'El enlace de la entrada ya no es válido. Pida el enlace vigente.',
			});
			return;
		}
		if (status === 404) {
			setNotice({ tone: 'error', text: 'Este pase no está en la lista del evento.' });
			return;
		}
		if (status !== 200 || !result) {
			setNotice({
				tone: 'error',
				text: 'No se pudo registrar (sin conexión). Anote el nombre en papel y siga.',
			});
			return;
		}
		const updated = { ...guest, ...result } as DoorGuest;
		if (result.status === 'ok') {
			setNotice({
				tone: 'ok',
				text: `Entrada registrada: ${people} ${people === 1 ? 'persona' : 'personas'} de ${guest.fullName}.`,
			});
			setGuest(null);
			void loadStats();
			return;
		}
		setGuest(updated);
		setPeople(defaultPeople(updated));
		if (result.status === 'full') {
			setNotice({
				tone: 'error',
				text: `Pase completo: ya entraron ${updated.checkedInCount} de ${updated.maxAllowedAttendees} (desde las ${formatDoorTime(updated.firstCheckedInAt)}).`,
			});
		} else if (result.status === 'over_capacity') {
			setNotice({
				tone: 'error',
				text: `Solo quedan ${remainingPlaces(updated)} lugares en este pase.`,
			});
		} else {
			setNotice({ tone: 'error', text: 'Este pase no está en la lista del evento.' });
		}
	};

	const remaining = guest ? remainingPlaces(guest) : 0;

	return (
		<div className="door-app">
			<header className="door-app__header">
				<p className="door-app__eyebrow">Entrada</p>
				<h1 className="door-app__title">{eventTitle}</h1>
				{stats && (
					<p className="door-app__stats" aria-live="polite">
						Han entrado <strong>{stats.checkedInPeople}</strong> de{' '}
						<strong>{stats.expectedPeople}</strong> confirmados
					</p>
				)}
			</header>

			{notice && (
				<p className={`door-app__notice door-app__notice--${notice.tone}`} role="status">
					{notice.text}
				</p>
			)}

			{guest ? (
				<section className="door-guest" aria-labelledby="door-guest-name">
					<h2 id="door-guest-name" className="door-guest__name">
						{guest.fullName}
					</h2>
					<dl className="door-guest__facts">
						<div>
							<dt>Pase para</dt>
							<dd>
								{guest.maxAllowedAttendees}{' '}
								{guest.maxAllowedAttendees === 1 ? 'persona' : 'personas'}
							</dd>
						</div>
						<div>
							<dt>Respuesta</dt>
							<dd>{describeRsvp(guest)}</dd>
						</div>
						<div>
							<dt>Ya entraron</dt>
							<dd>
								{guest.checkedInCount}
								{guest.firstCheckedInAt
									? ` (desde las ${formatDoorTime(guest.firstCheckedInAt)})`
									: ''}
							</dd>
						</div>
					</dl>
					{remaining > 0 ? (
						<>
							<div
								className="door-guest__stepper"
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
									onClick={() =>
										setPeople((value) => Math.min(remaining, value + 1))
									}
									disabled={people >= remaining}
									aria-label="Una persona más"
								>
									+
								</button>
							</div>
							<button
								type="button"
								className="door-app__primary"
								onClick={checkIn}
								disabled={busy}
							>
								{busy ? 'Registrando…' : `Registrar entrada de ${people}`}
							</button>
						</>
					) : (
						<p className="door-app__notice door-app__notice--error">
							Pase completo: no quedan lugares.
						</p>
					)}
					<button
						type="button"
						className="door-app__secondary"
						onClick={() => setGuest(null)}
					>
						Volver
					</button>
				</section>
			) : (
				<>
					<div className="door-app__tabs" role="tablist">
						<button
							type="button"
							role="tab"
							aria-selected={mode === 'scan'}
							onClick={() => setMode('scan')}
						>
							Escanear QR
						</button>
						<button
							type="button"
							role="tab"
							aria-selected={mode === 'search'}
							onClick={() => {
								stopCamera();
								setMode('search');
							}}
						>
							Buscar por nombre
						</button>
					</div>
					{mode === 'scan' ? (
						<section className="door-scan">
							<video
								ref={videoRef}
								className="door-scan__video"
								playsInline
								muted
								hidden={!scanning}
							/>
							{!scanning && (
								<button
									type="button"
									className="door-app__primary"
									onClick={startCamera}
								>
									Abrir cámara
								</button>
							)}
							{scanning && (
								<button
									type="button"
									className="door-app__secondary"
									onClick={stopCamera}
								>
									Cerrar cámara
								</button>
							)}
							{cameraError && (
								<p className="door-app__notice door-app__notice--error">
									{cameraError}
								</p>
							)}
						</section>
					) : (
						<section className="door-search">
							<label className="door-search__label" htmlFor="door-search-input">
								Nombre del invitado
							</label>
							<input
								id="door-search-input"
								className="door-search__input"
								type="search"
								autoComplete="off"
								value={query}
								onChange={(event) => setQuery(event.target.value)}
								placeholder="Ej. Hernández"
							/>
							<ul className="door-search__results">
								{results.map((item) => (
									<li key={item.inviteId}>
										<button
											type="button"
											onClick={() => void openGuest(item.inviteId)}
										>
											<span>{item.fullName}</span>
											<span>
												{item.checkedInCount}/{item.maxAllowedAttendees}
											</span>
										</button>
									</li>
								))}
							</ul>
						</section>
					)}
				</>
			)}
		</div>
	);
}

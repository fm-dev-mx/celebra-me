import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import jsQR from 'jsqr';
import DoorApp from '@/components/door/DoorApp';
import type { DoorGuest } from '@/components/door/door-client';

jest.mock('jsqr', () => ({ __esModule: true, default: jest.fn() }));

const scanned = jest.mocked(jsQR);
const ID = '11111111-1111-4111-8111-111111111111';
const PASS_URL = `https://celebra-me.com/puerta/p/${ID}`;

function guest(overrides: Partial<DoorGuest> = {}): DoorGuest {
	return {
		inviteId: ID,
		fullName: 'Ana Ruiz',
		maxAllowedAttendees: 4,
		checkedInCount: 0,
		attendanceStatus: 'confirmed',
		attendeeCount: 3,
		firstCheckedInAt: null,
		lastCheckedInAt: null,
		...overrides,
	};
}

/**
 * What each endpoint answers; status 0 stands for a request that never got there and -1 for one
 * that hangs until the app gives up on it.
 */
interface Reply {
	status: number;
	body?: unknown;
}
let replies: Record<'stats' | 'guest' | 'guests' | 'check-in' | 'undo', Reply>;
const fetchMock = jest.fn<Promise<Response>, [url: string, init?: RequestInit]>(
	async (url, _init) => {
		const name = url.split('?')[0].replace('/api/puerta/', '') as keyof typeof replies;
		const { status, body } = replies[name];
		if (status === 0) throw new TypeError('offline');
		if (status === -2) {
			// Headers arrive, then the body stalls on the way.
			return {
				status: 200,
				json: () =>
					new Promise((_resolve, reject) => {
						_init?.signal?.addEventListener('abort', () =>
							reject(new DOMException('aborted', 'AbortError')),
						);
					}),
			} as Response;
		}
		if (status === -1) {
			return new Promise<Response>((_resolve, reject) => {
				_init?.signal?.addEventListener('abort', () =>
					reject(new DOMException('aborted', 'AbortError')),
				);
			});
		}
		return {
			status,
			json: async () => {
				if (body === undefined) throw new SyntaxError('not JSON');
				return body;
			},
		} as Response;
	},
);
const callsTo = (path: string) => fetchMock.mock.calls.filter(([url]) => url.startsWith(path));

const stopTrack = jest.fn();
const onTrack = jest.fn();
const getUserMedia = jest.fn();

function onComputer(isDesk: boolean) {
	jest.mocked(window.matchMedia).mockImplementation(
		(query: string) => ({ matches: isDesk, media: query }) as MediaQueryList,
	);
}

beforeEach(() => {
	window.localStorage.clear();
	fetchMock.mockClear();
	global.fetch = fetchMock as unknown as typeof fetch;
	replies = {
		stats: {
			status: 200,
			body: { stats: { expectedPeople: 10, checkedInPeople: 2, guests: 3 } },
		},
		guest: { status: 200, body: { guest: guest() } },
		guests: { status: 200, body: { guests: [guest()] } },
		'check-in': { status: 200, body: { ...guest({ checkedInCount: 3 }), status: 'ok' } },
		undo: { status: 200, body: { ...guest({ checkedInCount: 0 }), status: 'ok' } },
	};
	onComputer(false);
	stopTrack.mockReset();
	onTrack.mockReset();
	getUserMedia
		.mockReset()
		.mockResolvedValue({ getTracks: () => [{ stop: stopTrack, addEventListener: onTrack }] });
	Object.defineProperty(navigator, 'mediaDevices', {
		configurable: true,
		value: { getUserMedia },
	});
	scanned.mockReset().mockReturnValue(null);
	jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
	jest.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
	jest.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
	jest.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
	jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
		drawImage: jest.fn(),
		getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
	} as never);
});

const renderApp = (initialInviteId?: string) =>
	render(<DoorApp eventTitle="XV de Naomi" initialInviteId={initialInviteId} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const verb = (text: string) => screen.findByText(text, { selector: '.door-outcome__verb' });
const tone = () => screen.getByRole('alert').className;

async function register() {
	fireEvent.click(await screen.findByRole('button', { name: /^Registrar/ }));
}

describe('DoorApp happy paths', () => {
	it('goes from a scanned pass through the stepper to «Adelante»', async () => {
		scanned.mockReturnValue({ data: PASS_URL } as never);
		renderApp();

		expect(await screen.findByText('Pase válido')).toBeInTheDocument();
		expect(stopTrack).toHaveBeenCalled();
		expect(button('Registrar 3 personas')).toBeEnabled();
		fireEvent.click(button('Una persona más'));
		expect(button('Una persona más')).toBeDisabled();
		fireEvent.click(button('Una persona menos'));
		await register();

		expect(await verb('Adelante')).toBeInTheDocument();
		expect(tone()).toContain('door-outcome--go');
		expect(screen.getByText('Queda 1 lugar en este pase.')).toBeInTheDocument();
		expect(JSON.parse(callsTo('/api/puerta/check-in')[0][1]?.body as string)).toEqual({
			inviteId: ID,
			people: 3,
		});
	});

	it('does not read the same pass again while it stays in front of the lens', async () => {
		scanned.mockReturnValue({ data: PASS_URL } as never);
		renderApp();
		await register();
		await verb('Adelante');

		scanned.mockClear();
		fireEvent.click(button('Siguiente invitado'));
		await waitFor(() => expect(scanned.mock.calls.length).toBeGreaterThan(1));
		expect(callsTo('/api/puerta/guest?')).toHaveLength(1);
	});

	it('returns home on its own after a green screen', async () => {
		renderApp(ID);
		await screen.findByText('Pase válido');
		jest.useFakeTimers();
		try {
			await act(async () => {
				fireEvent.click(button(/^Registrar/));
			});
			expect(screen.getByText('Adelante')).toBeInTheDocument();
			await act(async () => {
				jest.advanceTimersByTime(4000);
			});
			expect(screen.queryByText('Adelante')).not.toBeInTheDocument();
		} finally {
			jest.useRealTimers();
		}
	});

	it('filters the list and checks in a guest from it', async () => {
		window.localStorage.setItem('cm-door-mode', 'list');
		const full = guest({ inviteId: 'b', fullName: 'Luis Pérez', checkedInCount: 4 });
		replies.guests = { status: 200, body: { guests: [guest(), full] } };
		renderApp();

		await screen.findByText('2 invitados');
		fireEvent.click(button('Completos 1'));
		expect(screen.queryByText('Ana Ruiz')).not.toBeInTheDocument();
		fireEvent.click(button('Todos 2'));
		fireEvent.change(screen.getByLabelText('Buscar por nombre'), { target: { value: 'ana' } });
		expect(screen.getByText('1 invitado')).toBeInTheDocument();
		fireEvent.submit(screen.getByRole('search'));
		await register();
		await verb('Adelante');

		fireEvent.click(button('Siguiente invitado'));
		expect(await screen.findByLabelText('Buscar por nombre')).toHaveValue('');
		await waitFor(() => expect(callsTo('/api/puerta/guests')).toHaveLength(2));
		expect(getUserMedia).not.toHaveBeenCalled();
	});

	it('offers only the free places to a partial pass coming back', async () => {
		replies.guest = { status: 200, body: { guest: guest({ checkedInCount: 2 }) } };
		renderApp(ID);
		expect(await screen.findByText(/ya entraron 2/)).toBeInTheDocument();
		expect(button('Registrar 1 persona')).toBeInTheDocument();
	});

	it('starts a phone on the camera and remembers the mode picked', async () => {
		const first = renderApp();
		await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
		fireEvent.click(button('Lista de invitados'));
		expect(window.localStorage.getItem('cm-door-mode')).toBe('list');
		first.unmount();

		getUserMedia.mockClear();
		renderApp();
		expect(await screen.findByLabelText('Buscar por nombre')).toBeInTheDocument();
		expect(getUserMedia).not.toHaveBeenCalled();
	});

	it('starts a computer on the list without opening the camera', async () => {
		onComputer(true);
		renderApp();
		expect(await screen.findByLabelText('Buscar por nombre')).toHaveFocus();
		expect(getUserMedia).not.toHaveBeenCalled();
		fireEvent.click(button('Escanear QR'));
		await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
	});

	it('spends three requests per scanned guest', async () => {
		scanned.mockReturnValue({ data: PASS_URL } as never);
		renderApp();
		await register();
		await verb('Adelante');
		fireEvent.click(button('Siguiente invitado'));
		await waitFor(() => expect(callsTo('/api/puerta/stats')).toHaveLength(2));
		// Opening the app reads the counter once; the guest costs lookup, check-in and one counter.
		expect(callsTo('/api/puerta/guest?')).toHaveLength(1);
		expect(callsTo('/api/puerta/check-in')).toHaveLength(1);
		expect(fetchMock).toHaveBeenCalledTimes(4);
	});

	it('releases the camera while the screen is locked and opens it again on return', async () => {
		renderApp();
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
		setVisibility('hidden');
		expect(stopTrack).toHaveBeenCalled();
		setVisibility('visible');
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
	});

	it('opens the camera again when another app takes it', async () => {
		renderApp();
		await waitFor(() => expect(onTrack).toHaveBeenCalledWith('ended', expect.any(Function)));
		act(() => {
			(onTrack.mock.calls[0][1] as () => void)();
		});
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
	});

	it('gives the camera its full reopen budget again after a successful scan', async () => {
		renderApp();
		const lose = async (nth: number) => {
			await waitFor(() => expect(onTrack).toHaveBeenCalledTimes(nth));
			act(() => {
				(onTrack.mock.calls[nth - 1][1] as () => void)();
			});
		};
		await lose(1);
		await lose(2);
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
		scanned.mockReturnValue({ data: PASS_URL } as never);
		await register();
		await verb('Adelante');
		fireEvent.click(button('Siguiente invitado'));
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(4));
		// Three more losses fit in the budget; without the reset the third would give up.
		await lose(4);
		await lose(5);
		await lose(6);
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(7));
		expect(screen.queryByText('No se pudo abrir la cámara.')).not.toBeInTheDocument();
	});

	it('asks for the wake lock again when the system drops it with the page in front', async () => {
		const listeners: (() => void)[] = [];
		const request = jest.fn().mockResolvedValue({
			release: jest.fn().mockResolvedValue(undefined),
			addEventListener: (_type: string, listener: () => void) => listeners.push(listener),
		});
		Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
		renderApp();
		await waitFor(() => expect(listeners).toHaveLength(1));
		act(() => listeners[0]());
		await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
	});

	it('keeps the screen awake and asks again after the page comes back', async () => {
		const release = jest.fn().mockResolvedValue(undefined);
		const request = jest.fn().mockResolvedValue({ release });
		Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
		renderApp();
		await waitFor(() => expect(request).toHaveBeenCalledWith('screen'));
		setVisibility('hidden');
		await waitFor(() => expect(release).toHaveBeenCalled());
		setVisibility('visible');
		await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
	});

	it('works on a browser that refuses to keep the screen awake', async () => {
		const request = jest.fn().mockRejectedValue(new DOMException('low battery'));
		Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
		renderApp(ID);
		expect(await screen.findByText('Pase válido')).toBeInTheDocument();
	});

	it('caps one entry of a very large pass at 20 people', async () => {
		const large = guest({ maxAllowedAttendees: 25, attendeeCount: 25 });
		replies.guest = { status: 200, body: { guest: large } };
		renderApp(ID);
		expect(
			await screen.findByRole('button', { name: 'Registrar 20 personas' }),
		).toBeInTheDocument();
		expect(button('Una persona más')).toBeDisabled();
	});
});

function setVisibility(state: 'visible' | 'hidden') {
	Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
	act(() => {
		document.dispatchEvent(new Event('visibilitychange'));
	});
}

afterEach(() => {
	Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
	delete (navigator as { wakeLock?: unknown }).wakeLock;
});

const FAILURES: [number, string, string][] = [
	[401, 'Enlace vencido', 'stop'],
	[404, 'No está en la lista', 'stop'],
	[429, 'No se pudo confirmar', 'warn'],
	[500, 'No se pudo confirmar', 'warn'],
	[0, 'Sin conexión', 'warn'],
	// A venue Wi-Fi sign-in page: 200 with no JSON must never read as a refusal.
	[200, 'No se pudo confirmar', 'warn'],
];

describe('DoorApp sad paths', () => {
	it.each(FAILURES)('answers a %s on the pass lookup with «%s»', async (status, text, color) => {
		replies.guest = { status };
		renderApp(ID);
		expect(await verb(text)).toBeInTheDocument();
		expect(tone()).toContain(`door-outcome--${color}`);
	});

	it.each([
		[401, 'Enlace vencido', 'stop'],
		[404, 'No está en la lista', 'stop'],
		[429, 'No se pudo confirmar', 'warn'],
		[200, 'No se pudo confirmar', 'warn'],
	] as const)('answers a %s on check-in with «%s»', async (status, text, color) => {
		replies['check-in'] = { status };
		renderApp(ID);
		await register();
		expect(await verb(text)).toBeInTheDocument();
		expect(tone()).toContain(`door-outcome--${color}`);
	});

	it.each([0, 500])(
		'after a %s on check-in asks to open the pass again before repeating',
		async (status) => {
			replies['check-in'] = { status };
			renderApp(ID);
			await register();
			expect(
				await screen.findByText('Abra el pase otra vez antes de repetir'),
			).toBeInTheDocument();
			expect(tone()).toContain('door-outcome--warn');

			// The entry had landed: the pass now shows who came in instead of a second registration.
			replies.guest = { status: 200, body: { guest: guest({ checkedInCount: 3 }) } };
			fireEvent.click(button('Abrir el pase otra vez'));
			expect(await screen.findByText(/ya entraron 3/)).toBeInTheDocument();
			expect(callsTo('/api/puerta/check-in')).toHaveLength(1);
		},
	);

	it.each([
		['the pass lookup', 'guest', 'Sin conexión'],
		['the check-in', 'check-in', 'No se pudo confirmar'],
	] as const)('gives up on %s that hangs on weak data', async (_label, endpoint, text) => {
		replies[endpoint] = { status: -1 };
		jest.useFakeTimers();
		try {
			renderApp(ID);
			if (endpoint === 'check-in') await register();
			else expect(screen.getByText('Buscando el pase…')).toBeInTheDocument();
			await act(async () => {
				jest.advanceTimersByTime(12000);
			});
			expect(await verb(text)).toBeInTheDocument();
			expect(tone()).toContain('door-outcome--warn');
		} finally {
			jest.useRealTimers();
		}
	});

	it('treats a check-in reply cut off mid-body as unsure, never as «try again»', async () => {
		replies['check-in'] = { status: -2 };
		jest.useFakeTimers();
		try {
			renderApp(ID);
			await register();
			await act(async () => {
				jest.advanceTimersByTime(12000);
			});
			expect(
				await screen.findByText('Abra el pase otra vez antes de repetir'),
			).toBeInTheDocument();
		} finally {
			jest.useRealTimers();
		}
	});

	it('stops reopening a camera that another app keeps taking', async () => {
		renderApp();
		for (let attempt = 1; attempt <= 4; attempt++) {
			await waitFor(() => expect(onTrack).toHaveBeenCalledTimes(attempt));
			act(() => {
				(onTrack.mock.calls[attempt - 1][1] as () => void)();
			});
		}
		expect(await screen.findByText('No se pudo abrir la cámara.')).toBeInTheDocument();
		expect(getUserMedia).toHaveBeenCalledTimes(4);
		fireEvent.click(button('Intentar de nuevo'));
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(5));
	});

	it('marks the list offline when its read hangs', async () => {
		window.localStorage.setItem('cm-door-mode', 'list');
		replies.guests = { status: -1 };
		jest.useFakeTimers();
		try {
			renderApp();
			await act(async () => {
				jest.advanceTimersByTime(12000);
			});
			expect(await screen.findByText(/Sin conexión/)).toBeInTheDocument();
		} finally {
			jest.useRealTimers();
		}
	});

	it('does not refuse on a 200 with an unknown shape', async () => {
		replies['check-in'] = { status: 200, body: { ok: true } };
		renderApp(ID);
		await register();
		expect(await verb('No se pudo confirmar')).toBeInTheDocument();
	});

	it('stops a full pass before asking how many', async () => {
		const full = guest({ checkedInCount: 4, firstCheckedInAt: '2026-12-19T01:30:00Z' });
		replies.guest = { status: 200, body: { guest: full } };
		renderApp(ID);
		expect(await verb('Pase completo')).toBeInTheDocument();
		expect(screen.getByText(/Ya entraron 4 de 4, desde las 07:30/)).toBeInTheDocument();
		expect(callsTo('/api/puerta/check-in')).toHaveLength(0);
	});

	it('stops a pass filled by another door phone meanwhile', async () => {
		const body = { ...guest({ checkedInCount: 4 }), status: 'full' };
		replies['check-in'] = { status: 200, body };
		renderApp(ID);
		await register();
		expect(await verb('Pase completo')).toBeInTheDocument();
		expect(tone()).toContain('door-outcome--stop');
	});

	it('asks again with the places left when over capacity', async () => {
		const body = { ...guest({ checkedInCount: 3 }), status: 'over_capacity' };
		replies['check-in'] = { status: 200, body };
		renderApp(ID);
		await register();
		expect(await screen.findByText('Solo queda 1 lugar.')).toBeInTheDocument();
		expect(button('Registrar 1 persona')).toBeEnabled();
	});

	it('sends one check-in for a double tap', async () => {
		renderApp(ID);
		const go = await screen.findByRole('button', { name: /^Registrar/ });
		// One batch: the second tap lands before React can disable the button.
		await act(async () => {
			go.click();
			go.click();
		});
		await verb('Adelante');
		expect(callsTo('/api/puerta/check-in')).toHaveLength(1);
	});

	it('refuses a QR that is not a pass without asking the server', async () => {
		scanned.mockReturnValue({ data: 'https://example.com/menu' } as never);
		renderApp();
		expect(await verb('Código no válido')).toBeInTheDocument();
		expect(callsTo('/api/puerta/guest?')).toHaveLength(0);
	});

	it('offers a retry and the list when the camera is denied', async () => {
		getUserMedia.mockRejectedValue(new DOMException('denied', 'NotAllowedError'));
		renderApp();
		expect(await screen.findByText('No se pudo abrir la cámara.')).toBeInTheDocument();
		expect(button('Lista de invitados')).toBeInTheDocument();
		fireEvent.click(button('Intentar de nuevo'));
		await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
	});

	it('still works when the browser refuses storage', async () => {
		const refuse = () => {
			throw new DOMException('refused');
		};
		jest.spyOn(Storage.prototype, 'getItem').mockImplementation(refuse);
		jest.spyOn(Storage.prototype, 'setItem').mockImplementation(refuse);
		renderApp();
		await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
		fireEvent.click(button('Lista de invitados'));
		expect(await screen.findByText('Ana Ruiz')).toBeInTheDocument();
	});

	it.each([0, 429, 500, 200])('recovers the list after a %s', async (status) => {
		window.localStorage.setItem('cm-door-mode', 'list');
		const good = replies.guests;
		replies.guests = { status };
		renderApp();
		expect(await screen.findByText(/Sin conexión/)).toBeInTheDocument();
		replies.guests = good;
		fireEvent.click(button('Intentar de nuevo'));
		expect(await screen.findByText('Ana Ruiz')).toBeInTheDocument();
	});

	it('says the link expired when the list is refused', async () => {
		window.localStorage.setItem('cm-door-mode', 'list');
		replies.guests = { status: 401 };
		renderApp();
		expect(await verb('Enlace vencido')).toBeInTheDocument();
	});
});

describe('DoorApp undo', () => {
	const CHECK_IN = '22222222-2222-4222-8222-222222222222';

	beforeEach(() => {
		replies['check-in'] = {
			status: 200,
			body: { ...guest({ checkedInCount: 3 }), status: 'ok', checkInId: CHECK_IN },
		};
	});

	it('takes back the last entry from the green screen', async () => {
		renderApp(ID);
		await register();
		await verb('Adelante');
		fireEvent.click(button('Deshacer'));

		expect(await verb('Entrada deshecha')).toBeInTheDocument();
		expect(screen.getByText(/Ya entraron 0 de 4/)).toBeInTheDocument();
		expect(JSON.parse(callsTo('/api/puerta/undo')[0][1]?.body as string)).toEqual({
			checkInId: CHECK_IN,
		});
		// Undone once: the bar is gone back home.
		fireEvent.click(button('Volver a la cámara'));
		expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
	});

	it('offers undo on home until its 2 minutes are over', async () => {
		renderApp(ID);
		await screen.findByText('Pase válido');
		jest.useFakeTimers();
		try {
			await act(async () => {
				fireEvent.click(button(/^Registrar/));
			});
			fireEvent.click(button('Siguiente invitado'));
			expect(button('Deshacer')).toBeInTheDocument();
			expect(screen.getByText('Entró Ana Ruiz (3)')).toBeInTheDocument();
			await act(async () => {
				jest.advanceTimersByTime(2 * 60 * 1000 + 10);
			});
			expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
		} finally {
			jest.useRealTimers();
		}
	});

	it('sends the host to the panel once the server says it is too late', async () => {
		replies.undo = { status: 409, body: { error: 'conflict' } };
		renderApp(ID);
		await register();
		await verb('Adelante');
		fireEvent.click(button('Deshacer'));
		expect(await verb('Ya no se puede deshacer')).toBeInTheDocument();
		expect(screen.getByText(/desde su panel/)).toBeInTheDocument();
	});

	it('keeps the undo when the request got no answer', async () => {
		replies.undo = { status: 0 };
		renderApp(ID);
		await register();
		await verb('Adelante');
		fireEvent.click(button('Deshacer'));
		expect(await verb('No se pudo deshacer')).toBeInTheDocument();
		fireEvent.click(button('Volver a la cámara'));
		expect(button('Deshacer')).toBeInTheDocument();
	});

	it('offers no undo when the server returned no entry id', async () => {
		replies['check-in'] = {
			status: 200,
			body: { ...guest({ checkedInCount: 3 }), status: 'ok' },
		};
		renderApp(ID);
		await register();
		await verb('Adelante');
		expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeInTheDocument();
	});
});

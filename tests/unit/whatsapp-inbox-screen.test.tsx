import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import WhatsAppInbox from '@/components/dashboard/whatsapp/WhatsAppInbox';
import { ANA, createInboxBackend, INBOX_NOW, LUIS, SOFIA } from '@tests/helpers/whatsapp-inbox';

let backend = createInboxBackend();
let mockHandle: (method: string, path: string, body?: unknown) => { status: number; json: unknown };
/** Holds the answer to a reply until the test lets it through. */
let mockReplyGate: Promise<void> | undefined;
const mockAnswer = async (method: string, path: string, body?: unknown) => {
	if (path.endsWith('/reply')) await mockReplyGate;
	const { status, json } = mockHandle(method, path, body);
	return status === 200
		? { ok: true, status, data: json }
		: { ok: false, status, message: (json as { error: { message: string } }).error.message };
};
jest.mock('@/lib/dashboard/api-client', () => ({
	DashboardApiClient: class {
		get = (path: string) => mockAnswer('GET', path);
		post = (path: string, body: unknown) => mockAnswer('POST', path, body);
	},
}));

const PAGE = '/dashboard/whatsapp';
const READY = [
	{ id: 'precio', label: 'Precio', text: 'Cuesta $999 MXN.' },
	{
		id: 'demo-xv',
		label: 'Demo XV',
		text: 'Mira este ejemplo:\nhttps://www.celebra-me.com/celestial',
	},
];
const later = (minutes: number) => Date.parse(INBOX_NOW) + minutes * 60_000;

async function openScreen(query = '') {
	window.history.replaceState(null, '', PAGE + query);
	render(<WhatsAppInbox readyReplies={READY} />);
	await screen.findByRole('button', { name: /^Ana López/ });
}

const chatButton = (name: RegExp) =>
	within(screen.getByRole('region', { name: 'Lista de chats' })).getByRole('button', { name });
const replyField = () => screen.findByRole('textbox', { name: 'Su respuesta' });
const pass = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

async function writeReply(text: string) {
	fireEvent.change(await replyField(), { target: { value: text } });
	fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
}

beforeEach(() => {
	jest.useFakeTimers({ now: Date.parse(INBOX_NOW) });
	backend = createInboxBackend();
	mockReplyGate = undefined;
	mockHandle = (...request) => backend.handle(...request);
	window.matchMedia = jest.fn(() => ({
		matches: true,
		addEventListener: jest.fn(),
		removeEventListener: jest.fn(),
	})) as never;
	Element.prototype.scrollIntoView = jest.fn();
	window.scrollTo = jest.fn() as never;
	let count = 0;
	Object.defineProperty(globalThis.crypto, 'randomUUID', {
		configurable: true,
		value: () => `request-${++count}`,
	});
});
afterEach(() => jest.useRealTimers());

describe('the list', () => {
	it('shows who wrote last, what is unread and the time left', async () => {
		await openScreen();
		const names = screen.getAllByRole('listitem').map((item) => item.textContent);
		expect(names[0]).toContain('Ana López');
		expect(names[0]).toContain('3 sin leer');
		expect(names[0]).toContain('Quedan 23 h 30 min');
		expect(names[1]).toContain('Quedan 1 h 15 min');
		expect(names[2]).toContain('Plazo vencido');
	});

	it('says when there are no chats, and offers to try again after a failure', async () => {
		backend.chats.length = 0;
		backend.failing.chats = 500;
		window.history.replaceState(null, '', PAGE);
		render(<WhatsAppInbox readyReplies={READY} />);
		expect((await screen.findByRole('alert')).textContent).toContain('No se pudieron cargar');
		backend.failing.chats = undefined;
		fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
		expect(await screen.findByText(/Todavía no hay chats/)).toBeTruthy();
	});

	it('brings new messages by itself and keeps the list when an update fails', async () => {
		await openScreen();
		backend.receive(SOFIA, '¿Siguen ahí?', new Date(later(0)).toISOString());
		await pass(20_000);
		expect(screen.getAllByRole('listitem')[0].textContent).toContain('¿Siguen ahí?');
		backend.failing.chats = 500;
		await pass(20_000);
		expect(screen.getByText(/Sin conexión/)).toBeTruthy();
		expect(screen.getAllByRole('listitem')).toHaveLength(3);
	});
});

describe('the filters', () => {
	const filter = (name: RegExp) => screen.getByRole('button', { name });

	it('count what waits for an answer and keep only those chats', async () => {
		await openScreen();
		expect(filter(/^Sin contestar/).textContent).toBe('Sin contestar2');
		expect(filter(/^Por vencer/).textContent).toBe('Por vencer1');
		fireEvent.click(filter(/^Por vencer/));
		expect(await screen.findByRole('button', { name: /^Luis Ortega/ })).toBeTruthy();
		expect(screen.queryByRole('button', { name: /^Ana López/ })).toBeNull();
		expect(filter(/^Por vencer/).getAttribute('aria-pressed')).toBe('true');
		fireEvent.click(filter(/^Todos/));
		expect(await screen.findByRole('button', { name: /^Sofía/ })).toBeTruthy();
	});

	it('let a chat go once it is answered, and say when none is left', async () => {
		await openScreen();
		fireEvent.click(filter(/^Por vencer/));
		fireEvent.click(await screen.findByRole('button', { name: /^Luis Ortega/ }));
		await writeReply('Sí, trae las de XV.');
		expect(await screen.findByText(/Ningún chat sin contestar vence/)).toBeTruthy();
		expect(filter(/^Sin contestar/).textContent).toBe('Sin contestar1');
	});
});

describe('the ready replies', () => {
	it('write a whole answer to edit, add to what is written and send nothing', async () => {
		await openScreen(`?chat=${ANA}`);
		const field = (await replyField()) as HTMLTextAreaElement;
		const ready = within(screen.getByRole('group', { name: 'Respuestas listas' }));
		fireEvent.click(ready.getByRole('button', { name: 'Precio' }));
		expect(field.value).toBe('Cuesta $999 MXN.');
		expect(document.activeElement).toBe(field);
		fireEvent.click(ready.getByRole('button', { name: 'Demos' }));
		fireEvent.click(ready.getByRole('button', { name: 'Demo XV' }));
		expect(field.value).toBe(
			'Cuesta $999 MXN.\n\nMira este ejemplo:\nhttps://www.celebra-me.com/celestial',
		);
		expect(backend.replies).toEqual([]);
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		await waitFor(() => expect(backend.replies).toHaveLength(1));
		expect(backend.replies[0].text).toContain('https://www.celebra-me.com/celestial');
	});

	it('are not offered once the 24 hours ran out', async () => {
		await openScreen(`?chat=${SOFIA}`);
		await replyField();
		expect(screen.queryByRole('group', { name: 'Respuestas listas' })).toBeNull();
	});
});

describe('the record beside the chat', () => {
	it('shows the order, what is owed and the next step of a client', async () => {
		await openScreen(`?chat=${SOFIA}`);
		const record = within(
			await screen.findByRole('complementary', { name: 'Ficha en Ventas' }),
		);
		expect(await record.findByText('En diseño')).toBeTruthy();
		expect(record.getByText('P-0007 · Invitación Completa')).toBeTruthy();
		expect(record.getByText('$599.00')).toBeTruthy();
		expect(record.getByRole('link', { name: 'Registrar pago' }).getAttribute('href')).toBe(
			'/dashboard/ventas?cliente=customer-sofia&pago=order-1',
		);
		expect(record.queryByRole('link', { name: 'Crear pedido' })).toBeNull();
		expect(record.getByText('Origen: instagram')).toBeTruthy();
	});

	it('offers the order to a prospect and can be read again after a failure', async () => {
		backend.failing.clients = 500;
		await openScreen(`?chat=${LUIS}`);
		const record = within(
			await screen.findByRole('complementary', { name: 'Ficha en Ventas' }),
		);
		expect((await record.findByRole('alert')).textContent).toContain(
			'No se pudo cargar la ficha',
		);
		backend.failing.clients = undefined;
		fireEvent.click(record.getByRole('button', { name: 'Reintentar' }));
		expect(
			(await record.findByRole('link', { name: 'Registrar pedido' })).getAttribute('href'),
		).toBe('/dashboard/ventas?cliente=lead-luis&pedido=nuevo');
		// One way to the order, not two that do the same.
		expect(record.queryByRole('link', { name: 'Crear pedido' })).toBeNull();
		expect(record.getByText('Aún no tiene pedido.')).toBeTruthy();
	});

	it('says which ad brought the person', async () => {
		await openScreen(`?chat=${ANA}`);
		const link = await screen.findByRole('link', { name: /Llegó del anuncio/ });
		expect(link.textContent).toContain('«XV años: invitación con pase QR»');
		expect(link.getAttribute('href')).toBe('https://fb.me/anuncio-xv');
	});
});

describe('the search', () => {
	const field = () => screen.getByRole('searchbox', { name: 'Buscar chat' });

	it('keeps the chats of a name or a phone, and brings all back when emptied', async () => {
		await openScreen();
		fireEvent.change(field(), { target: { value: 'luis' } });
		await pass(300);
		await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
		expect(chatButton(/Luis/)).toBeTruthy();
		fireEvent.change(field(), { target: { value: '' } });
		await pass(300);
		await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3));
	});

	it('says that nothing matches, and how to look again', async () => {
		await openScreen();
		fireEvent.change(field(), { target: { value: 'zzz' } });
		await pass(300);
		expect(await screen.findByText(/Ningún chat coincide con «zzz»/)).toBeTruthy();
	});
});

describe('a chat', () => {
	it('opens in the address, takes the focus and marks what it shows as read', async () => {
		await openScreen();
		fireEvent.click(chatButton(/Ana López/));
		expect(window.location.search).toBe(`?chat=${ANA}`);
		expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Ana López' }));
		expect(await screen.findByText(/¿Me pueden dar informes\?/)).toBeTruthy();
		expect(screen.getByRole('img', { name: /Foto de Ana López/ })).toBeTruthy();
		expect(screen.getByRole('button', { name: /Escuchar audio de Ana López/ })).toBeTruthy();
		await waitFor(() => expect(chatButton(/Ana López/).textContent).not.toContain('sin leer'));
		expect(backend.calls).toContain('POST read');
	});

	it('names what it cannot open and why a reply was not sent', async () => {
		await openScreen(`?chat=${LUIS}`);
		expect(await screen.findByText(/El panel solo abre fotos, audios y videos/)).toBeTruthy();
		expect(screen.getByText('WhatsApp no pudo entregarlo a esta persona.')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Ver en el mapa' })).toBeTruthy();
	});

	it('shows the message a reply answers and goes to it', async () => {
		await openScreen(`?chat=${LUIS}`);
		const quote = await screen.findByRole('button', { name: /En respuesta a usted/ });
		expect(quote.textContent).toContain('Con gusto le mando el catálogo de demos');
		fireEvent.click(quote);
		expect(document.activeElement?.textContent).toContain('Con gusto le mando el catálogo');
		expect(document.activeElement?.contains(quote)).toBe(false);
	});

	it('opens a video only when asked', async () => {
		await openScreen(`?chat=${LUIS}`);
		expect(await screen.findByRole('button', { name: /Ver video de Luis/ })).toBeTruthy();
		expect(backend.calls.filter((call) => call.includes('media'))).toEqual([]);
	});

	it('reads the older messages', async () => {
		await openScreen(`?chat=${SOFIA}`);
		expect(await screen.findByText('Mensaje 30')).toBeTruthy();
		expect(screen.queryByText('Mensaje 5')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Ver mensajes anteriores' }));
		expect(await screen.findByText('Mensaje 5')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Ver mensajes anteriores' })).toBeNull();
		// An update keeps the older ones on screen.
		await pass(20_000);
		expect(screen.getByText('Mensaje 5')).toBeTruthy();
	});

	it('says why it cannot be opened', async () => {
		backend.failing.thread = 500;
		await openScreen(`?chat=${ANA}`);
		expect((await screen.findByRole('alert')).textContent).toContain('No se pudo abrir');
	});

	it('creates the record of who has none and then opens it', async () => {
		await openScreen(`?chat=${ANA}`);
		fireEvent.click(await screen.findByRole('button', { name: 'Crear la ficha' }));
		const link = await screen.findByRole('link', { name: 'Abrir la ficha' });
		expect(link.getAttribute('href')).toBe(`/dashboard/ventas?cliente=lead-${ANA}`);
		expect(document.activeElement).toBe(link);
	});
});

describe('replying', () => {
	it('sends once, empties the box and shows the reply', async () => {
		await openScreen(`?chat=${ANA}`);
		await writeReply('Claro que sí');
		expect(await screen.findByText('Mensaje enviado.')).toBeTruthy();
		expect(((await replyField()) as HTMLTextAreaElement).value).toBe('');
		expect(await screen.findByText('Claro que sí')).toBeTruthy();
		expect(backend.replies).toEqual([
			{ chatId: ANA, text: 'Claro que sí', requestId: 'request-1' },
		]);
	});

	it('repeats the same request while it is unknown whether it went out', async () => {
		backend.replyWith.push(503);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		expect((await screen.findByRole('alert')).textContent).toContain('No se supo');
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		expect(await screen.findByText('Mensaje enviado.')).toBeTruthy();
		expect(backend.replies.map(({ requestId }) => requestId)).toEqual([
			'request-1',
			'request-1',
		]);
	});

	it('still repeats that request when the next attempt is turned away', async () => {
		backend.replyWith.push(503, 429);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		await screen.findByText(/No se supo/);
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		expect((await screen.findByText(/demasiadas solicitudes/)).textContent).toContain(
			'Puede que el intento anterior sí haya llegado',
		);
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		expect(await screen.findByText('Mensaje enviado.')).toBeTruthy();
		expect(new Set(backend.replies.map(({ requestId }) => requestId)).size).toBe(1);
	});

	it('does not take a timeout for a rejection', async () => {
		backend.replyWith.push(408);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		expect((await screen.findByRole('alert')).textContent).toMatch(/^No se supo/);
	});

	it('says how to get the access back, and nothing about a message that never left', async () => {
		backend.replyWith.push(403);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		const notice = (await screen.findByRole('alert')).textContent;
		expect(notice).toContain('recargue la página');
		expect(notice).not.toMatch(/No se supo|intento anterior/);
	});

	it('starts over after each rejection while nothing may have gone out', async () => {
		backend.replyWith.push(429, 429);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		await screen.findByText(/demasiadas solicitudes/);
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		await waitFor(() => expect(backend.replies).toHaveLength(2));
		const notice = (await screen.findByText(/demasiadas solicitudes/)).textContent;
		expect(notice).not.toMatch(/No se supo|intento anterior/);
		expect(backend.replies.map(({ requestId }) => requestId)).toEqual([
			'request-1',
			'request-2',
		]);
	});

	it.each([
		['a rejection', 429],
		['a failure', { outcome: 'failed', message: 'La clave venció.' }],
		['a success', { outcome: 'sent' }],
	] as const)('keeps a newer draft when %s arrives late', async (_name, answer) => {
		let release = () => {};
		mockReplyGate = new Promise((resolve) => (release = resolve));
		backend.replyWith.push(answer);
		await openScreen(`?chat=${ANA}`);
		await writeReply('Viejo');
		fireEvent.click(chatButton(/^Luis Ortega/));
		fireEvent.click(chatButton(/^Ana López/));
		fireEvent.change(await replyField(), { target: { value: 'Texto nuevo' } });
		await act(async () => release());
		await waitFor(() => expect(backend.replies).toHaveLength(1));
		await pass(0);
		fireEvent.click(chatButton(/^Luis Ortega/));
		fireEvent.click(chatButton(/^Ana López/));
		expect(((await replyField()) as HTMLTextAreaElement).value).toBe('Texto nuevo');
	});

	it('says what to do when WhatsApp does not confirm', async () => {
		backend.replyWith.push({ outcome: 'unconfirmed' });
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		expect(await screen.findByText(/Pregúntele a la persona si le llegó/)).toBeTruthy();
	});

	it('keeps the text after a rejection and sends it as a new request', async () => {
		backend.replyWith.push({ outcome: 'failed', message: 'La clave de WhatsApp venció.' });
		await openScreen(`?chat=${ANA}`);
		await writeReply('Hola');
		expect((await screen.findByRole('alert')).textContent).toContain('La clave de WhatsApp');
		fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
		expect(await screen.findByText('Mensaje enviado.')).toBeTruthy();
		expect(backend.replies.map(({ requestId }) => requestId)).toEqual([
			'request-1',
			'request-2',
		]);
	});

	it('keeps what was written while another chat is open', async () => {
		await openScreen(`?chat=${ANA}`);
		fireEvent.change(await replyField(), { target: { value: 'A medias' } });
		fireEvent.click(chatButton(/Luis Ortega/));
		await screen.findByText('Le comparto el enlace');
		expect(((await replyField()) as HTMLTextAreaElement).value).toBe('');
		fireEvent.click(chatButton(/Ana López/));
		expect(((await replyField()) as HTMLTextAreaElement).value).toBe('A medias');
	});

	it('locks the box when the 24 hours run out on screen', async () => {
		await openScreen(`?chat=${LUIS}`);
		const field = (await replyField()) as HTMLTextAreaElement;
		expect(field.readOnly).toBe(false);
		jest.setSystemTime(later(76));
		await pass(15_000);
		expect(field.readOnly).toBe(true);
		expect(screen.getByRole('button', { name: 'Enviar' })).toHaveProperty('disabled', true);
		expect(screen.getByText(/Pasaron más de 24 horas/)).toBeTruthy();
	});
});

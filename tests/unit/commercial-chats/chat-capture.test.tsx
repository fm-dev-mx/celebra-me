import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ChatCapture from '@/components/dashboard/clients/ChatCapture';
import ClientChats from '@/components/dashboard/clients/ClientChats';
import type { LeadConversation } from '@/lib/commercial/chats/conversation';
import {
	AFTER_THE_CHATS,
	ANDROID_CHAT,
	IPHONE_CHAT,
} from '@tests/unit/commercial-chats/chat-samples';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('@/lib/dashboard/api-client', () => ({
	DashboardApiClient: class {
		get = (path: string) => mockGet(path);
		post = (path: string, body: unknown) => mockPost(path, body);
	},
}));

const LEAD = { id: 'lead-1', leadCode: 'CM-PRUEB1', name: 'Ana Prueba', stage: 'new' };
const ok = (data: unknown) => ({ ok: true, status: 200, data: { data } });
/** Answers of `GET lead-records` by what is searched. */
let cards: Record<string, unknown[]>;
const onChanged = jest.fn();

beforeEach(() => {
	jest.resetAllMocks();
	jest.useFakeTimers({ now: AFTER_THE_CHATS, advanceTimers: true });
	cards = {};
	mockGet.mockImplementation(async (path: string) => {
		if (path.endsWith('/lead-ad-codes'))
			return ok([{ code: 'A07', label: 'Video prueba', active: true }]);
		return ok(cards[new URL(path, 'http://x').searchParams.get('q') ?? ''] ?? []);
	});
	mockPost.mockImplementation(async (path: string) =>
		ok(
			path.endsWith('/lead-records')
				? { ...LEAD, id: 'lead-new', leadCode: 'CM-NUEVA1' }
				: {},
		),
	);
});
afterEach(() => jest.useRealTimers());

const bodies = (route: string) =>
	mockPost.mock.calls.filter(([path]) => path.endsWith(route)).map(([, body]) => body);

async function open(text: string, name = 'Chat de WhatsApp con +52 667 555 0101.txt') {
	render(<ChatCapture onChanged={onChanged} />);
	await waitFor(() => expect(mockGet).toHaveBeenCalled());
	const file = new File([text], name);
	// jsdom has no `text()`; the reader itself is tested in chat-import.test.ts.
	Object.assign(file, { text: async () => text });
	fireEvent.change(screen.getByLabelText(/Archivo del chat/), { target: { files: [file] } });
}
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar chat' }));

it('finds the card by its folio and sends only the summary', async () => {
	cards['CM-PRUEB1'] = [LEAD];
	await open(ANDROID_CHAT);
	expect(await screen.findByRole('radio', { name: /CM-PRUEB1/ })).toBeChecked();
	expect(screen.getByLabelText(/Quién es Celebra-me/)).toHaveValue('Celebra-me');
	expect(screen.getByRole('checkbox', { name: 'Precio' })).toBeChecked();

	save();
	expect(await screen.findByText(/Chat guardado en la ficha CM-PRUEB1/)).toBeVisible();
	expect(bodies('/lead-records')).toEqual([]);
	expect(bodies('/lead-conversations')).toEqual([
		{
			leadId: 'lead-1',
			channel: 'whatsapp',
			firstMessageAt: '2026-10-12T22:40:00.000Z',
			lastMessageAt: '2026-10-13T16:15:00.000Z',
			lastSender: 'business',
			lastCustomerMessageAt: '2026-10-12T23:02:00.000Z',
			handoffAt: '2026-10-12T23:00:00.000Z',
			handoffReplyAt: '2026-10-13T16:15:00.000Z',
			topics: expect.arrayContaining(['price', 'style', 'audio']),
		},
	]);
	expect(onChanged).toHaveBeenCalled();
});

it('never sends the text of a message, not even when it creates the card', async () => {
	await open(ANDROID_CHAT);
	expect(await screen.findByText(/No hay una ficha con ese folio/)).toBeVisible();
	fireEvent.click(screen.getByRole('radio', { name: 'Crear una ficha nueva' }));
	expect(screen.getByLabelText('Teléfono')).toHaveValue('+526675550101');
	expect(screen.getByLabelText(/Código de anuncio/)).toHaveValue('A07');
	save();
	await screen.findByText(/Chat guardado en la ficha CM-NUEVA1/);

	const sent = JSON.stringify([mockPost.mock.calls, mockGet.mock.calls]);
	for (const line of ANDROID_CHAT.split('\n')) {
		const text = line.slice(line.lastIndexOf(': ') + 2).trim();
		if (text) expect(sent).not.toContain(text);
	}
	expect(bodies('/lead-records')).toEqual([
		expect.objectContaining({ channel: 'whatsapp', phone: '+526675550101', adCode: 'A07' }),
	]);
	expect(bodies('/lead-conversations')[0].leadId).toBe('lead-new');
});

it('looks for the phone when the chat has no folio', async () => {
	cards['+526675550102'] = [LEAD];
	await open(IPHONE_CHAT, 'WhatsApp Chat - +52 667 555 0102.txt');
	expect(await screen.findByText('Encontrada por el teléfono del chat.')).toBeVisible();
	expect(screen.getByRole('radio', { name: /CM-PRUEB1/ })).toBeChecked();
});

it('says so and saves nothing when the file is not a chat', async () => {
	await open('Lista del súper\nleche');
	expect(await screen.findByText(/No se entendió el archivo y no se guardó nada/)).toBeVisible();
	save();
	expect(await screen.findByText('Elija una ficha o cree una nueva.')).toBeVisible();
	expect(mockPost).not.toHaveBeenCalled();
});

it('reads the chat again when the business was another sender', async () => {
	await open(IPHONE_CHAT);
	const business = await screen.findByLabelText(/Quién es Celebra-me/);
	expect(screen.getByLabelText('¿Quién escribió al último?')).toHaveValue('customer');
	fireEvent.change(business, { target: { value: 'Ana Prueba' } });
	expect(screen.getByLabelText('¿Quién escribió al último?')).toHaveValue('business');
	expect(screen.getByLabelText(/Pase a asesor/)).toHaveValue('');
});

it('takes a Messenger chat by hand, without an ad code or a phone', async () => {
	render(<ChatCapture onChanged={onChanged} />);
	fireEvent.click(screen.getByRole('radio', { name: 'Messenger' }));
	expect(screen.queryByLabelText(/Archivo del chat/)).toBeNull();
	const fill = (label: RegExp | string, value: string) =>
		fireEvent.change(screen.getByLabelText(label), { target: { value } });
	fill('Primer mensaje', '2026-12-20T10:00');
	fill('Último mensaje', '2026-12-20T09:00');
	fill('¿Quién escribió al último?', 'customer');
	fireEvent.click(screen.getByRole('radio', { name: 'Crear una ficha nueva' }));
	fill('Nombre', 'Ana Prueba');
	save();
	expect(await screen.findByText(/no puede ser antes del primero/)).toBeVisible();
	expect(mockPost).not.toHaveBeenCalled();

	fill('Último mensaje', '2026-12-20T11:00');
	save();
	await screen.findByText(/Chat guardado/);
	expect(bodies('/lead-records')[0]).toMatchObject({ channel: 'messenger', name: 'Ana Prueba' });
	expect(bodies('/lead-conversations')[0]).toMatchObject({
		channel: 'messenger',
		lastMessageAt: '2026-12-20T18:00:00.000Z',
		handoffAt: null,
	});
});

it('does not create a second card when the chat fails and is saved again', async () => {
	mockPost.mockImplementationOnce(async () => ok({ ...LEAD, id: 'lead-new' }));
	mockPost.mockImplementationOnce(async () => ({
		ok: false,
		status: 500,
		code: 'internal_error',
		message: 'Falló la red.',
	}));
	await open(ANDROID_CHAT);
	await screen.findByText(/No hay una ficha con ese folio/);
	fireEvent.click(screen.getByRole('radio', { name: 'Crear una ficha nueva' }));
	save();
	expect(await screen.findByRole('alert')).toBeVisible();
	save();
	await screen.findByText(/Chat guardado/);
	expect(bodies('/lead-records')).toHaveLength(1);
	expect(bodies('/lead-conversations')).toHaveLength(2);
});

it('shows the summary of each chat in the panel of the client', () => {
	const chat: LeadConversation = {
		id: 'chat-1',
		leadId: 'lead-1',
		channel: 'whatsapp',
		firstMessageAt: '2026-12-20T16:00:00.000Z',
		lastMessageAt: '2026-12-20T18:00:00.000Z',
		lastSender: 'customer',
		lastCustomerMessageAt: '2026-12-20T18:00:00.000Z',
		handoffAt: '2026-12-20T17:00:00.000Z',
		handoffReplyAt: null,
		topics: ['price'],
		capturedAt: '2026-12-20T19:00:00.000Z',
	};
	const { rerender } = render(<ClientChats conversations={[chat]} />);
	const facts = within(screen.getByLabelText('Chat de WhatsApp'));
	expect(facts.getByText(/sin respuesta/)).toBeVisible();
	expect(facts.getByText('Precio')).toBeVisible();
	rerender(<ClientChats conversations={null} />);
	expect(screen.getByText(/No se pudieron cargar los chats/)).toBeVisible();
});

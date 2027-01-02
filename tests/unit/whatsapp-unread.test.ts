import { UNREAD_CHANGED_EVENT, watchWhatsAppUnread } from '@/lib/client/whatsapp-unread';

const MINUTE = 60_000;
let answer: { status: number; unread?: unknown };
const fetchMock = jest.fn(async () => {
	if (answer.status === 0) throw new TypeError('Failed to fetch');
	return {
		ok: answer.status === 200,
		status: answer.status,
		json: async () => ({ data: { unread: answer.unread } }),
	};
});

const find = (name: string) =>
	document.querySelector<HTMLElement>(`[data-whatsapp-unread-${name}]`)!;
const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);

async function start(first: typeof answer) {
	answer = first;
	watchWhatsAppUnread();
	await pass(0);
}

describe('the notice of new WhatsApp messages', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		fetchMock.mockClear();
		globalThis.fetch = fetchMock as never;
		document.title = 'Invitados';
		document.body.innerHTML = `
			<a data-whatsapp-unread-link hidden></a>
			<span data-whatsapp-unread-badge hidden><span data-whatsapp-unread-count></span></span>`;
	});
	afterEach(() => jest.useRealTimers());

	it('stays hidden until a message arrives, and goes away once it is read', async () => {
		await start({ status: 200, unread: 0 });
		expect(find('link').hidden).toBe(true);
		expect(find('badge').hidden).toBe(true);
		expect(document.title).toBe('Invitados');

		answer = { status: 200, unread: 1 };
		await pass(MINUTE);
		expect(find('link').hidden).toBe(false);
		expect(find('link').textContent).toBe('WhatsApp: 1 nuevo');
		expect(find('badge').hidden).toBe(false);
		expect(find('count').textContent).toBe('1');
		expect(document.title).toBe('(1) Invitados');

		answer = { status: 200, unread: 0 };
		window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT));
		await pass(0);
		expect(find('link').hidden).toBe(true);
		expect(document.title).toBe('Invitados');
	});

	it('keeps what it showed when the network fails, and says when the session ended', async () => {
		await start({ status: 200, unread: 120 });
		expect(find('link').textContent).toBe('WhatsApp: 99+ nuevos');
		for (const status of [0, 500]) {
			answer = { status };
			await pass(MINUTE);
			expect(find('link').textContent).toBe('WhatsApp: 99+ nuevos');
		}
		answer = { status: 401 };
		await pass(MINUTE);
		expect(find('link').textContent).toBe('Sesión cerrada: entre de nuevo');
		expect(find('badge').hidden).toBe(true);
		expect(document.title).toBe('(Sesión cerrada) Invitados');
	});

	it('works on the inbox page, which has no link of its own', async () => {
		find('link').remove();
		await start({ status: 200, unread: 2 });
		expect(find('count').textContent).toBe('2');
		expect(document.title).toBe('(2) Invitados');
	});
});

/** @jest-environment node */
import { readFileSync } from 'node:fs';
import { BlobWriter, TextReader, ZipWriter } from '@zip.js/zip.js';
import { readChatFile } from '@/lib/commercial/chats/chat-file';
import {
	identifyChat,
	proposeBusinessSender,
	summarizeChat,
} from '@/lib/commercial/chats/chat-summary';
import { findTopics } from '@/lib/commercial/chats/chat-topics';
import { conversationIssues, LeadConversationSchema } from '@/lib/commercial/chats/conversation';
import { parseWhatsAppExport, type ChatMessage } from '@/lib/commercial/chats/whatsapp-export';
import { AFTER_THE_CHATS, ANDROID_CHAT, IPHONE_CHAT } from './chat-samples';

function read(text: string, now = AFTER_THE_CHATS): ChatMessage[] {
	const chat = parseWhatsAppExport(text, now);
	if (!chat.ok) throw new Error(`Not read: ${chat.reason}`);
	return chat.messages;
}

async function zip(files: Record<string, string>, name = 'chat.zip'): Promise<File> {
	const writer = new ZipWriter(new BlobWriter('application/zip'), { useWebWorkers: false });
	for (const [path, text] of Object.entries(files)) await writer.add(path, new TextReader(text));
	return new File([await writer.close()], name);
}

const ANDROID_SUMMARY = {
	channel: 'whatsapp',
	firstMessageAt: '2026-10-12T22:40:00.000Z',
	lastMessageAt: '2026-10-13T16:15:00.000Z',
	lastSender: 'business',
	lastCustomerMessageAt: '2026-10-12T23:02:00.000Z',
	handoffAt: '2026-10-12T23:00:00.000Z',
	handoffReplyAt: '2026-10-13T16:15:00.000Z',
	topics: ['price', 'style', 'audio'],
};
const IPHONE_SUMMARY = {
	channel: 'whatsapp',
	firstMessageAt: '2026-11-06T01:20:00.000Z',
	lastMessageAt: '2026-11-06T01:40:00.000Z',
	lastSender: 'customer',
	lastCustomerMessageAt: '2026-11-06T01:40:00.000Z',
	handoffAt: '2026-11-06T01:32:00.000Z',
	handoffReplyAt: null,
	topics: ['demos', 'demo_not_opening', 'audio', 'referral', 'event_soon', 'event_without_demo'],
};

describe('an exported chat becomes its summary', () => {
	const cases = [
		['Android', ANDROID_CHAT, 'Chat de WhatsApp con +52 667 555 0101.txt', ANDROID_SUMMARY],
		['iPhone', IPHONE_CHAT, '_chat.txt', IPHONE_SUMMARY],
	] as const;

	it.each(cases)('%s, as .txt and inside a .zip', async (_phone, text, name, expected) => {
		const files = [
			new File([text], name),
			await zip({ [name]: text, 'PTT-20261012-WA0003.opus': 'x', 'notas.txt': 'otra cosa' }),
		];
		for (const file of files) {
			const messages = read((await readChatFile(file)) ?? '');
			const business = proposeBusinessSender(messages);
			expect(business).toBe('Celebra-me');
			const summary = summarizeChat(messages, business ?? '');
			expect(summary).toEqual(expected);
			expect(conversationIssues(summary, AFTER_THE_CHATS)).toEqual([]);
		}
	});

	it('lets the owner say who the business is', () => {
		const summary = summarizeChat(read(IPHONE_CHAT), 'Ana Prueba');
		expect(summary).toMatchObject({
			lastSender: 'business',
			handoffAt: null,
			topics: ['demos'],
		});
	});
});

describe('formats of the phones', () => {
	const instant = (line: string) => read(line)[0].at.toISOString();

	it.each([
		['12/10/26, 3:45 p. m. - Ana: Hola', '2026-10-12T22:45:00.000Z'],
		['12/10/26, 15:45 - Ana: Hola', '2026-10-12T22:45:00.000Z'],
		['12/10/2026 3:45 pm - Ana: Hola', '2026-10-12T22:45:00.000Z'],
		['12-10-26, 12:05 a.m. - Ana: Hola', '2026-10-12T07:05:00.000Z'],
		['12.10.26, 12:05 p. m. - Ana: Hola', '2026-10-12T19:05:00.000Z'],
		['[12/10/26, 3:45:59 p. m.] Ana: Hola', '2026-10-12T22:45:00.000Z'],
		['[12/10/26 15:45:59] Ana: Hola', '2026-10-12T22:45:00.000Z'],
	])('%s', (line, expected) => {
		expect(instant(line)).toBe(expected);
	});

	it('joins the lines of a message and skips the notices', () => {
		const messages = read(ANDROID_CHAT);
		expect(messages).toHaveLength(7);
		expect(messages[1].text).toBe('¡Hola! Con gusto.\nLa fecha de tu evento:\n¿cuál es?');
	});

	it('never adds the lines of a notice to the message before it', () => {
		const messages = read(
			'12/10/26, 15:45 - Ana: Hola\n12/10/26, 15:46 - Cambió el código de seguridad\nsegunda línea',
		);
		expect(messages.map((message) => message.text)).toEqual(['Hola']);
	});

	it.each([
		['another text', 'Lista del súper\nleche: 2'],
		['nothing', '  \n'],
		['month/day dates', '10/25/26, 3:45 PM - Ana: Hola'],
		['a day that does not exist', '31/02/26, 15:45 - Ana: Hola'],
		['a date in the future', '12/10/27, 15:45 - Ana: Hola'],
		[
			'dates that jump back, as month/day dates do',
			'10/11/26, 15:45 - Ana: Hola\n11/05/26, 15:45 - Ana: Hola',
		],
	])('refuses %s', (_name, text) => {
		expect(parseWhatsAppExport(text, AFTER_THE_CHATS)).toEqual({ ok: false, reason: 'format' });
	});

	it('says when nobody wrote anything', () => {
		expect(
			parseWhatsAppExport(
				'12/10/26, 15:45 - Los mensajes están cifrados de extremo a extremo.',
				AFTER_THE_CHATS,
			),
		).toEqual({ ok: false, reason: 'empty' });
	});

	it('refuses files that hold no chat', async () => {
		expect(await readChatFile(await zip({ 'foto.jpg': 'x' }))).toBeNull();
		expect(await readChatFile(await zip({ 'a.txt': 'x', 'b.txt': 'y' }))).toBeNull();
		expect(await readChatFile(new File(['no es un zip'], 'chat.zip'))).toBeNull();
		expect(await readChatFile(new File(['x'], 'chat.pdf'))).toBeNull();
	});
});

describe('answer after the handoff', () => {
	const at = (minute: number, sender: string, text: string): ChatMessage => ({
		at: new Date(Date.UTC(2026, 9, 12, 18, minute)),
		sender,
		text,
	});

	it('counts from the last handoff', () => {
		const summary = summarizeChat(
			[
				at(0, 'Ana', 'Hola'),
				at(1, 'Negocio', 'Te paso con un asesor'),
				at(2, 'Negocio', 'Ya estoy aquí'),
				at(3, 'Ana', 'Otra duda'),
				at(4, 'Negocio', 'Le paso con una asesora'),
			],
			'Negocio',
		);
		expect(summary.handoffAt).toBe('2026-10-12T18:04:00.000Z');
		expect(summary.handoffReplyAt).toBeNull();
	});

	it('does not take the words of the customer as a handoff', () => {
		const messages = [at(0, 'Ana', '¿Me pasas con un asesor?'), at(1, 'Luis', 'Hola')];
		expect(proposeBusinessSender(messages)).toBeNull();
		expect(summarizeChat(messages, 'Luis').handoffAt).toBeNull();
	});
});

describe('topics', () => {
	const topics = (text: string) =>
		findTopics([{ at: new Date('2026-12-22T18:00:00Z'), sender: 'Ana', text }]);

	it.each([
		['¿Cuánto cuesta?', ['price']],
		['¿Qué costo tiene y cuánto tardan?', ['price', 'delivery_time']],
		['Quiero algo elegante en tonos verdes', ['style']],
		['¿Tienen ejemplos?', ['demos']],
		['No me abre el enlace', ['demo_not_opening']],
		['No puedo abrir la demo', ['demos', 'demo_not_opening']],
		['¿En cuántos días la entregan?', ['delivery_time']],
		['IMG-20261222-WA0001.jpg (archivo adjunto)', []],
		['<adjunto: 00000012-AUDIO-2026-12-22-10-00-00.opus>', ['audio']],
		['Me recomendaron con ustedes', ['referral']],
		['¿Cuál me recomiendas?', []],
		['Es el 29 de diciembre', ['event_soon']],
		['Es el 30 de diciembre', []],
		['Será el 28/12', ['event_soon']],
		['Es el 2 de enero', []],
		['La fiesta es este sábado', ['event_soon']],
		['La fiesta es en la mañana', []],
		['Es para una primera comunión', ['event_without_demo']],
		['Hola, buenas tardes', []],
	])('%s', (text, expected) => {
		expect(topics(text)).toEqual(expected);
	});

	it('looks at the next year when the date is in January', () => {
		const message = {
			at: new Date('2026-12-28T18:00:00Z'),
			sender: 'Ana',
			text: 'Es el 2 de enero',
		};
		expect(findTopics([message])).toEqual(['event_soon']);
	});
});

describe('who the chat belongs to', () => {
	it('reads the folio, the phone and the ad code', () => {
		expect(identifyChat(read(ANDROID_CHAT), 'Celebra-me', 'x.txt', ['A07'])).toEqual({
			leadCodes: ['CM-PRUEB1'],
			phone: '+526675550101',
			name: null,
			adCode: 'A07',
		});
	});

	it.each([
		['Chat de WhatsApp con +52 1 667 555 0101.txt', '+526675550101'],
		['WhatsApp Chat - +52 667 555 0101.zip', '+526675550101'],
		['Chat de WhatsApp con Ana Prueba.txt', null],
	])('%s', (fileName, phone) => {
		const identity = identifyChat(read(IPHONE_CHAT), 'Celebra-me', fileName, []);
		expect(identity).toMatchObject({ phone, name: 'Ana Prueba', leadCodes: [], adCode: null });
	});

	it('does not take part of a folio as an ad code', () => {
		const messages = read('12/10/26, 15:45 - Ana: Folio CM-A07XYZ');
		expect(identifyChat(messages, 'Celebra-me', '', ['A07XYZ']).adCode).toBeNull();
	});
});

describe('what the server accepts', () => {
	const summary = { leadId: 'd1000000-0000-4000-8000-000000000001', ...ANDROID_SUMMARY };

	it('takes the summary and puts the topics in order', () => {
		const parsed = LeadConversationSchema.parse({
			...summary,
			topics: ['audio', 'price', 'price'],
		});
		expect(parsed.topics).toEqual(['price', 'audio']);
	});

	it.each([
		['the text of a message', { messages: ['Hola'] }],
		['a note', { note: 'Hola' }],
		['free text as a topic', { topics: ['Hola, buenas tardes'] }],
		['a last message before the first', { lastMessageAt: '2026-10-01T00:00:00Z' }],
		['an answer without a handoff', { handoffAt: null }],
		['a customer who wrote last at another time', { lastSender: 'customer' }],
		['a message in the future', { lastMessageAt: '2099-01-01T00:00:00Z' }],
	])('refuses %s', (_name, change) => {
		expect(LeadConversationSchema.safeParse({ ...summary, ...change }).success).toBe(false);
	});
});

it('the topics of the code and of the database are the same', () => {
	const sql = readFileSync('supabase/migrations/20261222120000_lead_conversations.sql', 'utf8');
	const list = /topics <@ array\[([^\]]+)\]/.exec(sql)?.[1] ?? '';
	expect([...list.matchAll(/'([a-z_]+)'/g)].map(([, topic]) => topic)).toEqual(
		jest.requireActual('@/lib/commercial/chats/conversation').CONVERSATION_TOPICS,
	);
});

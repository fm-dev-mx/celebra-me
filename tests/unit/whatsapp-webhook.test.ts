/** @jest-environment node */
import { createHmac } from 'node:crypto';
import type { APIContext } from 'astro';

jest.mock('@/lib/server/env', () => ({ getEnv: jest.fn() }));
jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));
jest.mock('@/lib/whatsapp/media.service', () => ({
	archiveReceivedWhatsAppMedia: jest.fn(async () => undefined),
}));

import { getEnv } from '@/lib/server/env';
import { supabaseRestRequest, type SupabaseRequestOptions } from '@/lib/server/supabase';
import { archiveReceivedWhatsAppMedia } from '@/lib/whatsapp/media.service';
import { GET, POST } from '@/pages/api/webhooks/whatsapp';

const archive = archiveReceivedWhatsAppMedia as jest.MockedFunction<
	typeof archiveReceivedWhatsAppMedia
>;

const APP_SECRET = 'app-secret-for-tests';
const VERIFY_TOKEN = 'verify-token-for-tests';
const ENDPOINT = 'https://www.celebra-me.com/api/webhooks/whatsapp';
const PHONE = '5215500000101';

const env = getEnv as jest.MockedFunction<typeof getEnv>;
const request = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

let secrets: Record<string, string>;
/** Same uniqueness the tables enforce; `supabase/tests/whatsapp_inbox.test.sql` proves the real one. */
let messages: Map<string, Record<string, unknown>>;
let statuses: Map<string, Record<string, unknown>>;
let logs: jest.SpyInstance[];

async function fakeDatabase({ pathWithQuery, body }: SupabaseRequestOptions): Promise<unknown> {
	const row = body as Record<string, unknown>;
	if (pathWithQuery === 'rpc/store_whatsapp_message') {
		const wamid = String(row.p_wamid);
		const inserted = !messages.has(wamid);
		if (inserted) messages.set(wamid, row);
		return { conversation_id: 'c1', message_id: 'm1', inserted };
	}
	const key = `${row.wamid}:${row.status}`;
	if (statuses.has(key)) return [];
	statuses.set(key, row);
	return [{ wamid: row.wamid }];
}

const textMessage = (id: string, timestamp = '1798538400', extra: object = {}) => ({
	from: PHONE,
	from_user_id: 'MX.100',
	id,
	timestamp,
	type: 'text',
	text: { body: 'Hola, quiero una invitación' },
	...extra,
});

const status = (id: string, name: string, extra: object = {}) => ({
	id,
	status: name,
	timestamp: '1798538401',
	recipient_id: PHONE,
	recipient_user_id: 'MX.100',
	...extra,
});

const payload = (value: object, field = 'messages') => ({
	object: 'whatsapp_business_account',
	entry: [
		{
			id: 'waba',
			changes: [
				{
					field,
					value: {
						contacts: [{ profile: { name: 'Ana' }, wa_id: PHONE, user_id: 'MX.100' }],
						...value,
					},
				},
			],
		},
	],
});

const sign = (body: string, secret = APP_SECRET) =>
	`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

const waitUntil = jest.fn();

async function post(body: string, signature: string | null = sign(body)): Promise<Response> {
	const headers = new Headers({ 'Content-Type': 'application/json' });
	if (signature !== null) headers.set('X-Hub-Signature-256', signature);
	return await POST({
		request: new Request(ENDPOINT, { method: 'POST', headers, body }),
		locals: { cfContext: { waitUntil } },
	} as unknown as APIContext);
}

const send = (value: object, field?: string) => post(JSON.stringify(payload(value, field)));

async function verify(params: Record<string, string>): Promise<Response> {
	const url = new URL(`${ENDPOINT}?${new URLSearchParams(params)}`);
	return await GET({ url } as unknown as APIContext);
}

const handshake = {
	'hub.mode': 'subscribe',
	'hub.verify_token': VERIFY_TOKEN,
	'hub.challenge': '1158201444',
};

beforeEach(() => {
	secrets = { WHATSAPP_APP_SECRET: APP_SECRET, WHATSAPP_VERIFY_TOKEN: VERIFY_TOKEN };
	env.mockImplementation((name) => secrets[name] ?? '');
	messages = new Map();
	statuses = new Map();
	request.mockReset().mockImplementation(fakeDatabase as typeof supabaseRestRequest);
	waitUntil.mockReset();
	archive.mockClear();
	logs = (['info', 'warn', 'error', 'log'] as const).map((level) =>
		jest.spyOn(console, level).mockImplementation(() => undefined),
	);
});

afterEach(() => {
	const logged = JSON.stringify(logs.flatMap((spy) => spy.mock.calls));
	for (const spy of logs) spy.mockRestore();
	for (const secret of [PHONE, '5500000101', 'Hola', 'Ana', 'wamid', APP_SECRET, VERIFY_TOKEN]) {
		expect(logged).not.toContain(secret);
	}
});

describe('WhatsApp webhook verification', () => {
	it('returns the challenge as plain text', async () => {
		const response = await verify(handshake);
		expect(response.status).toBe(200);
		expect(response.headers.get('content-type')).toContain('text/plain');
		expect(await response.text()).toBe('1158201444');
	});

	it.each([
		['another token', { ...handshake, 'hub.verify_token': 'other' }],
		['another mode', { ...handshake, 'hub.mode': 'unsubscribe' }],
		['no challenge', { ...handshake, 'hub.challenge': '' }],
		['no parameters', {}],
	])('rejects %s', async (_case, params) => {
		expect((await verify(params as Record<string, string>)).status).toBe(403);
	});
});

describe('WhatsApp webhook without secrets', () => {
	it.each(['WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'])(
		'stays closed when %s is missing',
		async (name) => {
			secrets[name] = '  ';
			expect((await verify(handshake)).status).toBe(503);
			expect((await send({ messages: [textMessage('wamid.1')] })).status).toBe(503);
			expect(request).not.toHaveBeenCalled();
		},
	);
});

describe('WhatsApp webhook signature', () => {
	const body = JSON.stringify(payload({ messages: [textMessage('wamid.1')] }));

	it.each([
		['missing', null],
		['malformed', 'sha256=abc'],
		['made with another secret', sign(body, 'other-secret')],
		['of another body', sign(`${body} `)],
	])('rejects a signature that is %s', async (_case, signature) => {
		expect((await post(body, signature)).status).toBe(401);
		expect(request).not.toHaveBeenCalled();
	});

	it('checks the raw bytes, not the parsed JSON', async () => {
		const spaced = JSON.stringify(payload({ messages: [textMessage('wamid.1')] }), null, 3);
		expect((await post(spaced)).status).toBe(200);
		expect((await post(spaced, sign(body))).status).toBe(401);
	});

	it('rejects a signed body that is not JSON', async () => {
		expect((await post('not json')).status).toBe(400);
	});

	it('accepts up to 3 MB', async () => {
		const padding = ' '.repeat(3 * 1024 * 1024 - Buffer.byteLength(body));
		expect((await post(`${body}${padding}`)).status).toBe(200);
		expect((await post(`${body}${padding} `)).status).toBe(413);
		expect(messages.size).toBe(1);
	});
});

describe('WhatsApp webhook storage', () => {
	it('stores a message with the phone that links it to a customer or lead', async () => {
		expect((await send({ messages: [textMessage('wamid.1')] })).status).toBe(200);
		expect(messages.get('wamid.1')).toEqual({
			p_user_id: 'MX.100',
			p_wamid: 'wamid.1',
			p_direction: 'inbound',
			p_message_type: 'text',
			p_sent_at: new Date(1798538400 * 1000).toISOString(),
			p_body: 'Hola, quiero una invitación',
			p_content: {},
			p_phone_e164: '+525500000101',
			p_profile_name: 'Ana',
		});
	});

	it('stores a repeated webhook once and still answers 200', async () => {
		const value = { messages: [textMessage('wamid.1')], statuses: [status('wamid.2', 'read')] };
		expect((await send(value)).status).toBe(200);
		expect((await send(value)).status).toBe(200);
		expect(messages.size).toBe(1);
		expect(statuses.size).toBe(1);
	});

	it('accepts webhooks out of order, each with the time Meta reports', async () => {
		await send({ statuses: [status('wamid.9', 'read')] });
		await send({ statuses: [status('wamid.9', 'sent', { timestamp: '1798538390' })] });
		await send({ messages: [textMessage('wamid.2', '1798538500')] });
		await send({ messages: [textMessage('wamid.1', '1798538400')] });
		expect([...statuses.keys()]).toEqual(['wamid.9:read', 'wamid.9:sent']);
		expect(
			String(messages.get('wamid.1')?.p_sent_at) < String(messages.get('wamid.2')?.p_sent_at),
		).toBe(true);
	});

	it('stores the four delivery statuses, the error of a failure, and no other status', async () => {
		const names = ['sent', 'delivered', 'read', 'failed'];
		await send({
			statuses: [
				...names.map((name) =>
					status('wamid.3', name, {
						errors: name === 'failed' ? [{ code: 131031, title: 'Locked' }] : undefined,
					}),
				),
				status('wamid.3', 'played'),
			],
		});
		expect([...statuses.keys()]).toEqual(names.map((name) => `wamid.3:${name}`));
		expect(statuses.get('wamid.3:failed')).toMatchObject({
			user_id: 'MX.100',
			error_code: 131031,
			error_title: 'Locked',
		});
	});

	it('stores a person who hides the phone, with the user_id from either place', async () => {
		const contacts = [{ profile: { name: 'Ana' }, user_id: 'MX.200' }];
		await send({
			contacts,
			messages: [
				textMessage('wamid.1', undefined, { from: undefined, from_user_id: 'MX.200' }),
				textMessage('wamid.2', undefined, { from: undefined, from_user_id: undefined }),
			],
		});
		for (const id of ['wamid.1', 'wamid.2']) {
			expect(messages.get(id)).toMatchObject({
				p_user_id: 'MX.200',
				p_phone_e164: null,
				p_profile_name: 'Ana',
			});
		}
	});

	it('takes the user_id of the only contact when its phone is written differently', async () => {
		await send({
			messages: [
				textMessage('wamid.1', undefined, {
					from: '525500000101',
					from_user_id: undefined,
				}),
			],
		});
		expect(messages.get('wamid.1')).toMatchObject({ p_user_id: 'MX.100' });
	});

	it('uses the phone when Meta sends no user_id', async () => {
		await send({
			contacts: [{ wa_id: PHONE }],
			messages: [textMessage('wamid.1', undefined, { from_user_id: undefined })],
		});
		expect(messages.get('wamid.1')).toMatchObject({ p_user_id: PHONE });
	});

	it('keeps the caption, the media id, the tapped button and the ad of origin', async () => {
		await send({
			messages: [
				textMessage('wamid.1', undefined, {
					type: 'image',
					text: undefined,
					image: { id: 'media-1', caption: 'Mi vestido' },
					referral: { source_id: 'ad-1' },
				}),
				textMessage('wamid.2', undefined, {
					type: 'interactive',
					text: undefined,
					interactive: { type: 'button_reply', button_reply: { id: 'x', title: 'Sí' } },
				}),
			],
		});
		expect(messages.get('wamid.1')).toMatchObject({
			p_body: 'Mi vestido',
			p_content: { image: { id: 'media-1' }, referral: { source_id: 'ad-1' } },
		});
		expect(messages.get('wamid.2')).toMatchObject({ p_body: 'Sí' });
	});

	it('archives photos, audios and videos after the response, and only once they are stored', async () => {
		const media = (id: string, type: string) =>
			textMessage(id, undefined, { type, text: undefined, [type]: { id: `file-${id}` } });
		const value = {
			messages: [
				media('wamid.1', 'image'),
				media('wamid.2', 'audio'),
				media('wamid.3', 'video'),
				media('wamid.5', 'document'),
				textMessage('wamid.4'),
			],
		};
		request.mockRejectedValueOnce(new Error('database down'));
		expect((await send(value)).status).toBe(500);
		expect(archive).not.toHaveBeenCalled();

		expect((await send(value)).status).toBe(200);
		expect(archive).toHaveBeenCalledWith(['wamid.1', 'wamid.2', 'wamid.3']);
		expect(waitUntil).toHaveBeenCalledTimes(1);
	});

	it('removes characters Postgres rejects', async () => {
		await send({
			messages: [textMessage('wamid.1', undefined, { text: { body: 'a\0b\ud800' } })],
		});
		expect(messages.get('wamid.1')).toMatchObject({ p_body: 'ab\ufffd' });
	});

	it('skips an incomplete message and stores the rest', async () => {
		const response = await send({
			messages: [textMessage('wamid.1', 'yesterday'), textMessage('wamid.2')],
		});
		expect(response.status).toBe(200);
		expect([...messages.keys()]).toEqual(['wamid.2']);
	});

	it('ignores other webhook fields', async () => {
		expect((await send({ messages: [textMessage('wamid.1')] }, 'account_update')).status).toBe(
			200,
		);
		expect(request).not.toHaveBeenCalled();
	});
});

describe('WhatsApp webhook answer', () => {
	afterEach(() => jest.useRealTimers());

	it('answers 5xx when storage fails, so Meta sends it again, and stores the rest', async () => {
		request.mockRejectedValueOnce(new Error(`Failing row contains (${PHONE}, Hola)`));
		const value = { messages: [textMessage('wamid.1'), textMessage('wamid.2')] };
		const response = await send(value);
		expect(response.status).toBe(500);
		expect(await response.text()).not.toContain(PHONE);
		expect([...messages.keys()]).toEqual(['wamid.2']);

		expect((await send(value)).status).toBe(200);
		expect(messages.size).toBe(2);
	});

	it('asks for a new delivery when storage is slow, and keeps one row if both attempts end', async () => {
		jest.useFakeTimers();
		let finish: () => void = () => undefined;
		request.mockImplementationOnce(
			(options) =>
				new Promise<unknown>((resolve) => {
					finish = () => resolve(fakeDatabase(options));
				}) as Promise<never>,
		);
		const value = { messages: [textMessage('wamid.1')] };
		const pending = send(value);
		await jest.advanceTimersByTimeAsync(3_000);
		expect((await pending).status).toBe(503);
		expect(messages.size).toBe(0);
		expect(waitUntil).toHaveBeenCalledTimes(1);

		finish();
		await waitUntil.mock.calls[0]?.[0];
		expect(messages.has('wamid.1')).toBe(true);
		expect((await send(value)).status).toBe(200);
		expect(messages.size).toBe(1);
	});

	it('never acknowledges a message while the database hangs', async () => {
		jest.useFakeTimers();
		request.mockImplementation(
			() =>
				new Promise((_resolve, reject) => {
					setTimeout(() => reject(new Error('timeout')), 10_000);
				}) as Promise<never>,
		);
		const value = { messages: [textMessage('wamid.1')] };
		const pending = send(value);
		await jest.advanceTimersByTimeAsync(3_000);
		expect((await pending).status).toBe(503);
		await jest.advanceTimersByTimeAsync(10_000);
		await waitUntil.mock.calls[0]?.[0];
		expect(request).toHaveBeenCalledTimes(1);

		request.mockImplementation(fakeDatabase as typeof supabaseRestRequest);
		expect((await send(value)).status).toBe(200);
		expect(messages.has('wamid.1')).toBe(true);
	});
});

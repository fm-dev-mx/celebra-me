jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	attachWhatsAppMediaReference,
	deleteWhatsAppChats,
	exportWhatsAppChats,
	findOutboundMessageByClientRequestId,
	getWhatsAppConversationById,
	listWhatsAppConversations,
	markWhatsAppConversationRead,
	readWhatsAppThread,
	storeWhatsAppMessage,
	storeWhatsAppStatus,
	whatsAppPhoneToE164,
} from '@/lib/whatsapp/inbox.repository';

const request = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

const messageRow = (id: string, direction: 'inbound' | 'outbound') => ({
	id,
	wamid: `wamid.${id}==`,
	direction,
	message_type: 'text',
	body: 'Hola',
	content: {},
	sent_at: '2026-12-29T10:00:00+00:00',
	created_at: '2026-12-29T10:00:01.123456+00:00',
});

describe('WhatsApp inbox repository', () => {
	beforeEach(() => request.mockReset());
	afterEach(() => {
		for (const [options] of request.mock.calls) expect(options.useServiceRole).toBe(true);
	});

	it.each([
		['5215500000101', '+525500000101'],
		['525500000101', '+525500000101'],
		['+52 55 0000 0101', '+525500000101'],
		['12025550101', '+12025550101'],
		['', undefined],
		['123', undefined],
		[undefined, undefined],
	])('normalizes the phone %s to %s', (phone, expected) => {
		expect(whatsAppPhoneToE164(phone)).toBe(expected);
	});

	it('stores a message with the phone in the format customers use', async () => {
		request.mockResolvedValue({ conversation_id: 'c1', message_id: 'm1', inserted: true });

		await expect(
			storeWhatsAppMessage({
				userId: 'wa-1',
				wamid: 'wamid.1',
				direction: 'inbound',
				messageType: 'text',
				sentAt: '2026-12-29T10:00:00Z',
				body: 'Hola',
				phone: '5215500000101',
			}),
		).resolves.toEqual({ conversationId: 'c1', messageId: 'm1', inserted: true });
		expect(request).toHaveBeenCalledWith({
			pathWithQuery: 'rpc/store_whatsapp_message',
			method: 'POST',
			useServiceRole: true,
			body: {
				p_user_id: 'wa-1',
				p_wamid: 'wamid.1',
				p_direction: 'inbound',
				p_message_type: 'text',
				p_sent_at: '2026-12-29T10:00:00Z',
				p_body: 'Hola',
				p_content: {},
				p_phone_e164: '+525500000101',
				p_profile_name: null,
			},
		});
	});

	it('stores a message of a person without a phone', async () => {
		request.mockResolvedValue({ conversation_id: 'c1', message_id: 'm1', inserted: false });

		await expect(
			storeWhatsAppMessage({
				userId: 'wa-1',
				wamid: 'wamid.1',
				direction: 'inbound',
				messageType: 'text',
				sentAt: '2026-12-29T10:00:00Z',
			}),
		).resolves.toMatchObject({ inserted: false });
		expect(request.mock.calls[0]![0].body).toMatchObject({ p_phone_e164: null, p_body: null });
	});

	it('reports a repeated status as not inserted', async () => {
		const status = {
			wamid: 'wamid.1',
			status: 'read',
			userId: 'wa-1',
			occurredAt: '2026-12-29T10:00:00Z',
		} as const;
		request.mockResolvedValueOnce([{ wamid: 'wamid.1' }]).mockResolvedValueOnce([]);

		await expect(storeWhatsAppStatus(status)).resolves.toEqual({ inserted: true });
		await expect(storeWhatsAppStatus(status)).resolves.toEqual({ inserted: false });
		expect(request).toHaveBeenLastCalledWith(
			expect.objectContaining({
				pathWithQuery: 'whatsapp_message_statuses?on_conflict=wamid,status&select=wamid',
				prefer: 'resolution=ignore-duplicates,return=representation',
			}),
		);
	});

	it('lists chats by last message and continues after the last one of a page', async () => {
		request.mockResolvedValue([
			{
				id: 'c1',
				user_id: 'wa-1',
				phone_e164: null,
				profile_name: 'Ana',
				customer_id: null,
				lead_id: null,
				last_message_at: '2026-12-29T10:00:00+00:00',
				last_inbound_at: null,
				unread_count: 2,
			},
		]);

		const [chat] = await listWhatsAppConversations();
		expect(chat).toEqual({
			id: 'c1',
			userId: 'wa-1',
			phoneE164: null,
			profileName: 'Ana',
			customerId: null,
			leadId: null,
			lastMessageAt: '2026-12-29T10:00:00+00:00',
			lastInboundAt: null,
			unreadCount: 2,
		});
		expect(request.mock.calls[0]![0].pathWithQuery).not.toContain('&or=');

		await listWhatsAppConversations(chat);
		const path = request.mock.calls[1]![0].pathWithQuery;
		expect(path).toContain('order=last_message_at.desc,id.desc&limit=50');
		// An unescaped + would reach the database as a space.
		expect(path).not.toContain('+');
		expect(decodeURIComponent(path)).toContain(
			'or=(last_message_at.lt."2026-12-29T10:00:00+00:00",and(last_message_at.eq."2026-12-29T10:00:00+00:00",id.lt."c1"))',
		);
	});

	it('reads a thread and attaches statuses only to the messages Celebra-me sent', async () => {
		request
			.mockResolvedValueOnce([messageRow('m2', 'outbound'), messageRow('m1', 'inbound')])
			.mockResolvedValueOnce([
				{
					wamid: 'wamid.m2==',
					status: 'failed',
					occurred_at: '2026-12-29T10:00:02+00:00',
					error_code: 131031,
					error_title: 'Account locked',
				},
			]);

		const thread = await readWhatsAppThread('c1');
		expect(thread.map((message) => [message.id, message.statuses])).toEqual([
			[
				'm2',
				[
					{
						status: 'failed',
						occurredAt: '2026-12-29T10:00:02+00:00',
						errorCode: 131031,
						errorTitle: 'Account locked',
					},
				],
			],
			['m1', []],
		]);
		expect(decodeURIComponent(request.mock.calls[1]![0].pathWithQuery)).toContain(
			'wamid=in.("wamid.m2==")',
		);
	});

	it('does not ask for statuses when the page has no sent message', async () => {
		request.mockResolvedValueOnce([messageRow('m1', 'inbound')]);

		await readWhatsAppThread('c1', {
			sentAt: '2026-12-30T10:00:00+00:00',
			createdAt: '2026-12-30T10:00:01+00:00',
		});
		expect(request).toHaveBeenCalledTimes(1);
		expect(decodeURIComponent(request.mock.calls[0]![0].pathWithQuery)).toContain(
			'created_at.lt."2026-12-30T10:00:01+00:00"',
		);
	});

	it('marks a chat as read up to the newest message on screen', async () => {
		request.mockResolvedValue(1);

		await expect(markWhatsAppConversationRead('c1', '2026-12-29T10:00:01Z')).resolves.toBe(1);
		expect(request.mock.calls[0]![0]).toMatchObject({
			pathWithQuery: 'rpc/mark_whatsapp_conversation_read',
			body: { p_conversation_id: 'c1', p_through: '2026-12-29T10:00:01Z' },
		});
	});

	it('exports and deletes one person by user_id or by phone', async () => {
		request.mockResolvedValue({});

		await exportWhatsAppChats({ userId: 'wa-1' });
		await deleteWhatsAppChats({ phone: '5215500000101' });
		expect(
			request.mock.calls.map(([options]) => [options.pathWithQuery, options.body]),
		).toEqual([
			['rpc/export_whatsapp_chats', { p_user_id: 'wa-1' }],
			['rpc/delete_whatsapp_chats', { p_phone_e164: '+525500000101' }],
		]);
	});

	it.each([
		['55 0000 0101', '+525500000101'],
		['5500000101', '+525500000101'],
		['+65 0000 0101', '+6500000101'],
	])('reads the typed phone %s as %s in a privacy request', async (phone, expected) => {
		request.mockResolvedValue({});

		await exportWhatsAppChats({ phone });
		await deleteWhatsAppChats({ phone });
		expect(request.mock.calls.map(([options]) => options.body)).toEqual([
			{ p_phone_e164: expected },
			{ p_phone_e164: expected },
		]);
	});

	it('refuses a privacy request with an unusable phone instead of reporting zero rows', async () => {
		await expect(deleteWhatsAppChats({ phone: '123' })).rejects.toThrow('not a valid');
		await expect(exportWhatsAppChats({ phone: '' })).rejects.toThrow('not a valid');
		expect(request).not.toHaveBeenCalled();
	});

	it('reads a single conversation by id and finds an outbound message by clientRequestId', async () => {
		request.mockResolvedValueOnce([
			{
				id: 'c1',
				user_id: 'wa-1',
				phone_e164: '+525500000101',
				profile_name: 'Ana',
				customer_id: null,
				lead_id: null,
				last_message_at: '2026-12-29T10:00:00+00:00',
				last_inbound_at: '2026-12-29T10:00:00+00:00',
				unread_count: 1,
			},
		]);
		await expect(getWhatsAppConversationById('c1')).resolves.toMatchObject({
			id: 'c1',
			lastInboundAt: '2026-12-29T10:00:00+00:00',
		});

		request.mockResolvedValueOnce([messageRow('m-out', 'outbound')]).mockResolvedValueOnce([
			{
				wamid: 'wamid.m-out==',
				status: 'sent',
				occurred_at: '2026-12-29T10:00:02+00:00',
				error_code: null,
				error_title: null,
			},
		]);
		await expect(
			findOutboundMessageByClientRequestId('c1', 'req-12345678'),
		).resolves.toMatchObject({
			id: 'm-out',
			wamid: 'wamid.m-out==',
			statuses: [{ status: 'sent' }],
		});
	});

	it('merges private media metadata into an existing message content object', async () => {
		request
			.mockResolvedValueOnce([{ content: { media_id: 'm-1' } }])
			.mockResolvedValueOnce([{ wamid: 'wamid.in.1' }]);

		await expect(
			attachWhatsAppMediaReference('wamid.in.1', {
				mediaId: 'm-1',
				objectKey: 'whatsapp-media/11111111-1111-4111-8111-111111111111/m-1-aaa.jpg',
				mimeType: 'image/jpeg',
				size: 1024,
				sha256: 'a'.repeat(64),
				storedAt: '2026-12-29T10:00:00.000Z',
				expiresAt: '2027-12-29T10:00:00.000Z',
			}),
		).resolves.toBe(true);
		expect(request.mock.calls[1]![0]).toMatchObject({
			method: 'PATCH',
			body: {
				content: {
					media_id: 'm-1',
					stored_media: {
						media_id: 'm-1',
						mime_type: 'image/jpeg',
					},
				},
			},
		});
	});
});

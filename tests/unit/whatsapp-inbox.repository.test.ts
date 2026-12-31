jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	attachWhatsAppMediaReference,
	deleteWhatsAppChats,
	deleteWhatsAppConversationWithoutInbound,
	deleteWhatsAppMessage,
	exportWhatsAppChats,
	findOutboundMessageByClientRequestId,
	findWhatsAppMessageAttachment,
	findWhatsAppMessagesByWamid,
	findWhatsAppReferral,
	getWhatsAppConversationById,
	countWhatsAppUnreadMessages,
	linkWhatsAppConversationToClient,
	listWhatsAppConversations,
	listWhatsAppFailedReplies,
	listWhatsAppReplyClocks,
	markWhatsAppConversationRead,
	readWhatsAppThread,
	storeWhatsAppMessage,
	storeWhatsAppStatus,
	whatsAppPhoneToE164,
	updateWhatsAppMessage,
} from '@/lib/whatsapp/inbox.repository';
import {
	installWhatsAppMediaBinding,
	resetWhatsAppMediaBindingForTests,
} from '@/lib/whatsapp/media-storage';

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
				whatsapp_messages: [
					{ wamid: 'wamid.a', direction: 'inbound', message_type: 'text', body: 'Hola' },
				],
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
			lastMessage: {
				wamid: 'wamid.a',
				direction: 'inbound',
				messageType: 'text',
				body: 'Hola',
			},
		});
		expect(request.mock.calls[0]![0].pathWithQuery).not.toContain('&or=');
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('whatsapp_messages.limit=1');

		await listWhatsAppConversations(chat);
		const path = request.mock.calls[1]![0].pathWithQuery;
		expect(path).toContain('order=last_message_at.desc,id.desc&limit=50');
		// An unescaped + would reach the database as a space.
		expect(path).not.toContain('+');
		expect(decodeURIComponent(path)).toContain(
			'or=(last_message_at.lt."2026-12-29T10:00:00+00:00",and(last_message_at.eq."2026-12-29T10:00:00+00:00",id.lt."c1"))',
		);
	});

	it.each([
		['Ana López', 'and=(or(profile_name.ilike."*Ana López*"))'],
		['614 123', 'and=(or(profile_name.ilike."*614 123*",phone_e164.ilike.*614123*))'],
		['a*b%c_d\\e,f)"g', 'and=(or(profile_name.ilike."*a b c d e,f)\\"g*"))'],
	])('looks for %s by name and by phone', async (search, filter) => {
		request.mockResolvedValue([]);
		await listWhatsAppConversations(undefined, search);
		const path = request.mock.calls[0]![0].pathWithQuery;
		expect(path).not.toContain('+');
		expect(decodeURIComponent(path)).toContain(`&${filter}`);
	});

	it('finds nothing, instead of every chat, when only wildcards are searched', async () => {
		request.mockResolvedValue([]);
		await listWhatsAppConversations(undefined, '%_*');
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('&id=is.null');
	});

	it('reads the quoted messages of one chat only, and asks nothing for none', async () => {
		expect(await findWhatsAppMessagesByWamid('c1', [])).toEqual([]);
		expect(request).not.toHaveBeenCalled();
		request.mockResolvedValue([
			{
				id: 'm1',
				wamid: 'wamid.a==',
				direction: 'outbound',
				message_type: 'text',
				body: 'Hola',
			},
		]);
		expect(await findWhatsAppMessagesByWamid('c1', ['wamid.a==', 'wamid.b'])).toEqual([
			{
				id: 'm1',
				wamid: 'wamid.a==',
				direction: 'outbound',
				messageType: 'text',
				body: 'Hola',
			},
		]);
		expect(decodeURIComponent(request.mock.calls[0]![0].pathWithQuery)).toContain(
			'conversation_id=eq.c1&wamid=in.("wamid.a==","wamid.b")&select=',
		);
	});

	it('links a client only to a chat that has none', async () => {
		request.mockResolvedValueOnce([{ id: 'c1' }]).mockResolvedValueOnce([]);
		await expect(linkWhatsAppConversationToClient('c1', { leadId: 'l1' })).resolves.toBe(true);
		await expect(linkWhatsAppConversationToClient('c1', { customerId: 'p1' })).resolves.toBe(
			false,
		);
		expect(request.mock.calls[0]![0]).toMatchObject({
			method: 'PATCH',
			body: { lead_id: 'l1' },
			pathWithQuery: expect.stringContaining('customer_id=is.null&lead_id=is.null'),
		});
		expect(request.mock.calls[1]![0].body).toEqual({ customer_id: 'p1' });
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
		request.mockResolvedValue([]);

		await exportWhatsAppChats({ userId: 'wa-1' });
		await deleteWhatsAppChats({ phone: '5215500000101' });
		expect(
			request.mock.calls.map(([options]) => [options.pathWithQuery, options.body]),
		).toEqual([
			['rpc/export_whatsapp_chats', { p_user_id: 'wa-1' }],
			['whatsapp_conversations?phone_e164=eq.%2B525500000101&select=id', undefined],
			['rpc/delete_whatsapp_chats', { p_phone_e164: '+525500000101' }],
		]);
	});

	it.each([
		['55 0000 0101', '+525500000101'],
		['5500000101', '+525500000101'],
		['+65 0000 0101', '+6500000101'],
	])('reads the typed phone %s as %s in a privacy request', async (phone, expected) => {
		request.mockResolvedValue([]);

		await exportWhatsAppChats({ phone });
		await deleteWhatsAppChats({ phone });
		expect(request.mock.calls.map(([options]) => options.body)).toEqual([
			{ p_phone_e164: expected },
			undefined,
			{ p_phone_e164: expected },
		]);
	});

	describe('private attachments in a privacy deletion', () => {
		const CHAT_ID = '11111111-1111-4111-8111-111111111111';
		const steps: string[] = [];
		const list = jest.fn();
		const bucket = {
			head: jest.fn(),
			get: jest.fn(),
			put: jest.fn(),
			list,
			delete: jest.fn(async (keys: string[]) => {
				steps.push(`delete ${keys.join()}`);
			}),
		};

		beforeEach(() => {
			steps.length = 0;
			list.mockReset().mockResolvedValue({ objects: [], truncated: false });
			request.mockImplementation(async ({ pathWithQuery }) => {
				steps.push(pathWithQuery.split('?')[0]!);
				return (
					pathWithQuery.startsWith('whatsapp_conversations?user_id=eq.wa-1&')
						? [{ id: CHAT_ID }]
						: []
				) as never;
			});
		});

		afterEach(() => resetWhatsAppMediaBindingForTests());

		it('deletes the files before the chat, and those archived meanwhile after it', async () => {
			installWhatsAppMediaBinding({ WHATSAPP_MEDIA: bucket });
			list.mockResolvedValueOnce({ objects: [{ key: 'first' }], truncated: false });
			list.mockResolvedValueOnce({ objects: [{ key: 'late' }], truncated: false });

			await deleteWhatsAppChats({ userId: 'wa-1' });
			expect(steps).toEqual([
				'whatsapp_conversations',
				'delete first',
				'rpc/delete_whatsapp_chats',
				'delete late',
			]);
			expect(list).toHaveBeenCalledWith(
				expect.objectContaining({ prefix: `whatsapp-media/${CHAT_ID}/` }),
			);
		});

		it('retries the second sweep once, because the request cannot be repeated', async () => {
			installWhatsAppMediaBinding({ WHATSAPP_MEDIA: bucket });
			list.mockResolvedValueOnce({ objects: [], truncated: false });
			list.mockRejectedValueOnce(new Error('R2 blip'));
			list.mockResolvedValueOnce({ objects: [{ key: 'late' }], truncated: false });
			await deleteWhatsAppChats({ userId: 'wa-1' });
			expect(steps.at(-1)).toBe('delete late');
		});

		it('keeps the chat when its files cannot be deleted', async () => {
			installWhatsAppMediaBinding({ WHATSAPP_MEDIA: bucket });
			list.mockRejectedValueOnce(new Error('R2 down'));
			await expect(deleteWhatsAppChats({ userId: 'wa-1' })).rejects.toThrow('R2 down');
			expect(steps).toEqual(['whatsapp_conversations']);
		});

		it('refuses without the bucket only when the person has stored files', async () => {
			await deleteWhatsAppChats({ userId: 'wa-1' });
			expect(steps).toContain('rpc/delete_whatsapp_chats');

			steps.length = 0;
			request.mockResolvedValueOnce([{ id: CHAT_ID }]).mockResolvedValueOnce([{ id: 'm1' }]);
			await expect(deleteWhatsAppChats({ userId: 'wa-1' })).rejects.toThrow(
				'cannot be deleted',
			);
			expect(steps).toEqual([]);
			expect(request.mock.calls.at(-1)![0].pathWithQuery).toBe(
				`whatsapp_messages?conversation_id=in.(${CHAT_ID})&content->stored_media=not.is.null&select=id&limit=1`,
			);
		});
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

	it('looks for another attempt and updates or deletes one message by id', async () => {
		request.mockResolvedValueOnce([]);
		await expect(
			findOutboundMessageByClientRequestId('c1', 'req-12345678', 'm1'),
		).resolves.toBeNull();
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('&id=neq.m1&');
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('&order=wamid.desc&limit=1');

		request.mockResolvedValueOnce([{ id: 'm1' }]).mockResolvedValueOnce([]);
		await expect(updateWhatsAppMessage('m1', { wamid: 'wamid.out' })).resolves.toBe(true);
		await expect(updateWhatsAppMessage('gone', { wamid: 'wamid.out' })).resolves.toBe(false);
		expect(request.mock.calls[1]![0]).toMatchObject({
			pathWithQuery: 'whatsapp_messages?id=eq.m1&select=id',
			method: 'PATCH',
			body: { wamid: 'wamid.out' },
		});

		await deleteWhatsAppMessage('m1');
		expect(request.mock.calls.at(-1)![0]).toMatchObject({
			pathWithQuery: 'whatsapp_messages?id=eq.m1',
			method: 'DELETE',
		});

		await deleteWhatsAppConversationWithoutInbound('c1');
		expect(request.mock.calls.at(-1)![0]).toMatchObject({
			pathWithQuery: 'whatsapp_conversations?id=eq.c1&last_inbound_at=is.null',
			method: 'DELETE',
		});
	});

	it('finds the attachment of a message by id or by wamid', async () => {
		request.mockResolvedValueOnce([
			{
				conversation_id: 'c1',
				wamid: 'wamid.in.1',
				message_type: 'image',
				content: { image: { id: 'photo-1' } },
			},
		]);
		await expect(findWhatsAppMessageAttachment({ id: 'm1' })).resolves.toEqual({
			conversationId: 'c1',
			wamid: 'wamid.in.1',
			media: { kind: 'photo', mediaId: 'photo-1', objectKey: null },
		});
		request.mockResolvedValueOnce([]);
		await expect(findWhatsAppMessageAttachment({ wamid: 'wamid.a==' })).resolves.toBeNull();
		expect(request.mock.calls.map(([{ pathWithQuery }]) => pathWithQuery)).toEqual([
			expect.stringContaining('whatsapp_messages?id=eq.m1&'),
			expect.stringContaining('whatsapp_messages?wamid=eq.wamid.a%3D%3D&'),
		]);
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

	it('reads the reply clocks of the chats someone wrote to, and the ad of the first message', async () => {
		request.mockResolvedValueOnce([
			{
				last_inbound_at: '2026-12-29T09:00:00+00:00',
				whatsapp_messages: [{ wamid: 'wamid.b', direction: 'outbound' }],
			},
			{ last_inbound_at: '2026-12-29T08:00:00+00:00', whatsapp_messages: [] },
		]);
		await expect(listWhatsAppReplyClocks()).resolves.toEqual([
			{
				lastInboundAt: '2026-12-29T09:00:00+00:00',
				lastMessage: { wamid: 'wamid.b', direction: 'outbound' },
			},
			{ lastInboundAt: '2026-12-29T08:00:00+00:00', lastMessage: null },
		]);
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('last_inbound_at=not.is.null');
		expect(request.mock.calls[0]![0].pathWithQuery).toContain('whatsapp_messages.limit=1');

		request.mockResolvedValueOnce([{ wamid: 'wamid.b' }]);
		await expect(listWhatsAppFailedReplies()).resolves.toEqual(['wamid.b']);
		expect(request.mock.calls[1]![0].pathWithQuery).toContain('status=eq.failed');

		request.mockResolvedValueOnce([{ unread_count: 2 }, { unread_count: 1 }]);
		await expect(countWhatsAppUnreadMessages()).resolves.toBe(3);
		expect(request.mock.calls[2]![0].pathWithQuery).toContain('unread_count=gt.0');

		request.mockResolvedValueOnce([{ referral: { source_type: 'ad', headline: 'XV' } }]);
		await expect(findWhatsAppReferral('11111111-1111-4111-8111-111111111111')).resolves.toEqual(
			{
				source_type: 'ad',
				headline: 'XV',
			},
		);
		const query = request.mock.calls[3]![0].pathWithQuery;
		expect(query).toContain('direction=eq.inbound');
		expect(query).toContain('content->referral=not.is.null');
		expect(query).toContain('limit=1');

		request.mockResolvedValueOnce([]);
		await expect(
			findWhatsAppReferral('11111111-1111-4111-8111-111111111111'),
		).resolves.toBeNull();
	});
});

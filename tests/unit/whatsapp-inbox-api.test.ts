/** @jest-environment node */
jest.mock('@/lib/rsvp/security/admin-rate-limit', () => ({
	requireAdminRateLimit: jest.fn(async () => undefined),
}));
jest.mock('@/lib/server/authorization', () => ({
	requireAdminStrongSession: jest.fn(async () => undefined),
	requireAdminMutationAccess: jest.fn(async () => undefined),
}));
jest.mock('@/lib/commercial/customer.repository', () => ({
	findCommercialCustomerByPhone: jest.fn(async () => null),
	findCommercialLeadsByPhone: jest.fn(async () => []),
}));
jest.mock('@/lib/tracking/lead.repository', () => ({
	upsertLead: jest.fn(async () => ({ id: 'lead-new' })),
	deleteUnusedLead: jest.fn(async () => undefined),
}));
jest.mock('@/lib/whatsapp/inbox.repository', () => ({
	WHATSAPP_PAGE_SIZE: 2,
	countWhatsAppUnreadMessages: jest.fn(async () => 0),
	findWhatsAppMessageAttachment: jest.fn(),
	findWhatsAppMessagesByWamid: jest.fn(async () => []),
	findWhatsAppReferral: jest.fn(async () => null),
	getWhatsAppConversationById: jest.fn(),
	linkWhatsAppConversationToClient: jest.fn(async () => true),
	listWhatsAppConversations: jest.fn(),
	listWhatsAppReplyClocks: jest.fn(async () => []),
	listWhatsAppFailedReplies: jest.fn(async () => []),
	markWhatsAppConversationRead: jest.fn(),
	readWhatsAppThread: jest.fn(),
}));
jest.mock('@/lib/whatsapp/media-storage', () => ({
	getWhatsAppMediaBucket: jest.fn(),
	readPrivateWhatsAppMedia: jest.fn(),
}));
jest.mock('@/lib/whatsapp/media.service', () => ({ archiveWhatsAppMedia: jest.fn() }));
jest.mock('@/lib/whatsapp/reply.service', () => ({
	...jest.requireActual('@/lib/whatsapp/reply.service'),
	sendWhatsAppReply: jest.fn(),
}));

import {
	findCommercialCustomerByPhone,
	findCommercialLeadsByPhone,
} from '@/lib/commercial/customer.repository';
import { ApiError } from '@/lib/rsvp/core/errors';
import { requireAdminMutationAccess, requireAdminStrongSession } from '@/lib/server/authorization';
import { deleteUnusedLead, upsertLead } from '@/lib/tracking/lead.repository';
import { WhatsAppCloudError } from '@/lib/whatsapp/cloud-client';
import * as repository from '@/lib/whatsapp/inbox.repository';
import type { WhatsAppConversation, WhatsAppMessage } from '@/lib/whatsapp/inbox.types';
import { getWhatsAppMediaBucket, readPrivateWhatsAppMedia } from '@/lib/whatsapp/media-storage';
import { archiveWhatsAppMedia } from '@/lib/whatsapp/media.service';
import { sendWhatsAppReply } from '@/lib/whatsapp/reply.service';
import { GET as getChats } from '@/pages/api/dashboard/whatsapp/chats';
import { POST as postClient } from '@/pages/api/dashboard/whatsapp/client';
import { GET as getMedia } from '@/pages/api/dashboard/whatsapp/media';
import { POST as postRead } from '@/pages/api/dashboard/whatsapp/read';
import { POST as postReply } from '@/pages/api/dashboard/whatsapp/reply';
import { GET as getThread } from '@/pages/api/dashboard/whatsapp/thread';
import { GET as getUnread } from '@/pages/api/dashboard/whatsapp/unread';
import { createApiContext, createMockRequest } from '../helpers/api-mocks';

const repo = jest.mocked(repository);
const send = jest.mocked(sendWhatsAppReply);
const archive = jest.mocked(archiveWhatsAppMedia);
const bucket = jest.mocked(getWhatsAppMediaBucket);

const CHAT = '11111111-1111-4111-8111-111111111111';
const MESSAGE = '22222222-2222-4222-8222-222222222222';
const REQUEST = '33333333-3333-4333-8333-333333333333';
const SENT_AT = '2026-12-29T10:00:00+00:00';
const STORED_AT = '2026-12-29T10:00:01.123456+00:00';

const conversation = (changes: Partial<WhatsAppConversation> = {}): WhatsAppConversation => ({
	id: CHAT,
	userId: 'meta-user-1',
	phoneE164: '+526141234567',
	profileName: 'Ana López',
	customerId: null,
	leadId: null,
	lastMessageAt: SENT_AT,
	lastInboundAt: SENT_AT,
	unreadCount: 2,
	...changes,
});

const message = (changes: Partial<WhatsAppMessage> = {}): WhatsAppMessage => ({
	id: MESSAGE,
	wamid: 'wamid.secret',
	direction: 'inbound',
	messageType: 'text',
	body: 'Hola',
	content: {},
	sentAt: SENT_AT,
	createdAt: STORED_AT,
	statuses: [],
	...changes,
});

const API = 'http://localhost/api/dashboard/whatsapp';
const get = (path: string) =>
	createApiContext(createMockRequest(undefined, undefined, API + path)) as never;
const post = (body: unknown) => createApiContext(createMockRequest(body, undefined, API)) as never;

async function readThread(messages: WhatsAppMessage[]) {
	repo.getWhatsAppConversationById.mockResolvedValue(conversation());
	repo.readWhatsAppThread.mockResolvedValue(messages);
	const response = await getThread(get(`/thread?chat=${CHAT}`));
	expect(response.status).toBe(200);
	return (await response.json()).data;
}

const EARLIER = '2026-12-29T09:00:00+00:00';

beforeEach(() => {
	jest.clearAllMocks();
	repo.findWhatsAppReferral.mockResolvedValue(null);
	repo.listWhatsAppReplyClocks.mockResolvedValue([]);
	repo.listWhatsAppFailedReplies.mockResolvedValue([]);
	repo.linkWhatsAppConversationToClient.mockResolvedValue(true);
});

describe('access to the WhatsApp inbox', () => {
	it('reads nothing without a strong admin session', async () => {
		jest.mocked(requireAdminStrongSession).mockImplementation(async () => {
			throw new ApiError(403, 'forbidden', 'No');
		});
		for (const response of await Promise.all([
			getChats(get('/chats')),
			getThread(get(`/thread?chat=${CHAT}`)),
			getMedia(get(`/media?mensaje=${MESSAGE}`)),
			getUnread(get('/unread')),
		]))
			expect(response.status).toBe(403);
		jest.mocked(requireAdminStrongSession).mockReset();
		for (const read of [
			repo.listWhatsAppConversations,
			repo.getWhatsAppConversationById,
			repo.readWhatsAppThread,
			repo.findWhatsAppMessageAttachment,
			repo.countWhatsAppUnreadMessages,
		])
			expect(read).not.toHaveBeenCalled();
	});

	it('changes nothing without admin mutation access', async () => {
		jest.mocked(requireAdminMutationAccess).mockImplementation(async () => {
			throw new ApiError(401, 'unauthorized', 'No');
		});
		for (const response of await Promise.all([
			postReply(post({ chatId: CHAT, text: 'Hola', requestId: REQUEST })),
			postRead(post({ chatId: CHAT, through: STORED_AT })),
			postClient(post({ chatId: CHAT })),
		]))
			expect(response.status).toBe(401);
		jest.mocked(requireAdminMutationAccess).mockReset();
		expect(send).not.toHaveBeenCalled();
		expect(repo.markWhatsAppConversationRead).not.toHaveBeenCalled();
		expect(repo.getWhatsAppConversationById).not.toHaveBeenCalled();
	});
});

describe('the notice of new messages', () => {
	it('says how many messages wait and nothing about them', async () => {
		repo.countWhatsAppUnreadMessages.mockResolvedValue(3);
		const response = await getUnread(get('/unread'));
		expect(response.headers.get('Cache-Control')).toContain('no-store');
		expect((await response.json()).data).toEqual({ unread: 3 });
	});
});

describe('the list of chats', () => {
	it('shows the last message, the unread count and the time left, without Meta ids', async () => {
		repo.listWhatsAppConversations.mockResolvedValue([
			{
				...conversation({ leadId: 'lead-1', lastInboundAt: EARLIER }),
				lastMessage: {
					wamid: 'wamid.out',
					direction: 'outbound',
					messageType: 'text',
					body: 'Con\n  gusto',
				},
			},
			{
				...conversation({ id: MESSAGE, profileName: null, lastInboundAt: null }),
				lastMessage: {
					wamid: 'wamid.in',
					direction: 'inbound',
					messageType: 'image',
					body: null,
				},
			},
		]);
		const response = await getChats(get('/chats'));
		const text = await response.text();
		expect(text).not.toContain('meta-user-1');
		expect(response.headers.get('Cache-Control')).toContain('no-store');
		const { items: chats, nextCursor } = JSON.parse(text).data;
		expect(chats[0]).toEqual({
			id: CHAT,
			name: 'Ana López',
			phone: '+52 614 123 4567',
			clientKey: 'lead-1',
			lastMessageAt: SENT_AT,
			preview: 'Usted: Con gusto',
			replyUntil: '2026-12-30T09:00:00.000Z',
			unreadCount: 2,
			awaitsReply: false,
			origin: null,
		});
		expect(chats[1]).toMatchObject({
			name: '+526141234567',
			preview: 'Foto',
			replyUntil: null,
		});

		await getChats(get(`/chats?desde=${encodeURIComponent(nextCursor)}`));
		expect(repo.listWhatsAppConversations).toHaveBeenLastCalledWith(
			{ lastMessageAt: SENT_AT, id: MESSAGE },
			undefined,
		);
	});

	it('counts what waits for an answer and what is about to close', async () => {
		jest.useFakeTimers({ now: Date.parse('2026-12-30T07:00:00Z') });
		const clock = (lastInboundAt: string, last: 'inbound' | 'outbound', wamid = 'w') => ({
			lastInboundAt,
			lastMessage: { direction: last, wamid },
		});
		repo.listWhatsAppConversations.mockResolvedValue([]);
		repo.listWhatsAppReplyClocks.mockResolvedValue([
			// Closes in two hours.
			clock(EARLIER, 'inbound'),
			// Closes in ten.
			clock('2026-12-29T17:00:00+00:00', 'inbound'),
			// Answered already.
			clock(EARLIER, 'outbound'),
			// Closed two hours ago.
			clock('2026-12-29T05:00:00+00:00', 'inbound'),
			// The last reply never arrived: it still waits, and closes in two hours.
			clock(EARLIER, 'outbound', 'rejected'),
			// An older reply failed, whenever Meta said so, and a later one went out.
			clock(EARLIER, 'outbound', 'second-try'),
			// WhatsApp never said whether it took the last reply: closes in two hours.
			clock(EARLIER, 'outbound', `local:${CHAT}:${REQUEST}`),
		]);
		repo.listWhatsAppFailedReplies.mockResolvedValue(['rejected', 'first-try']);
		const first = await (await getChats(get('/chats'))).json();
		expect(first.data.counts).toEqual({ 'sin-contestar': 5, 'por-vencer': 3 });
		jest.useRealTimers();
	});

	it('keeps the chats of a filter, reading on until a page fills or the list ends', async () => {
		jest.useFakeTimers({ now: Date.parse('2026-12-30T07:00:00Z') });
		const summary = (id: string, direction: 'inbound' | 'outbound', wamid = 'w') => ({
			...conversation({ id, lastInboundAt: EARLIER }),
			lastMessage: { wamid, direction, messageType: 'text', body: 'Hola' },
		});
		const answered = 'outbound';
		repo.listWhatsAppFailedReplies.mockResolvedValue(['never-arrived']);
		repo.listWhatsAppConversations
			.mockResolvedValueOnce([
				summary(CHAT, answered),
				// The reply is the last message, and it never arrived.
				summary(MESSAGE, 'outbound', 'never-arrived'),
			])
			.mockResolvedValueOnce([summary(REQUEST, 'inbound')]);
		const page = (await (await getChats(get('/chats?filtro=sin-contestar'))).json()).data;
		expect(page.items.map((item: { id: string }) => item.id)).toEqual([MESSAGE, REQUEST]);
		expect(page.nextCursor).toBeNull();
		expect(repo.listWhatsAppConversations).toHaveBeenLastCalledWith(
			{ lastMessageAt: SENT_AT, id: MESSAGE },
			undefined,
		);

		// Nothing is about to close: the search gives up after six pages and says where to go on.
		repo.listWhatsAppConversations.mockReset();
		repo.listWhatsAppConversations.mockResolvedValue([
			summary(CHAT, answered),
			summary(MESSAGE, answered),
		]);
		const soon = (await (await getChats(get('/chats?filtro=por-vencer'))).json()).data;
		expect(soon.items).toEqual([]);
		expect(soon.nextCursor).toContain(MESSAGE);
		expect(repo.listWhatsAppConversations).toHaveBeenCalledTimes(6);
		jest.useRealTimers();
	});

	it('looks for a name or a phone, cut to what the field accepts', async () => {
		repo.listWhatsAppConversations.mockResolvedValue([]);
		await getChats(get(`/chats?buscar=${encodeURIComponent('  Ana  ')}`));
		const sought = () => repo.listWhatsAppConversations.mock.lastCall?.[1];
		expect(sought()).toBe('Ana');
		await getChats(get(`/chats?buscar=${'a'.repeat(200)}`));
		expect(sought()).toBe('a'.repeat(60));
		await getChats(get('/chats?buscar=%20'));
		expect(sought()).toBeUndefined();
	});

	it('rejects a next page that was not given by the list', async () => {
		const response = await getChats(get('/chats?desde=ayer~1'));
		expect(response.status).toBe(400);
		expect(repo.listWhatsAppConversations).not.toHaveBeenCalled();
	});
});

describe('a thread', () => {
	it('tells how far each reply got and why one failed', async () => {
		const status = (name: 'sent' | 'delivered' | 'read' | 'failed', errorCode?: number) => ({
			status: name,
			occurredAt: SENT_AT,
			errorCode: errorCode ?? null,
			errorTitle: null,
		});
		const mine = (changes: Partial<WhatsAppMessage>) =>
			message({ direction: 'outbound', ...changes });
		const { items: messages } = await readThread([
			mine({ statuses: [status('sent'), status('read'), status('delivered')] }),
			mine({ statuses: [status('sent'), status('failed', 131047)] }),
			mine({ wamid: 'local:chat:request' }),
			mine({}),
			message(),
		]);
		expect(messages.map((item: { delivery: string | null }) => item.delivery)).toEqual([
			'read',
			'failed',
			'unconfirmed',
			'sent',
			null,
		]);
		expect(messages[1].failure).toContain('24 horas');
		expect(JSON.stringify(messages)).not.toContain('wamid');
	});

	it('shows photos, audios and videos, and names what it cannot open', async () => {
		const { items: messages } = await readThread([
			message({ messageType: 'image', body: null, content: { image: { id: '123' } } }),
			message({ messageType: 'audio', body: null, content: { audio: { id: '456' } } }),
			message({ messageType: 'video', body: null, content: { video: { id: '789' } } }),
			message({
				messageType: 'location',
				body: null,
				content: { location: { latitude: 28.6, longitude: -106.1, name: 'Salón' } },
			}),
			message({ messageType: 'video', body: null, content: { video: {} } }),
			message({ messageType: 'document', body: null, content: { document: { id: '1' } } }),
			message({
				messageType: 'document',
				body: 'La lista de invitados',
				content: { document: { id: '2', filename: 'Lista.pdf' } },
			}),
		]);
		expect(messages.map((item: { media: string | null }) => item.media)).toEqual([
			'photo',
			'audio',
			'video',
			null,
			null,
			null,
			null,
		]);
		expect(messages[6]).toMatchObject({
			text: 'La lista de invitados',
			note: 'Lista.pdf. Documento. El panel solo abre fotos, audios y videos.',
		});
		expect(messages[0].note).toBeNull();
		expect(messages[2].note).toBeNull();
		expect(messages[3]).toMatchObject({
			note: 'Ubicación: Salón',
			mapHref: 'https://www.google.com/maps?q=28.6,-106.1',
		});
		expect(messages[4].note).toBe('Video que no se puede abrir');
		expect(messages[5].note).toContain('solo abre fotos, audios y videos');
	});

	it('shows the message each one answers, also when it is on an older page', async () => {
		const OLDER = '44444444-4444-4444-8444-444444444444';
		repo.findWhatsAppMessagesByWamid.mockResolvedValue([
			{
				id: OLDER,
				wamid: 'wamid.older',
				direction: 'outbound',
				messageType: 'image',
				body: null,
			},
		]);
		const answering = (id: string, wamid: string) =>
			message({
				id: `reply-${id}`,
				wamid: `wamid.reply-${id}`,
				content: { context: { id: wamid } },
			});
		const { items: messages } = await readThread([
			message({ body: '  ¿Cuánto\n cuesta?  ' }),
			answering('1', 'wamid.secret'),
			answering('2', 'wamid.older'),
			answering('3', 'wamid.gone'),
			message({
				id: 'forwarded',
				wamid: 'wamid.forwarded',
				content: { context: { forwarded: true } },
			}),
		]);
		expect(repo.findWhatsAppMessagesByWamid).toHaveBeenCalledWith(CHAT, [
			'wamid.older',
			'wamid.gone',
		]);
		expect(messages.map((item: { quote: unknown }) => item.quote)).toEqual([
			null,
			{ messageId: MESSAGE, isMine: false, text: '¿Cuánto cuesta?' },
			{ messageId: OLDER, isMine: true, text: 'Foto' },
			{ messageId: null, isMine: false, text: 'Un mensaje anterior' },
			null,
		]);
		expect(JSON.stringify(messages)).not.toContain('wamid');
	});

	it('says which ad or post brought the person, and links only to a safe address', async () => {
		repo.findWhatsAppReferral.mockResolvedValue({
			source_type: 'ad',
			source_url: 'https://fb.me/abc',
			headline: 'XV años con pase QR',
			ctwa_clid: 'secret-click-id',
		});
		expect((await readThread([message()])).chat.origin).toEqual({
			kind: 'ad',
			title: 'XV años con pase QR',
			href: 'https://fb.me/abc',
		});
		repo.findWhatsAppReferral.mockResolvedValue({
			source_type: 'post',
			source_url: 'javascript:alert(1)',
		});
		expect((await readThread([message()])).chat.origin).toEqual({
			kind: 'post',
			title: null,
			href: null,
		});
		expect(repo.findWhatsAppReferral).toHaveBeenCalledWith(CHAT);
	});

	it('answers 404 for a chat that does not exist', async () => {
		repo.getWhatsAppConversationById.mockResolvedValue(null);
		repo.readWhatsAppThread.mockResolvedValue([]);
		expect((await getThread(get(`/thread?chat=${CHAT}`))).status).toBe(404);
		expect((await getThread(get('/thread?chat=1'))).status).toBe(404);
		expect(repo.getWhatsAppConversationById).toHaveBeenCalledTimes(1);
	});
});

describe('replying', () => {
	const reply = async () => {
		const response = await postReply(
			post({ chatId: CHAT, text: '  Con gusto  ', requestId: REQUEST }),
		);
		return { status: response.status, body: await response.json() };
	};

	it('sends the trimmed text once per request id', async () => {
		send.mockResolvedValue({ ok: true } as Awaited<ReturnType<typeof sendWhatsAppReply>>);
		expect(await reply()).toMatchObject({ status: 200, body: { data: { outcome: 'sent' } } });
		expect(send).toHaveBeenCalledWith({
			conversationId: CHAT,
			body: 'Con gusto',
			clientRequestId: REQUEST,
		});
	});

	it.each([
		[{ ok: false, code: 'send_unconfirmed' }, 'unconfirmed', undefined],
		[{ ok: false, code: 'window_closed' }, 'closed', '24 horas'],
		[
			{ ok: false, code: 'meta_send_failed', errorKind: 'response', errorCode: 131026 },
			'failed',
			'no pudo entregarlo',
		],
	])('answers %o as %s', async (result, outcome, text) => {
		send.mockResolvedValue(result as Awaited<ReturnType<typeof sendWhatsAppReply>>);
		const { body } = await reply();
		expect(body.data.outcome).toBe(outcome);
		if (text) expect(body.data.message).toContain(text);
	});

	it('says that the keys are missing instead of failing', async () => {
		send.mockRejectedValue(new WhatsAppCloudError('configuration'));
		const { status, body } = await reply();
		expect(status).toBe(200);
		expect(body.data).toMatchObject({ outcome: 'failed' });
		expect(body.data.message).toContain('faltan sus claves');
	});

	it('does not send an empty text', async () => {
		const response = await postReply(post({ chatId: CHAT, text: '   ', requestId: REQUEST }));
		expect(response.status).toBe(400);
		expect(send).not.toHaveBeenCalled();
	});
});

describe('marking as read', () => {
	it('answers what is still unread', async () => {
		repo.markWhatsAppConversationRead.mockResolvedValue(1);
		const response = await postRead(post({ chatId: CHAT, through: STORED_AT }));
		expect((await response.json()).data).toEqual({ unreadCount: 1 });
		expect(repo.markWhatsAppConversationRead).toHaveBeenCalledWith(CHAT, STORED_AT);
	});
});

describe('photos and audios', () => {
	type Bucket = NonNullable<ReturnType<typeof getWhatsAppMediaBucket>>;
	const file = { body: 'bytes', contentType: 'image/jpeg', size: 5 } as unknown as Awaited<
		ReturnType<typeof readPrivateWhatsAppMedia>
	>;
	const attachment = (objectKey: string | null) => ({
		id: MESSAGE,
		conversationId: CHAT,
		wamid: 'wamid.1',
		media: { kind: 'photo' as const, mediaId: '123', objectKey },
	});
	const open = () => getMedia(get(`/media?mensaje=${MESSAGE}`));

	it('serves an archived file privately', async () => {
		bucket.mockReturnValue({} as Bucket);
		repo.findWhatsAppMessageAttachment.mockResolvedValue(attachment('key'));
		jest.mocked(readPrivateWhatsAppMedia).mockResolvedValue(file);
		const response = await open();
		expect(response.status).toBe(200);
		expect(response.headers.get('Content-Type')).toBe('image/jpeg');
		expect(response.headers.get('Cache-Control')).toContain('no-store');
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(archive).not.toHaveBeenCalled();
	});

	it('archives now a file that was not archived on arrival', async () => {
		bucket.mockReturnValue({} as Bucket);
		repo.findWhatsAppMessageAttachment.mockResolvedValue(attachment(null));
		archive.mockResolvedValue({ objectKey: 'new-key' } as Awaited<
			ReturnType<typeof archiveWhatsAppMedia>
		>);
		jest.mocked(readPrivateWhatsAppMedia).mockResolvedValue(file);
		expect((await open()).status).toBe(200);
		expect(readPrivateWhatsAppMedia).toHaveBeenCalledWith(expect.anything(), 'new-key');
	});

	it('says why a file cannot be opened', async () => {
		repo.findWhatsAppMessageAttachment.mockResolvedValue(attachment(null));
		bucket.mockReturnValue(null as unknown as Bucket);
		const withoutBucket = await open();
		expect(withoutBucket.status).toBe(503);
		expect(JSON.stringify(await withoutBucket.json())).toContain('almacén privado');

		bucket.mockReturnValue({} as Bucket);
		archive.mockRejectedValue(new WhatsAppCloudError('response', 404));
		const expired = await open();
		expect(expired.status).toBe(404);
		expect(JSON.stringify(await expired.json())).toContain('7 días');
	});
});

describe('the client of a chat', () => {
	const link = async () => {
		const response = await postClient(post({ chatId: CHAT }));
		return (await response.json()).data;
	};

	it('answers the one already linked', async () => {
		repo.getWhatsAppConversationById.mockResolvedValue(conversation({ customerId: 'c-1' }));
		expect(await link()).toEqual({ clientKey: 'c-1' });
		expect(repo.linkWhatsAppConversationToClient).not.toHaveBeenCalled();
	});

	it('links who already has the same phone', async () => {
		repo.getWhatsAppConversationById.mockResolvedValue(conversation());
		jest.mocked(findCommercialLeadsByPhone).mockResolvedValueOnce([
			{ id: 'lead-known' },
		] as Awaited<ReturnType<typeof findCommercialLeadsByPhone>>);
		expect(await link()).toEqual({ clientKey: 'lead-known' });
		jest.mocked(findCommercialCustomerByPhone).mockResolvedValueOnce({
			id: 'c-known',
		} as Awaited<ReturnType<typeof findCommercialCustomerByPhone>>);
		expect(await link()).toEqual({ clientKey: 'c-known' });
		expect(upsertLead).not.toHaveBeenCalled();
	});

	it('creates a lead without permission for advertising', async () => {
		repo.getWhatsAppConversationById.mockResolvedValue(conversation());
		expect(await link()).toEqual({ clientKey: 'lead-new' });
		expect(upsertLead).toHaveBeenCalledWith(
			expect.objectContaining({
				leadCode: expect.stringMatching(/^CM-/),
				channel: 'whatsapp',
				name: 'Ana López',
				phoneE164: '+526141234567',
				phoneNational: '6141234567',
				consentMarketing: false,
			}),
		);
		expect(repo.linkWhatsAppConversationToClient).toHaveBeenCalledWith(CHAT, {
			leadId: 'lead-new',
		});
	});

	it('gives the lead the ad that brought the person, so the sale counts for it', async () => {
		repo.getWhatsAppConversationById.mockResolvedValue(conversation());
		repo.findWhatsAppReferral.mockResolvedValue({ source_type: 'ad', headline: 'XV con QR' });
		await link();
		expect(upsertLead).toHaveBeenCalledWith(
			expect.objectContaining({
				utmSource: 'meta',
				utmMedium: 'paid',
				utmCampaign: 'XV con QR',
			}),
		);
	});

	it('leaves a single lead after two clicks at once', async () => {
		repo.getWhatsAppConversationById
			.mockResolvedValueOnce(conversation())
			.mockResolvedValueOnce(conversation({ leadId: 'lead-first' }));
		repo.linkWhatsAppConversationToClient.mockResolvedValue(false);
		expect(await link()).toEqual({ clientKey: 'lead-first' });
		expect(deleteUnusedLead).toHaveBeenCalledWith('lead-new');
	});
});

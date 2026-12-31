jest.mock('@/lib/whatsapp/inbox.repository', () => ({
	deleteWhatsAppConversationWithoutInbound: jest.fn(),
	deleteWhatsAppMessage: jest.fn(),
	findOutboundMessageByClientRequestId: jest.fn(),
	getWhatsAppConversationById: jest.fn(),
	storeWhatsAppMessage: jest.fn(),
	storeWhatsAppStatus: jest.fn(),
	updateWhatsAppMessage: jest.fn(),
}));

import { WhatsAppCloudError } from '@/lib/whatsapp/cloud-client';
import * as repository from '@/lib/whatsapp/inbox.repository';
import type { WhatsAppConversation, WhatsAppMessage } from '@/lib/whatsapp/inbox.types';
import {
	evaluateWhatsAppReplyWindow,
	sendWhatsAppReply,
	WHATSAPP_REPLY_WINDOW_MS,
	type SendWhatsAppReplyInput,
} from '@/lib/whatsapp/reply.service';

const db = repository as jest.Mocked<typeof repository>;

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const REQUEST_ID = 'req-12345678';
const LOCAL_WAMID = `local:${CONVERSATION_ID}:${REQUEST_ID}`;
const SENT_AT = '2026-12-29T12:00:00.000Z';
const BASE_CONVERSATION: WhatsAppConversation = {
	id: CONVERSATION_ID,
	userId: 'MX.13491208655302741918',
	phoneE164: '+525500000101',
	profileName: 'Ana',
	customerId: null,
	leadId: null,
	lastMessageAt: '2026-12-29T10:00:00.000Z',
	lastInboundAt: '2026-12-29T10:00:00.000Z',
	unreadCount: 1,
};

/** Rows of the stand-in database, with the unique wamid that the real table enforces. */
let rows: WhatsAppMessage[];

function installDatabase(): void {
	rows = [];
	let created = 0;
	db.getWhatsAppConversationById.mockResolvedValue(BASE_CONVERSATION);
	db.findOutboundMessageByClientRequestId.mockImplementation(
		async (_conversationId, clientRequestId, exceptMessageId) => {
			const row = rows.find(
				({ id, content }) =>
					content.client_request_id === clientRequestId && id !== exceptMessageId,
			);
			return row ? structuredClone(row) : null;
		},
	);
	db.storeWhatsAppMessage.mockImplementation(async (input) => {
		const stored = rows.find((row) => row.wamid === input.wamid);
		if (stored) {
			return { conversationId: CONVERSATION_ID, messageId: stored.id, inserted: false };
		}
		const id = `message-${++created}`;
		rows.push({
			id,
			wamid: input.wamid,
			direction: input.direction,
			messageType: input.messageType,
			body: input.body ?? null,
			content: input.content ?? {},
			sentAt: input.sentAt,
			createdAt: input.sentAt,
			statuses: [],
		});
		return { conversationId: CONVERSATION_ID, messageId: id, inserted: true };
	});
	db.updateWhatsAppMessage.mockImplementation(async (messageId, changes) => {
		const row = rows.find(({ id }) => id === messageId);
		if (row) Object.assign(row, changes);
		return Boolean(row);
	});
	db.deleteWhatsAppMessage.mockImplementation(async (messageId) => {
		rows = rows.filter(({ id }) => id !== messageId);
	});
	db.storeWhatsAppStatus.mockImplementation(async (input) => {
		rows.find((row) => row.wamid === input.wamid)?.statuses.push({
			status: input.status,
			occurredAt: input.occurredAt,
			errorCode: input.errorCode ?? null,
			errorTitle: input.errorTitle ?? null,
		});
		return { inserted: true };
	});
}

const reply = (
	sendTextMessage: NonNullable<SendWhatsAppReplyInput['client']>['sendTextMessage'],
	overrides: Partial<SendWhatsAppReplyInput> = {},
) =>
	sendWhatsAppReply({
		conversationId: CONVERSATION_ID,
		body: 'Hola Ana',
		clientRequestId: REQUEST_ID,
		now: () => new Date(SENT_AT),
		client: { sendTextMessage },
		...overrides,
	});

describe('evaluateWhatsAppReplyWindow', () => {
	it('opens when the customer wrote within the last 24 hours', () => {
		const now = new Date('2026-12-30T09:59:59.000Z');
		expect(evaluateWhatsAppReplyWindow('2026-12-29T10:00:00.000Z', now)).toEqual({
			open: true,
			expiresAt: '2026-12-30T10:00:00.000Z',
			remainingMs: 1000,
		});
	});

	it('closes once 24 hours have elapsed', () => {
		const exact = new Date(Date.parse('2026-12-29T10:00:00.000Z') + WHATSAPP_REPLY_WINDOW_MS);
		expect(evaluateWhatsAppReplyWindow('2026-12-29T10:00:00.000Z', exact)).toEqual({
			open: false,
			expiresAt: '2026-12-30T10:00:00.000Z',
			remainingMs: 0,
			reason: 'window_expired',
		});
	});

	it('closes when the customer has never sent a message', () => {
		expect(evaluateWhatsAppReplyWindow(null, new Date('2026-12-29T12:00:00.000Z'))).toEqual({
			open: false,
			expiresAt: null,
			remainingMs: 0,
			reason: 'no_inbound_message',
		});
	});
});

describe('sendWhatsAppReply', () => {
	let logged: jest.SpyInstance;

	beforeEach(() => {
		jest.resetAllMocks();
		installDatabase();
		logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
	});

	afterEach(() => logged.mockRestore());

	it('rejects invalid input before reading the database or calling Meta', async () => {
		const send = jest.fn();
		const invalid = { ok: false, code: 'invalid_input' };
		await expect(reply(send, { body: '   ' })).resolves.toEqual(invalid);
		await expect(reply(send, { clientRequestId: 'short' })).resolves.toEqual(invalid);
		expect(db.getWhatsAppConversationById).not.toHaveBeenCalled();
		expect(send).not.toHaveBeenCalled();
	});

	it('refuses to send when the 24-hour window has expired and stores nothing', async () => {
		const send = jest.fn();
		await expect(
			reply(send, { now: () => new Date('2026-12-30T10:00:01.000Z') }),
		).resolves.toEqual({
			ok: false,
			code: 'window_closed',
			window: {
				open: false,
				expiresAt: '2026-12-30T10:00:00.000Z',
				remainingMs: 0,
				reason: 'window_expired',
			},
		});
		expect(send).not.toHaveBeenCalled();
		expect(rows).toEqual([]);
	});

	it('stores the reply before sending it and then gives it the wamid and the sent status', async () => {
		const send = jest.fn(async () => {
			expect(rows).toMatchObject([{ wamid: LOCAL_WAMID, statuses: [] }]);
			return { wamid: 'wamid.out.1' };
		});

		await expect(reply(send, { body: '  Hola Ana  ' })).resolves.toEqual({
			ok: true,
			duplicate: false,
			conversationId: CONVERSATION_ID,
			messageId: 'message-1',
			wamid: 'wamid.out.1',
			sentAt: SENT_AT,
		});
		expect(send).toHaveBeenCalledWith({
			to: '+525500000101',
			body: 'Hola Ana',
			previewUrl: undefined,
		});
		expect(rows).toMatchObject([
			{
				wamid: 'wamid.out.1',
				direction: 'outbound',
				body: 'Hola Ana',
				content: { client_request_id: REQUEST_ID },
				statuses: [{ status: 'sent' }],
			},
		]);
	});

	it('addresses a person without a phone by user id', async () => {
		db.getWhatsAppConversationById.mockResolvedValue({ ...BASE_CONVERSATION, phoneE164: null });
		const send = jest.fn(async () => ({ wamid: 'wamid.out.1' }));
		await reply(send);
		expect(send).toHaveBeenCalledWith(
			expect.objectContaining({ to: 'MX.13491208655302741918' }),
		);
	});

	it('returns the stored outcome on a retry, even after the window closed', async () => {
		const send = jest.fn(async () => ({ wamid: 'wamid.out.1' }));
		await reply(send);
		await expect(
			reply(send, { now: () => new Date('2027-01-02T00:00:00.000Z') }),
		).resolves.toMatchObject({
			ok: true,
			duplicate: true,
			wamid: 'wamid.out.1',
			sentAt: SENT_AT,
		});
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('sends once when two Workers handle the same request at the same time', async () => {
		const send = jest.fn(async () => ({ wamid: 'wamid.out.once' }));
		const results = await Promise.all([reply(send), reply(send)]);
		expect(send).toHaveBeenCalledTimes(1);
		expect(results.filter((result) => result.ok)).toHaveLength(1);
		expect(rows).toHaveLength(1);
	});

	it('sends once when a slow Worker reserves after the other one already sent', async () => {
		const send = jest.fn(async () => ({ wamid: 'wamid.out.once' }));
		// The slow Worker looked before the first one stored anything.
		db.findOutboundMessageByClientRequestId.mockResolvedValueOnce(null);
		await reply(send);
		db.findOutboundMessageByClientRequestId.mockResolvedValueOnce(null);
		await expect(reply(send)).resolves.toMatchObject({
			ok: true,
			duplicate: true,
			wamid: 'wamid.out.once',
		});
		expect(send).toHaveBeenCalledTimes(1);
		expect(rows).toMatchObject([{ id: 'message-1', wamid: 'wamid.out.once' }]);
	});

	it('does not call Meta when the reply cannot be stored first', async () => {
		db.storeWhatsAppMessage.mockRejectedValue(new Error('database down'));
		const send = jest.fn();
		await expect(reply(send)).rejects.toThrow('database down');
		expect(send).not.toHaveBeenCalled();
	});

	it('forgets the reply when the check that follows the reservation fails', async () => {
		const send = jest.fn(async () => ({ wamid: 'wamid.out.1' }));
		db.findOutboundMessageByClientRequestId
			.mockResolvedValueOnce(null)
			.mockRejectedValueOnce(new Error('blip'));
		await expect(reply(send)).rejects.toThrow('blip');
		expect(send).not.toHaveBeenCalled();
		expect(rows).toEqual([]);

		await expect(reply(send)).resolves.toMatchObject({ ok: true, duplicate: false });
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('keeps the reply of another Worker when that check fails', async () => {
		await reply(async () => {
			throw new WhatsAppCloudError('timeout');
		});
		db.findOutboundMessageByClientRequestId
			.mockResolvedValueOnce(null)
			.mockRejectedValueOnce(new Error('blip'));
		await expect(reply(jest.fn())).rejects.toThrow('blip');
		expect(rows).toHaveLength(1);
	});

	it('leaves nothing behind when the chat was deleted before the reply was stored', async () => {
		db.storeWhatsAppMessage.mockResolvedValueOnce({
			conversationId: 'chat-created-again',
			messageId: 'message-new',
			inserted: true,
		});
		const send = jest.fn();
		await expect(reply(send)).resolves.toEqual({ ok: false, code: 'conversation_not_found' });
		expect(send).not.toHaveBeenCalled();
		expect(db.deleteWhatsAppMessage).toHaveBeenCalledWith('message-new');
		expect(db.deleteWhatsAppConversationWithoutInbound).toHaveBeenCalledWith(
			'chat-created-again',
		);
	});

	it('retries once the write that follows an accepted send', async () => {
		db.updateWhatsAppMessage.mockRejectedValueOnce(new Error('blip'));
		await expect(reply(async () => ({ wamid: 'wamid.out.1' }))).resolves.toMatchObject({
			ok: true,
		});
		expect(rows).toMatchObject([{ wamid: 'wamid.out.1', statuses: [{ status: 'sent' }] }]);
		expect(logged).not.toHaveBeenCalled();
	});

	it('never fails or resends an accepted reply when the database goes down after it', async () => {
		db.updateWhatsAppMessage.mockRejectedValue(new Error('phone 525500000101'));
		const send = jest.fn(async () => ({ wamid: 'wamid.out.1' }));

		await expect(reply(send)).resolves.toMatchObject({ ok: true, wamid: 'wamid.out.1' });
		await expect(reply(send)).resolves.toEqual({
			ok: false,
			duplicate: true,
			code: 'send_unconfirmed',
			conversationId: CONVERSATION_ID,
			messageId: 'message-1',
		});
		expect(send).toHaveBeenCalledTimes(1);
		expect(rows).toMatchObject([{ statuses: [] }]);
		expect(JSON.stringify(logged.mock.calls)).not.toContain('525500000101');
	});

	it('leaves no status behind when the chat was deleted during the send', async () => {
		await expect(
			reply(async () => {
				rows = [];
				return { wamid: 'wamid.out.1' };
			}),
		).resolves.toMatchObject({ ok: true });
		expect(db.storeWhatsAppStatus).not.toHaveBeenCalled();
	});

	it('stores a refusal by Meta as failed and repeats its reason on a retry', async () => {
		const send = jest.fn(async () => {
			throw new WhatsAppCloudError('rate_limit', 429, 130429, undefined, 'Rate limit hit');
		});
		const failure = {
			ok: false,
			code: 'meta_send_failed',
			conversationId: CONVERSATION_ID,
			messageId: 'message-1',
			wamid: LOCAL_WAMID,
			errorKind: 'rate_limit',
			httpStatus: 429,
			errorCode: 130429,
			errorTitle: 'Rate limit hit',
		};
		await expect(reply(send)).resolves.toEqual({ ...failure, duplicate: false });
		await expect(reply(send)).resolves.toEqual({ ...failure, duplicate: true });
		expect(send).toHaveBeenCalledTimes(1);
		expect(rows).toMatchObject([
			{ statuses: [{ status: 'failed', errorCode: 130429, errorTitle: 'Rate limit hit' }] },
		]);
	});

	it.each([
		['a timeout', new WhatsAppCloudError('timeout')],
		['a network error', new WhatsAppCloudError('network')],
		['an unreadable 200', new WhatsAppCloudError('response', 200)],
		['an answer without a wamid', new WhatsAppCloudError('response')],
		['a 5xx', new WhatsAppCloudError('response', 502)],
		['an unexpected error', new Error('boom')],
	])('reports %s as unconfirmed, never as failed', async (_label, error) => {
		const send = jest.fn(async () => {
			throw error;
		});
		const unconfirmed = {
			ok: false,
			code: 'send_unconfirmed',
			conversationId: CONVERSATION_ID,
			messageId: 'message-1',
		};
		await expect(reply(send)).resolves.toEqual({ ...unconfirmed, duplicate: false });
		await expect(reply(send)).resolves.toEqual({ ...unconfirmed, duplicate: true });
		expect(send).toHaveBeenCalledTimes(1);
		expect(rows).toMatchObject([{ content: { delivery_error: {} }, statuses: [] }]);
	});
});

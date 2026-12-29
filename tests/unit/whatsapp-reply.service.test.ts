jest.mock('@/lib/whatsapp/inbox.repository', () => ({
	getWhatsAppConversationById: jest.fn(),
	findOutboundMessageByClientRequestId: jest.fn(),
	storeWhatsAppMessage: jest.fn(),
	storeWhatsAppStatus: jest.fn(),
}));

import { WhatsAppCloudError } from '@/lib/whatsapp/cloud-client';
import {
	findOutboundMessageByClientRequestId,
	getWhatsAppConversationById,
	storeWhatsAppMessage,
	storeWhatsAppStatus,
} from '@/lib/whatsapp/inbox.repository';
import type { WhatsAppConversation } from '@/lib/whatsapp/inbox.types';
import {
	evaluateWhatsAppReplyWindow,
	sendWhatsAppReply,
	WHATSAPP_REPLY_WINDOW_MS,
} from '@/lib/whatsapp/reply.service';

const getConversation = getWhatsAppConversationById as jest.MockedFunction<
	typeof getWhatsAppConversationById
>;
const findByClientRequestId = findOutboundMessageByClientRequestId as jest.MockedFunction<
	typeof findOutboundMessageByClientRequestId
>;
const storeMessage = storeWhatsAppMessage as jest.MockedFunction<typeof storeWhatsAppMessage>;
const storeStatus = storeWhatsAppStatus as jest.MockedFunction<typeof storeWhatsAppStatus>;

const CONVERSATION_ID = '11111111-1111-4111-8111-111111111111';
const BASE_CONVERSATION: WhatsAppConversation = {
	id: CONVERSATION_ID,
	userId: 'wa-user-1',
	phoneE164: '+525500000101',
	profileName: 'Ana',
	customerId: null,
	leadId: null,
	lastMessageAt: '2026-12-29T10:00:00.000Z',
	lastInboundAt: '2026-12-29T10:00:00.000Z',
	unreadCount: 1,
};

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
	beforeEach(() => {
		jest.clearAllMocks();
		findByClientRequestId.mockResolvedValue(null);
		storeMessage.mockResolvedValue({
			conversationId: CONVERSATION_ID,
			messageId: 'msg-out-1',
			inserted: true,
		});
		storeStatus.mockResolvedValue({ inserted: true });
	});

	it('rejects invalid input before reading the database or calling Meta', async () => {
		const sendTextMessage = jest.fn();
		await expect(
			sendWhatsAppReply({
				conversationId: CONVERSATION_ID,
				body: '   ',
				clientRequestId: 'req-12345678',
				client: { sendTextMessage },
			}),
		).resolves.toEqual({ ok: false, code: 'invalid_input' });

		await expect(
			sendWhatsAppReply({
				conversationId: CONVERSATION_ID,
				body: 'Hola',
				clientRequestId: 'short',
				client: { sendTextMessage },
			}),
		).resolves.toEqual({ ok: false, code: 'invalid_input' });

		expect(getConversation).not.toHaveBeenCalled();
		expect(sendTextMessage).not.toHaveBeenCalled();
	});

	it('refuses to send when the 24-hour window has expired and never calls Meta', async () => {
		getConversation.mockResolvedValue(BASE_CONVERSATION);
		const sendTextMessage = jest.fn();

		const result = await sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: 'Hola de nuevo',
			clientRequestId: 'req-expired-01',
			now: () => new Date('2026-12-30T10:00:01.000Z'),
			client: { sendTextMessage },
		});

		expect(result).toEqual({
			ok: false,
			code: 'window_closed',
			window: {
				open: false,
				expiresAt: '2026-12-30T10:00:00.000Z',
				remainingMs: 0,
				reason: 'window_expired',
			},
		});
		expect(sendTextMessage).not.toHaveBeenCalled();
		expect(storeMessage).not.toHaveBeenCalled();
		expect(storeStatus).not.toHaveBeenCalled();
	});

	it('sends within the 24-hour window and stores the outbound message with its sent status', async () => {
		getConversation.mockResolvedValue(BASE_CONVERSATION);
		const sendTextMessage = jest.fn(async () => ({ wamid: 'wamid.out.1' }));

		const result = await sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: '  Con gusto le comparto el enlace  ',
			clientRequestId: 'req-ok-12345',
			now: () => new Date('2026-12-29T12:00:00.000Z'),
			client: { sendTextMessage },
		});

		expect(result).toEqual({
			ok: true,
			duplicate: false,
			conversationId: CONVERSATION_ID,
			messageId: 'msg-out-1',
			wamid: 'wamid.out.1',
			sentAt: '2026-12-29T12:00:00.000Z',
		});
		expect(sendTextMessage).toHaveBeenCalledWith({
			to: '525500000101',
			body: 'Con gusto le comparto el enlace',
			previewUrl: undefined,
		});
		expect(storeMessage).toHaveBeenCalledWith({
			userId: 'wa-user-1',
			wamid: 'wamid.out.1',
			direction: 'outbound',
			messageType: 'text',
			sentAt: '2026-12-29T12:00:00.000Z',
			body: 'Con gusto le comparto el enlace',
			content: { client_request_id: 'req-ok-12345' },
			phone: '+525500000101',
		});
		expect(storeStatus).toHaveBeenCalledWith({
			wamid: 'wamid.out.1',
			status: 'sent',
			userId: 'wa-user-1',
			occurredAt: '2026-12-29T12:00:00.000Z',
		});
	});

	it('avoids double-sending when a retry carries the same clientRequestId', async () => {
		getConversation.mockResolvedValue(BASE_CONVERSATION);
		findByClientRequestId.mockResolvedValue({
			id: 'msg-existing-1',
			wamid: 'wamid.out.existing',
			direction: 'outbound',
			messageType: 'text',
			body: 'Hola',
			content: { client_request_id: 'req-retry-01' },
			sentAt: '2026-12-29T11:00:00.000Z',
			createdAt: '2026-12-29T11:00:01.000Z',
			statuses: [
				{
					status: 'sent',
					occurredAt: '2026-12-29T11:00:00.000Z',
					errorCode: null,
					errorTitle: null,
				},
			],
		});
		const sendTextMessage = jest.fn();

		const result = await sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: 'Hola',
			clientRequestId: 'req-retry-01',
			now: () => new Date('2026-12-29T12:00:00.000Z'),
			client: { sendTextMessage },
		});

		expect(result).toEqual({
			ok: true,
			duplicate: true,
			conversationId: CONVERSATION_ID,
			messageId: 'msg-existing-1',
			wamid: 'wamid.out.existing',
			sentAt: '2026-12-29T11:00:00.000Z',
		});
		expect(sendTextMessage).not.toHaveBeenCalled();
		expect(storeMessage).not.toHaveBeenCalled();
	});

	it('coalesces concurrent sends with the same clientRequestId into one Meta request', async () => {
		getConversation.mockResolvedValue(BASE_CONVERSATION);
		let resolveSend!: (value: { wamid: string }) => void;
		const sendTextMessage = jest.fn(
			() =>
				new Promise<{ wamid: string }>((resolve) => {
					resolveSend = resolve;
				}),
		);

		const first = sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: 'Hola',
			clientRequestId: 'req-concurrent-01',
			now: () => new Date('2026-12-29T12:00:00.000Z'),
			client: { sendTextMessage },
		});
		const second = sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: 'Hola',
			clientRequestId: 'req-concurrent-01',
			now: () => new Date('2026-12-29T12:00:00.000Z'),
			client: { sendTextMessage },
		});

		await Promise.resolve();
		await Promise.resolve();
		resolveSend({ wamid: 'wamid.out.once' });

		const [firstResult, secondResult] = await Promise.all([first, second]);
		expect(sendTextMessage).toHaveBeenCalledTimes(1);
		expect(firstResult).toMatchObject({ ok: true, duplicate: false, wamid: 'wamid.out.once' });
		expect(secondResult).toMatchObject({ ok: true, duplicate: true, wamid: 'wamid.out.once' });
	});

	it('stores Meta send failures as a failed message and status so the inbox can show them', async () => {
		getConversation.mockResolvedValue(BASE_CONVERSATION);
		const sendTextMessage = jest.fn(async () => {
			throw new WhatsAppCloudError('response', 400, 131031, undefined, 'Account locked');
		});

		const result = await sendWhatsAppReply({
			conversationId: CONVERSATION_ID,
			body: 'Hola Ana',
			clientRequestId: 'req-fail-01',
			now: () => new Date('2026-12-29T12:00:00.000Z'),
			client: { sendTextMessage },
		});

		expect(result).toEqual({
			ok: false,
			duplicate: false,
			code: 'meta_send_failed',
			conversationId: CONVERSATION_ID,
			messageId: 'msg-out-1',
			wamid: 'failed:req-fail-01',
			errorKind: 'response',
			httpStatus: 400,
			errorCode: 131031,
			errorTitle: 'Account locked',
		});
		expect(storeMessage).toHaveBeenCalledWith({
			userId: 'wa-user-1',
			wamid: 'failed:req-fail-01',
			direction: 'outbound',
			messageType: 'text',
			sentAt: '2026-12-29T12:00:00.000Z',
			body: 'Hola Ana',
			content: {
				client_request_id: 'req-fail-01',
				delivery_error: {
					kind: 'response',
					status: 400,
					code: 131031,
					title: 'Account locked',
				},
			},
			phone: '+525500000101',
		});
		expect(storeStatus).toHaveBeenCalledWith({
			wamid: 'failed:req-fail-01',
			status: 'failed',
			userId: 'wa-user-1',
			occurredAt: '2026-12-29T12:00:00.000Z',
			errorCode: 131031,
			errorTitle: 'Account locked',
		});
	});
});

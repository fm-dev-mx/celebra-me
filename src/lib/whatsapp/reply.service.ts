/**
 * Server-only WhatsApp reply service: enforces Meta's 24-hour customer service window,
 * prevents duplicate sends on retry, persists outbound messages with their delivery status,
 * and records Meta errors so the inbox can show them.
 */
import {
	createWhatsAppCloudClientFromEnv,
	WHATSAPP_MAX_TEXT_LENGTH,
	WhatsAppCloudClient,
	WhatsAppCloudError,
	type WhatsAppCloudFailureKind,
} from '@/lib/whatsapp/cloud-client';
import {
	findOutboundMessageByClientRequestId,
	getWhatsAppConversationById,
	storeWhatsAppMessage,
	storeWhatsAppStatus,
} from '@/lib/whatsapp/inbox.repository';

export const WHATSAPP_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

const CLIENT_REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const FAILED_WAMID_PREFIX = 'failed:';

export type WhatsAppReplyWindow =
	| {
			open: true;
			expiresAt: string;
			remainingMs: number;
	  }
	| {
			open: false;
			expiresAt: string | null;
			remainingMs: 0;
			reason: 'no_inbound_message' | 'window_expired';
	  };

/** Checks whether the customer wrote within the last 24 hours (Meta free-form reply window). */
export function evaluateWhatsAppReplyWindow(
	lastInboundAt: string | null,
	now: Date = new Date(),
): WhatsAppReplyWindow {
	if (!lastInboundAt) {
		return { open: false, expiresAt: null, remainingMs: 0, reason: 'no_inbound_message' };
	}
	const inboundMs = Date.parse(lastInboundAt);
	if (!Number.isFinite(inboundMs)) {
		return { open: false, expiresAt: null, remainingMs: 0, reason: 'no_inbound_message' };
	}
	const expiresMs = inboundMs + WHATSAPP_REPLY_WINDOW_MS;
	const remainingMs = expiresMs - now.getTime();
	if (remainingMs <= 0) {
		return {
			open: false,
			expiresAt: new Date(expiresMs).toISOString(),
			remainingMs: 0,
			reason: 'window_expired',
		};
	}
	return {
		open: true,
		expiresAt: new Date(expiresMs).toISOString(),
		remainingMs,
	};
}

export interface SendWhatsAppReplyInput {
	conversationId: string;
	body: string;
	/** Caller-supplied idempotency key (e.g. UUID) that prevents double-sending on retry. */
	clientRequestId: string;
	previewUrl?: boolean;
	now?: () => Date;
	client?: Pick<WhatsAppCloudClient, 'sendTextMessage'>;
}

export type SendWhatsAppReplyResult =
	| {
			ok: true;
			duplicate: boolean;
			conversationId: string;
			messageId: string;
			wamid: string;
			sentAt: string;
	  }
	| {
			ok: false;
			code: 'invalid_input' | 'conversation_not_found';
	  }
	| {
			ok: false;
			code: 'window_closed';
			window: Extract<WhatsAppReplyWindow, { open: false }>;
	  }
	| {
			ok: false;
			duplicate: boolean;
			code: 'meta_send_failed';
			conversationId: string;
			messageId: string;
			wamid: string;
			errorKind: WhatsAppCloudFailureKind | 'unknown';
			httpStatus?: number;
			errorCode?: number;
			errorTitle: string;
	  };

/** Per-isolate lock so concurrent retries with the same key share one Meta send attempt. */
const inFlightReplies = new Map<string, Promise<SendWhatsAppReplyResult>>();

function toDuplicateReplyResult(
	conversationId: string,
	existing: NonNullable<Awaited<ReturnType<typeof findOutboundMessageByClientRequestId>>>,
): SendWhatsAppReplyResult {
	const failedStatus = existing.statuses.find((status) => status.status === 'failed');
	if (failedStatus || existing.wamid.startsWith(FAILED_WAMID_PREFIX)) {
		return {
			ok: false,
			duplicate: true,
			code: 'meta_send_failed',
			conversationId,
			messageId: existing.id,
			wamid: existing.wamid,
			errorKind: 'response',
			errorCode: failedStatus?.errorCode ?? undefined,
			errorTitle: failedStatus?.errorTitle ?? 'send_failed',
		};
	}
	return {
		ok: true,
		duplicate: true,
		conversationId,
		messageId: existing.id,
		wamid: existing.wamid,
		sentAt: existing.sentAt,
	};
}

async function recordFailedWhatsAppReply(params: {
	userId: string;
	phone: string | undefined;
	sentAt: string;
	body: string;
	clientRequestId: string;
	error: unknown;
}): Promise<Extract<SendWhatsAppReplyResult, { code: 'meta_send_failed' }>> {
	const cloudError = params.error instanceof WhatsAppCloudError ? params.error : undefined;
	const errorKind: WhatsAppCloudFailureKind | 'unknown' = cloudError
		? cloudError.kind
		: 'unknown';
	const httpStatus = cloudError?.status;
	const errorCode = cloudError?.code;
	const errorTitle = cloudError?.errorTitle ?? cloudError?.kind ?? 'send_failed';
	const failedWamid = `${FAILED_WAMID_PREFIX}${params.clientRequestId}`;

	const stored = await storeWhatsAppMessage({
		userId: params.userId,
		wamid: failedWamid,
		direction: 'outbound',
		messageType: 'text',
		sentAt: params.sentAt,
		body: params.body,
		content: {
			client_request_id: params.clientRequestId,
			delivery_error: {
				kind: errorKind,
				status: httpStatus ?? null,
				code: errorCode ?? null,
				title: errorTitle,
			},
		},
		phone: params.phone,
	});
	await storeWhatsAppStatus({
		wamid: failedWamid,
		status: 'failed',
		userId: params.userId,
		occurredAt: params.sentAt,
		errorCode,
		errorTitle,
	});

	return {
		ok: false,
		duplicate: false,
		code: 'meta_send_failed',
		conversationId: stored.conversationId,
		messageId: stored.messageId,
		wamid: failedWamid,
		errorKind,
		httpStatus,
		errorCode,
		errorTitle,
	};
}

async function executeSendWhatsAppReply(
	input: SendWhatsAppReplyInput,
	trimmedBody: string,
	clientRequestId: string,
): Promise<SendWhatsAppReplyResult> {
	const conversation = await getWhatsAppConversationById(input.conversationId);
	if (!conversation) {
		return { ok: false, code: 'conversation_not_found' };
	}

	// Persistent idempotency: return the stored outcome without calling Meta again.
	const existing = await findOutboundMessageByClientRequestId(conversation.id, clientRequestId);
	if (existing) {
		return toDuplicateReplyResult(conversation.id, existing);
	}

	const now = input.now ? input.now() : new Date();
	const window = evaluateWhatsAppReplyWindow(conversation.lastInboundAt, now);
	if (!window.open) {
		return { ok: false, code: 'window_closed', window };
	}

	const client = input.client ?? createWhatsAppCloudClientFromEnv();
	const recipient = conversation.phoneE164
		? conversation.phoneE164.slice(1)
		: conversation.userId;
	const sentAt = now.toISOString();

	try {
		const { wamid } = await client.sendTextMessage({
			to: recipient,
			body: trimmedBody,
			previewUrl: input.previewUrl,
		});

		const stored = await storeWhatsAppMessage({
			userId: conversation.userId,
			wamid,
			direction: 'outbound',
			messageType: 'text',
			sentAt,
			body: trimmedBody,
			content: { client_request_id: clientRequestId },
			phone: conversation.phoneE164 ?? undefined,
		});
		await storeWhatsAppStatus({
			wamid,
			status: 'sent',
			userId: conversation.userId,
			occurredAt: sentAt,
		});

		return {
			ok: true,
			duplicate: false,
			conversationId: stored.conversationId,
			messageId: stored.messageId,
			wamid,
			sentAt,
		};
	} catch (error) {
		return await recordFailedWhatsAppReply({
			userId: conversation.userId,
			phone: conversation.phoneE164 ?? undefined,
			sentAt,
			body: trimmedBody,
			clientRequestId,
			error,
		});
	}
}

export async function sendWhatsAppReply(
	input: SendWhatsAppReplyInput,
): Promise<SendWhatsAppReplyResult> {
	const conversationId = input.conversationId.trim();
	const trimmedBody = input.body.trim();
	const clientRequestId = input.clientRequestId.trim();

	if (
		!conversationId ||
		!trimmedBody ||
		trimmedBody.length > WHATSAPP_MAX_TEXT_LENGTH ||
		!CLIENT_REQUEST_ID_RE.test(clientRequestId)
	) {
		return { ok: false, code: 'invalid_input' };
	}

	const lockKey = `${conversationId}:${clientRequestId}`;
	const active = inFlightReplies.get(lockKey);
	if (active) {
		const settled = await active;
		return 'duplicate' in settled ? { ...settled, duplicate: true } : settled;
	}

	const promise = executeSendWhatsAppReply(
		{ ...input, conversationId },
		trimmedBody,
		clientRequestId,
	);
	inFlightReplies.set(lockKey, promise);
	try {
		return await promise;
	} finally {
		inFlightReplies.delete(lockKey);
	}
}

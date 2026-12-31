/**
 * Server-only WhatsApp reply service: enforces Meta's 24-hour customer service window, sends each
 * `clientRequestId` at most once and records Meta errors so the inbox can show them.
 *
 * The message is stored before Meta is called, under a placeholder wamid that is unique per
 * request, so only one Worker sends it. When the outcome is unknown (Meta may have accepted it),
 * the reply is reported as unconfirmed and is never sent again or marked as failed.
 */
import {
	createWhatsAppCloudClientFromEnv,
	WHATSAPP_MAX_TEXT_LENGTH,
	WhatsAppCloudClient,
	WhatsAppCloudError,
	type WhatsAppCloudFailureKind,
} from '@/lib/whatsapp/cloud-client';
import {
	deleteWhatsAppConversationWithoutInbound,
	deleteWhatsAppMessage,
	findOutboundMessageByClientRequestId,
	getWhatsAppConversationById,
	storeWhatsAppMessage,
	storeWhatsAppStatus,
	updateWhatsAppMessage,
} from '@/lib/whatsapp/inbox.repository';
import type { WhatsAppConversation, WhatsAppMessage } from '@/lib/whatsapp/inbox.types';

export const WHATSAPP_REPLY_WINDOW_MS = 24 * 60 * 60 * 1000;

const CLIENT_REQUEST_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;
/** Stands in for the wamid until Meta gives one. Meta wamids start with `wamid.`. */
export const LOCAL_WAMID_PREFIX = 'local:';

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
	  }
	| {
			/** Meta may have accepted it, or another attempt is under way. Never offer to resend it. */
			ok: false;
			duplicate: boolean;
			code: 'send_unconfirmed';
			conversationId: string;
			messageId: string;
	  };

interface DeliveryError {
	kind: WhatsAppCloudFailureKind | 'unknown';
	status: number | null;
	code: number | null;
	title: string;
}

function toDeliveryError(error: unknown): DeliveryError {
	const cloudError = error instanceof WhatsAppCloudError ? error : undefined;
	return {
		kind: cloudError?.kind ?? 'unknown',
		status: cloudError?.status ?? null,
		code: cloudError?.code ?? null,
		title: cloudError?.errorTitle ?? cloudError?.kind ?? 'send_failed',
	};
}

/** True only when Meta surely did not take the message: it answered with a refusal, or was not called. */
function wasRejected(error: unknown): error is WhatsAppCloudError {
	if (!(error instanceof WhatsAppCloudError)) return false;
	if (['configuration', 'request', 'rate_limit'].includes(error.kind)) return true;
	if (error.kind !== 'response' || error.status === undefined || error.status >= 500)
		return false;
	return error.status >= 400 || error.code !== undefined;
}

function toDuplicateReplyResult(
	conversationId: string,
	existing: WhatsAppMessage,
): SendWhatsAppReplyResult {
	const failedStatus = existing.statuses.find((status) => status.status === 'failed');
	if (failedStatus) {
		const recorded = existing.content.delivery_error as Partial<DeliveryError> | undefined;
		return {
			ok: false,
			duplicate: true,
			code: 'meta_send_failed',
			conversationId,
			messageId: existing.id,
			wamid: existing.wamid,
			errorKind: recorded?.kind ?? 'response',
			httpStatus: recorded?.status ?? undefined,
			errorCode: failedStatus.errorCode ?? undefined,
			errorTitle: failedStatus.errorTitle ?? 'send_failed',
		};
	}
	if (existing.wamid.startsWith(LOCAL_WAMID_PREFIX)) {
		return {
			ok: false,
			duplicate: true,
			code: 'send_unconfirmed',
			conversationId,
			messageId: existing.id,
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

/**
 * Runs a write that settles a stored reply, with one retry. Its failure must not change the outcome
 * already known: without the write, the stored reply simply stays unconfirmed.
 */
async function recordOutcome(write: () => Promise<unknown>): Promise<void> {
	try {
		await write();
	} catch {
		try {
			await write();
		} catch {
			console.error('[whatsapp-reply] A stored reply could not be brought up to date.');
		}
	}
}

interface ReservedReply {
	conversation: WhatsAppConversation;
	messageId: string;
	wamid: string;
	content: { client_request_id: string };
	sentAt: string;
}

/** Stores the reply before it is sent. Returns the earlier attempt when this request has one. */
async function reserveReply(
	conversation: WhatsAppConversation,
	clientRequestId: string,
	body: string,
	sentAt: string,
): Promise<{ reserved: ReservedReply } | { earlier: SendWhatsAppReplyResult }> {
	const wamid = `${LOCAL_WAMID_PREFIX}${conversation.id}:${clientRequestId}`;
	const content = { client_request_id: clientRequestId };
	const { conversationId, messageId, inserted } = await storeWhatsAppMessage({
		userId: conversation.userId,
		wamid,
		direction: 'outbound',
		messageType: 'text',
		sentAt,
		body,
		content,
		phone: conversation.phoneE164 ?? undefined,
	});
	// The chat was deleted meanwhile and storing the reply created it again: that person asked to
	// leave nothing behind, unless they have written since.
	if (conversationId !== conversation.id) {
		await recordOutcome(() => deleteWhatsAppMessage(messageId));
		await recordOutcome(() => deleteWhatsAppConversationWithoutInbound(conversationId));
		return { earlier: { ok: false, code: 'conversation_not_found' } };
	}
	// A sent reply gives up its placeholder for the real wamid, so a slower Worker can still take
	// the placeholder afterwards. The other row, always stored before its send, gives it away.
	let earlier: WhatsAppMessage | null;
	try {
		earlier = await findOutboundMessageByClientRequestId(
			conversation.id,
			clientRequestId,
			inserted ? messageId : undefined,
		);
	} catch (error) {
		// Nothing was sent: a row left here would answer every retry with «unconfirmed».
		if (inserted) await recordOutcome(() => deleteWhatsAppMessage(messageId));
		throw error;
	}
	if (inserted && !earlier) {
		return { reserved: { conversation, messageId, wamid, content, sentAt } };
	}
	if (inserted) await deleteWhatsAppMessage(messageId);
	return {
		earlier: earlier
			? toDuplicateReplyResult(conversation.id, earlier)
			: {
					ok: false,
					duplicate: true,
					code: 'send_unconfirmed',
					conversationId: conversation.id,
					messageId,
				},
	};
}

async function recordSendError(
	{ conversation, messageId, wamid, content, sentAt }: ReservedReply,
	error: unknown,
): Promise<SendWhatsAppReplyResult> {
	const deliveryError = toDeliveryError(error);
	const rejected = wasRejected(error);
	await recordOutcome(async () => {
		const updated = await updateWhatsAppMessage(messageId, {
			content: { ...content, delivery_error: deliveryError },
		});
		if (!updated || !rejected) return;
		await storeWhatsAppStatus({
			wamid,
			status: 'failed',
			userId: conversation.userId,
			occurredAt: sentAt,
			errorCode: deliveryError.code ?? undefined,
			errorTitle: deliveryError.title,
		});
	});

	const base = {
		ok: false,
		duplicate: false,
		conversationId: conversation.id,
		messageId,
	} as const;
	if (!rejected) return { ...base, code: 'send_unconfirmed' };
	return {
		...base,
		code: 'meta_send_failed',
		wamid,
		errorKind: deliveryError.kind,
		httpStatus: deliveryError.status ?? undefined,
		errorCode: deliveryError.code ?? undefined,
		errorTitle: deliveryError.title,
	};
}

export async function sendWhatsAppReply(
	input: SendWhatsAppReplyInput,
): Promise<SendWhatsAppReplyResult> {
	const conversationId = input.conversationId.trim();
	const body = input.body.trim();
	const clientRequestId = input.clientRequestId.trim();
	if (
		!conversationId ||
		!body ||
		body.length > WHATSAPP_MAX_TEXT_LENGTH ||
		!CLIENT_REQUEST_ID_RE.test(clientRequestId)
	) {
		return { ok: false, code: 'invalid_input' };
	}

	const conversation = await getWhatsAppConversationById(conversationId);
	if (!conversation) return { ok: false, code: 'conversation_not_found' };

	// Before the window check: a retry gets the stored outcome even after the window closes.
	const existing = await findOutboundMessageByClientRequestId(conversation.id, clientRequestId);
	if (existing) return toDuplicateReplyResult(conversation.id, existing);

	const now = input.now ? input.now() : new Date();
	const window = evaluateWhatsAppReplyWindow(conversation.lastInboundAt, now);
	if (!window.open) return { ok: false, code: 'window_closed', window };

	const client = input.client ?? createWhatsAppCloudClientFromEnv();
	const sentAt = now.toISOString();
	const reservation = await reserveReply(conversation, clientRequestId, body, sentAt);
	if ('earlier' in reservation) return reservation.earlier;
	const { reserved } = reservation;

	let wamid: string;
	try {
		({ wamid } = await client.sendTextMessage({
			to: conversation.phoneE164 ?? conversation.userId,
			body,
			previewUrl: input.previewUrl,
		}));
	} catch (error) {
		return await recordSendError(reserved, error);
	}

	await recordOutcome(async () => {
		// No row means the chat was deleted meanwhile: leave nothing behind about that person.
		if (!(await updateWhatsAppMessage(reserved.messageId, { wamid }))) return;
		await storeWhatsAppStatus({
			wamid,
			status: 'sent',
			userId: conversation.userId,
			occurredAt: sentAt,
		});
	});
	return {
		ok: true,
		duplicate: false,
		conversationId: conversation.id,
		messageId: reserved.messageId,
		wamid,
		sentAt,
	};
}

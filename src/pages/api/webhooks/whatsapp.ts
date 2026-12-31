import type { APIRoute } from 'astro';
import { ApiError } from '@/lib/rsvp/core/errors';
import {
	badRequest,
	errorResponse,
	forbidden,
	readBoundedRequestBytes,
	successResponse,
	unauthorizedResponse,
	withPrivateCache,
} from '@/lib/server/http';
import { resolveAfterResponseContext, runAfterResponse } from '@/lib/server/platform-request';
import { archiveReceivedWhatsAppMedia } from '@/lib/whatsapp/media.service';
import { readWhatsAppMessageMedia } from '@/lib/whatsapp/message-media';
import {
	getWhatsAppWebhookConfig,
	isWhatsAppSignatureValid,
	isWhatsAppVerifyToken,
	parseWhatsAppWebhook,
	readWhatsAppSignature,
	storeWhatsAppWebhook,
	type WhatsAppWebhookEvents,
} from '@/lib/whatsapp/webhook.service';

/** Meta documents webhooks of up to 3 MB. */
const MAX_BODY_BYTES = 3 * 1024 * 1024;
/** Longest wait for storage before asking Meta to deliver the webhook again. */
const STORE_DEADLINE_MS = 3_000;

const notConfigured = (): Response =>
	withPrivateCache(
		errorResponse(new ApiError(503, 'service_unavailable', 'Webhook is not configured.')),
	);

/** Handshake Meta runs once, when the address is registered. */
export const GET: APIRoute = ({ url }) => {
	const config = getWhatsAppWebhookConfig();
	if (!config) return notConfigured();

	const challenge = url.searchParams.get('hub.challenge');
	if (
		url.searchParams.get('hub.mode') !== 'subscribe' ||
		!challenge ||
		!isWhatsAppVerifyToken(url.searchParams.get('hub.verify_token'), config.verifyToken)
	) {
		return withPrivateCache(forbidden('Verification failed.'));
	}
	return withPrivateCache(
		new Response(challenge, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }),
	);
};

/**
 * Only stored events are acknowledged: a failure or a slow database answers 5xx, so Meta delivers
 * the webhook again and no message is lost. Past the deadline the attempt under way goes on after the
 * response; if it ends well, the second delivery finds the rows and adds nothing.
 *
 * Photos and audios are archived after the response, once their messages are stored.
 */
async function storeWithinDeadline(events: WhatsAppWebhookEvents, locals: unknown): Promise<void> {
	const storing = storeWhatsAppWebhook(events);
	const context = resolveAfterResponseContext(locals);
	const archive = () =>
		archiveReceivedWhatsAppMedia(
			events.messages
				.filter(({ messageType, content }) =>
					readWhatsAppMessageMedia(messageType, content),
				)
				.map(({ wamid }) => wamid),
		);
	let timer: ReturnType<typeof setTimeout> | undefined;
	const deadline = new Promise<'slow'>((resolve) => {
		timer = setTimeout(() => resolve('slow'), STORE_DEADLINE_MS);
	});
	try {
		if ((await Promise.race([storing, deadline])) !== 'slow') {
			runAfterResponse(context, archive, { label: 'whatsapp-media' });
			return;
		}
	} finally {
		clearTimeout(timer);
	}
	runAfterResponse(context, () => storing.then(archive), { label: 'whatsapp-webhook' });
	throw new ApiError(503, 'service_unavailable', 'Storage is slow. Deliver the webhook again.');
}

export const POST: APIRoute = async ({ request, locals }) => {
	const config = getWhatsAppWebhookConfig();
	if (!config) return notConfigured();

	// Without a well-formed signature the body is not even read.
	const signature = readWhatsAppSignature(request.headers.get('x-hub-signature-256'));
	if (!signature) return unauthorizedResponse();

	try {
		const body = await readBoundedRequestBytes(request, MAX_BODY_BYTES);
		if (!isWhatsAppSignatureValid(body, signature, config.appSecret)) {
			return unauthorizedResponse();
		}

		let events: WhatsAppWebhookEvents;
		try {
			events = parseWhatsAppWebhook(body);
		} catch {
			return badRequest('Invalid JSON format.');
		}
		if (events.discarded > 0) {
			console.warn(`[whatsapp-webhook] Discarded ${events.discarded} incomplete events.`);
		}
		await storeWithinDeadline(events, locals);
		return successResponse({ received: true });
	} catch (error) {
		return errorResponse(error);
	}
};

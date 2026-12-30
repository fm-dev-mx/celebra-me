/**
 * Server-only archival of inbound WhatsApp photos and audios into private storage.
 * Downloads bytes from Meta before their 7-day expiry and stores them privately with
 * the same 12-month retention rule as chats.
 */
import {
	createWhatsAppCloudClientFromEnv,
	WhatsAppCloudClient,
	WhatsAppCloudError,
} from '@/lib/whatsapp/cloud-client';
import {
	attachWhatsAppMediaReference,
	findWhatsAppMessageAttachment,
} from '@/lib/whatsapp/inbox.repository';
import {
	getWhatsAppMediaBucket,
	putPrivateWhatsAppMedia,
	type StoredPrivateWhatsAppMedia,
	type WhatsAppMediaBucket,
} from '@/lib/whatsapp/media-storage';

export interface ArchiveWhatsAppMediaInput {
	conversationId: string;
	wamid: string;
	mediaId: string;
	bucket?: WhatsAppMediaBucket;
	client?: Pick<WhatsAppCloudClient, 'downloadMedia'>;
	now?: () => Date;
}

/** Returns null, with nothing stored, when the message no longer exists. */
export async function archiveWhatsAppMedia(
	input: ArchiveWhatsAppMediaInput,
): Promise<StoredPrivateWhatsAppMedia | null> {
	const bucket = input.bucket ?? getWhatsAppMediaBucket();
	if (!bucket) {
		throw new WhatsAppCloudError('configuration');
	}
	const client = input.client ?? createWhatsAppCloudClientFromEnv();
	const downloaded = await client.downloadMedia(input.mediaId);
	const stored = await putPrivateWhatsAppMedia(bucket, {
		conversationId: input.conversationId,
		mediaId: input.mediaId,
		wamid: input.wamid,
		bytes: downloaded.bytes,
		mimeType: downloaded.mimeType,
		sha256: downloaded.sha256,
		storedAt: input.now ? input.now() : new Date(),
	});

	const attached = await attachWhatsAppMediaReference(input.wamid, {
		mediaId: input.mediaId,
		objectKey: stored.objectKey,
		mimeType: stored.mimeType,
		size: stored.size,
		sha256: stored.sha256,
		storedAt: stored.storedAt,
		expiresAt: stored.expiresAt,
	});
	// The chat was deleted during the download: a file without its message must not stay behind.
	if (!attached) {
		await bucket.delete(stored.objectKey);
		return null;
	}

	return stored;
}

/**
 * Archives the photos and audios of a webhook, one at a time because each may take 16 MB of
 * memory. It never fails: opening the message in the inbox archives what is missing while Meta
 * still has the file. Logs only counts and error kinds.
 */
export async function archiveReceivedWhatsAppMedia(wamids: readonly string[]): Promise<void> {
	if (!wamids.length) return;
	if (!getWhatsAppMediaBucket()) {
		console.warn(`[whatsapp-media] No private bucket: ${wamids.length} files not archived.`);
		return;
	}
	for (const wamid of wamids) {
		try {
			// Read again, because Meta may deliver the same webhook more than once.
			const message = await findWhatsAppMessageAttachment({ wamid });
			if (!message?.media || message.media.objectKey) continue;
			await archiveWhatsAppMedia({
				conversationId: message.conversationId,
				wamid,
				mediaId: message.media.mediaId,
			});
		} catch (error) {
			const kind = error instanceof WhatsAppCloudError ? error.kind : 'storage';
			console.error(`[whatsapp-media] A received file was not archived (${kind}).`);
		}
	}
}

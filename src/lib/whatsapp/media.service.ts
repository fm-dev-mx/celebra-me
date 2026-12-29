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
import { attachWhatsAppMediaReference } from '@/lib/whatsapp/inbox.repository';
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
	/** When true, merges the private storage reference into `whatsapp_messages.content`. */
	attachToMessage?: boolean;
	bucket?: WhatsAppMediaBucket;
	client?: Pick<WhatsAppCloudClient, 'downloadMedia'>;
	now?: () => Date;
}

export async function archiveWhatsAppMedia(
	input: ArchiveWhatsAppMediaInput,
): Promise<StoredPrivateWhatsAppMedia> {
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

	if (input.attachToMessage) {
		await attachWhatsAppMediaReference(input.wamid, {
			mediaId: input.mediaId,
			objectKey: stored.objectKey,
			mimeType: stored.mimeType,
			size: stored.size,
			sha256: stored.sha256,
			storedAt: stored.storedAt,
			expiresAt: stored.expiresAt,
		});
	}

	return stored;
}

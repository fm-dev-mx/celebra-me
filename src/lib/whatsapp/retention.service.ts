import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	getWhatsAppMediaBucket,
	purgeExpiredWhatsAppMedia,
	type WhatsAppMediaBucket,
} from '@/lib/whatsapp/media-storage';

/**
 * Daily WhatsApp chat and private attachment retention. The 12-month rule lives in the database
 * (`public.purge_whatsapp_chats`) and in `purgeExpiredWhatsAppMedia` for private R2 attachments;
 * this service drives both in bounded batches.
 */
export const WHATSAPP_PURGE_BATCH = 200;
export const MAX_WHATSAPP_PURGE_BATCHES = 20;
/** The most keys R2 lists or deletes per call, so one run walks up to 20,000 attachments. */
const WHATSAPP_MEDIA_PURGE_BATCH = 1000;

export interface WhatsAppRetentionResult {
	conversationsDeleted: number;
	orphanStatusesDeleted: number;
	mediaObjectsDeleted: number;
	/** `skipped` when the private bucket is not bound: attachments, if any, were not purged. */
	mediaPurge: 'done' | 'incomplete' | 'skipped';
	batches: number;
	complete: boolean;
}

export interface RunWhatsAppRetentionOptions {
	bucket?: WhatsAppMediaBucket;
	now?: Date;
}

/** Purges chats and private attachments older than 12 months until batches come back short. */
export async function runWhatsAppRetention(
	options: RunWhatsAppRetentionOptions = {},
): Promise<WhatsAppRetentionResult> {
	const result: WhatsAppRetentionResult = {
		conversationsDeleted: 0,
		orphanStatusesDeleted: 0,
		mediaObjectsDeleted: 0,
		mediaPurge: 'skipped',
		batches: 0,
		complete: false,
	};
	let dbComplete = false;
	while (!dbComplete && result.batches < MAX_WHATSAPP_PURGE_BATCHES) {
		const deleted = await supabaseRestRequest<{
			conversations: number;
			orphan_statuses: number;
		}>({
			pathWithQuery: 'rpc/purge_whatsapp_chats',
			method: 'POST',
			useServiceRole: true,
			body: { p_batch: WHATSAPP_PURGE_BATCH },
		});
		result.batches += 1;
		result.conversationsDeleted += deleted.conversations;
		result.orphanStatusesDeleted += deleted.orphan_statuses;
		dbComplete =
			deleted.conversations < WHATSAPP_PURGE_BATCH &&
			deleted.orphan_statuses < WHATSAPP_PURGE_BATCH;
	}

	const bucket = options.bucket ?? getWhatsAppMediaBucket();
	if (bucket) {
		const mediaPurge = await purgeExpiredWhatsAppMedia(bucket, {
			now: options.now,
			batchSize: WHATSAPP_MEDIA_PURGE_BATCH,
			maxBatches: MAX_WHATSAPP_PURGE_BATCHES,
		});
		result.mediaObjectsDeleted = mediaPurge.deleted;
		result.mediaPurge = mediaPurge.complete ? 'done' : 'incomplete';
	}

	result.complete = dbComplete && result.mediaPurge !== 'incomplete';
	return result;
}

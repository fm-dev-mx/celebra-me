import { supabaseRestRequest } from '@/lib/server/supabase';

/**
 * Daily WhatsApp chat retention. The 12-month rule lives in the database
 * (public.purge_whatsapp_chats); this service only drives the batches.
 */
export const WHATSAPP_PURGE_BATCH = 200;
export const MAX_WHATSAPP_PURGE_BATCHES = 20;

export interface WhatsAppRetentionResult {
	conversationsDeleted: number;
	orphanStatusesDeleted: number;
	batches: number;
	complete: boolean;
}

/** Purges chats without messages for 12 months until a batch comes back short. */
export async function runWhatsAppRetention(): Promise<WhatsAppRetentionResult> {
	const result: WhatsAppRetentionResult = {
		conversationsDeleted: 0,
		orphanStatusesDeleted: 0,
		batches: 0,
		complete: false,
	};
	while (!result.complete && result.batches < MAX_WHATSAPP_PURGE_BATCHES) {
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
		result.complete =
			deleted.conversations < WHATSAPP_PURGE_BATCH &&
			deleted.orphan_statuses < WHATSAPP_PURGE_BATCH;
	}
	return result;
}

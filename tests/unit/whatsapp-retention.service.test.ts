jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	MAX_WHATSAPP_PURGE_BATCHES,
	runWhatsAppRetention,
	WHATSAPP_PURGE_BATCH,
} from '@/lib/whatsapp/retention.service';

const request = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

describe('runWhatsAppRetention', () => {
	beforeEach(() => request.mockReset());

	it('purges in batches until both counts come back short', async () => {
		request
			.mockResolvedValueOnce({ conversations: WHATSAPP_PURGE_BATCH, orphan_statuses: 1 })
			.mockResolvedValueOnce({ conversations: 0, orphan_statuses: WHATSAPP_PURGE_BATCH })
			.mockResolvedValueOnce({ conversations: 3, orphan_statuses: 2 });

		await expect(runWhatsAppRetention()).resolves.toEqual({
			conversationsDeleted: WHATSAPP_PURGE_BATCH + 3,
			orphanStatusesDeleted: WHATSAPP_PURGE_BATCH + 3,
			batches: 3,
			complete: true,
		});
		expect(request).toHaveBeenCalledWith({
			pathWithQuery: 'rpc/purge_whatsapp_chats',
			method: 'POST',
			useServiceRole: true,
			body: { p_batch: WHATSAPP_PURGE_BATCH },
		});
	});

	it('stops at the daily batch cap and reports the purge as incomplete', async () => {
		request.mockResolvedValue({ conversations: WHATSAPP_PURGE_BATCH, orphan_statuses: 0 });

		await expect(runWhatsAppRetention()).resolves.toMatchObject({
			batches: MAX_WHATSAPP_PURGE_BATCHES,
			complete: false,
		});
	});

	it('propagates a database error to the scheduled job', async () => {
		request.mockRejectedValue(new Error('rpc down'));

		await expect(runWhatsAppRetention()).rejects.toThrow('rpc down');
	});
});

jest.mock('@/lib/server/supabase', () => ({
	supabaseRestRequest: jest.fn(),
}));

import { supabaseRestRequest } from '@/lib/server/supabase';
import {
	installWhatsAppMediaBinding,
	resetWhatsAppMediaBindingForTests,
	type WhatsAppMediaBucket,
} from '@/lib/whatsapp/media-storage';
import {
	MAX_WHATSAPP_PURGE_BATCHES,
	runWhatsAppRetention,
	WHATSAPP_PURGE_BATCH,
} from '@/lib/whatsapp/retention.service';

const request = supabaseRestRequest as jest.MockedFunction<typeof supabaseRestRequest>;

describe('runWhatsAppRetention', () => {
	beforeEach(() => {
		request.mockReset();
		resetWhatsAppMediaBindingForTests();
	});

	it('purges in batches until both counts come back short', async () => {
		request
			.mockResolvedValueOnce({ conversations: WHATSAPP_PURGE_BATCH, orphan_statuses: 1 })
			.mockResolvedValueOnce({ conversations: 0, orphan_statuses: WHATSAPP_PURGE_BATCH })
			.mockResolvedValueOnce({ conversations: 3, orphan_statuses: 2 });

		await expect(runWhatsAppRetention()).resolves.toEqual({
			conversationsDeleted: WHATSAPP_PURGE_BATCH + 3,
			orphanStatusesDeleted: WHATSAPP_PURGE_BATCH + 3,
			mediaObjectsDeleted: 0,
			mediaPurge: 'skipped',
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

	it('purges private attachments older than 12 months when the R2 binding is installed', async () => {
		request.mockResolvedValueOnce({ conversations: 1, orphan_statuses: 0 });
		const deletedKeys: string[] = [];
		const bucket: WhatsAppMediaBucket = {
			head: jest.fn(async () => null),
			get: jest.fn(async () => null),
			put: jest.fn(async () => undefined),
			delete: jest.fn(async (keys) => {
				deletedKeys.push(...(Array.isArray(keys) ? keys : [keys]));
			}),
			list: jest.fn(async () => ({
				objects: [
					{
						key: 'whatsapp-media/11111111-1111-4111-8111-111111111111/old-a.jpg',
						size: 10,
						customMetadata: { expires_at: '2026-12-01T00:00:00.000Z' },
					},
					{
						key: 'whatsapp-media/11111111-1111-4111-8111-111111111111/new-b.ogg',
						size: 20,
						customMetadata: { expires_at: '2027-06-01T00:00:00.000Z' },
					},
				],
				truncated: false,
			})),
		};
		installWhatsAppMediaBinding({ WHATSAPP_MEDIA: bucket });

		await expect(
			runWhatsAppRetention({ now: new Date('2026-12-29T00:00:00.000Z') }),
		).resolves.toEqual({
			conversationsDeleted: 1,
			orphanStatusesDeleted: 0,
			mediaObjectsDeleted: 1,
			mediaPurge: 'done',
			batches: 1,
			complete: true,
		});
		expect(deletedKeys).toEqual([
			'whatsapp-media/11111111-1111-4111-8111-111111111111/old-a.jpg',
		]);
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

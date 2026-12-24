/** @jest-environment node */
import { assertDemoFollowupsReadable } from '@/lib/commercial/sales-queue.server';
import { supabaseRestRequest } from '@/lib/server/supabase';

jest.mock('@/lib/server/supabase', () => ({ supabaseRestRequest: jest.fn() }));

beforeEach(() => {
	jest.resetAllMocks();
});

it('reads a single follow-up to know the table answers', async () => {
	jest.mocked(supabaseRestRequest).mockResolvedValue([]);
	await assertDemoFollowupsReadable();
	expect(supabaseRestRequest).toHaveBeenCalledWith({
		pathWithQuery: 'commercial_demo_followups?select=id&limit=1',
		useServiceRole: true,
	});
});

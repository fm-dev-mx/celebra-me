/** Server-only: reads service-role tables. Never import from a client island. */
import { supabaseRestRequest } from '@/lib/server/supabase';

/** Fails when the follow-ups cannot be read, so the form is not offered over a broken table. */
export async function assertDemoFollowupsReadable(): Promise<void> {
	await supabaseRestRequest<unknown[]>({
		pathWithQuery: 'commercial_demo_followups?select=id&limit=1',
		useServiceRole: true,
	});
}

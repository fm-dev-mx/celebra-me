/**
 * The album behind a demo invitation. Demos have no `event_memory_settings` row,
 * so the space is derived from the bundled content: always open, never stored.
 */

import { resolveInvitationContent } from '@/lib/invitation/content-resolver';
import { isEventType } from '@/lib/theme/theme-contract';
import type { MemoriesSpaceRecord } from '@/lib/memories/contract/catalog';
import {
	MEMORIES_DEFAULT_LIMIT_PROFILE,
	MEMORIES_LIMIT_PROFILES,
} from '@/lib/memories/contract/limits';
import { isMemoriesPublicSlug } from '@/lib/memories/contract/private-request';
import {
	buildMemoriesEventIdentity,
	fallbackMemoriesEventIdentity,
	type MemoriesEventIdentity,
} from './event-identity.service';

/** Every bundled demo slug starts with it, and a client slug must not. */
const DEMO_SLUG_PREFIX = 'demo-';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DemoMemorySpace {
	space: MemoriesSpaceRecord;
	identity: MemoriesEventIdentity;
}

export async function resolveDemoMemorySpace(
	publicSlug: unknown,
	now = new Date(),
): Promise<DemoMemorySpace | null> {
	if (!isMemoriesPublicSlug(publicSlug) || !publicSlug.startsWith(DEMO_SLUG_PREFIX)) return null;
	const resolution = await resolveInvitationContent(publicSlug);
	if (resolution?.source !== 'static') return null;
	// The album opens from its own section or from the button in the farewell.
	const { memories, thankYou } = resolution.viewModel.sections;
	if ((memories ?? thankYou?.memoriesLink)?.publicSlug !== publicSlug) return null;

	const { data } = resolution.eventEntry;
	const identity = buildMemoriesEventIdentity(
		{ viewModel: resolution.viewModel, rawContent: data },
		fallbackMemoriesEventIdentity({ eventTitle: data.title }),
		isEventType(data.eventType) ? data.eventType : null,
		now,
	);
	const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();
	const space: MemoriesSpaceRecord = {
		...MEMORIES_LIMIT_PROFILES[MEMORIES_DEFAULT_LIMIT_PROFILE],
		eventId: publicSlug,
		eventSlug: publicSlug,
		eventTitle: identity.names,
		publicSlug,
		enabled: true,
		timeZone: 'America/Mexico_City',
		uploadStartsAt: at(-1),
		uploadEndsAt: at(30),
		retentionEndsAt: at(60),
		entitlement: 'courtesy',
		expectedGuests: null,
		adminNote: null,
		shareVersion: 0,
		shareEnabledAt: null,
		createdAt: at(-1),
		updatedAt: at(-1),
	};
	return { space, identity };
}

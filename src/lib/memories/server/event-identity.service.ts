/**
 * The event's identity for the guest pages: names, date, theme preset and cover,
 * read from the published invitation. Server-only; the result is plain data safe
 * to pass to a client island. Any gap falls back to the space's title and the
 * default preset, so a memory page never breaks because an invitation changed.
 */

import {
	THEME_PRESETS,
	isEventType,
	type EventType,
	type ThemePreset,
} from '@/lib/theme/theme-contract';
import { resolveInvitationContent } from '@/lib/invitation/content-resolver';
import type { InvitationViewModel } from '@/lib/adapters/types';
import { resolveInvitationSchedule } from '@/lib/intake/invitation-validity';
import { findEventByIdService } from '@/lib/rsvp/repositories/event.repository';
import type { MemoriesSpaceRecord } from '@/lib/memories/contract/catalog';
import { safeErr } from '@/lib/server/safe-error';

export interface MemoriesEventIdentity {
	/** Display names as the invitation shows them, e.g. «Daniela & Martín»; the title otherwise. */
	names: string;
	/** `YYYY-MM-DD` in the event's local calendar. */
	eventDate: string | null;
	preset: ThemePreset;
	coverImage: string | null;
	/** CSS `object-position` of the cover, from the hero's focal point (e.g. «40% 70%»). */
	coverFocalPoint: string | null;
	/** The event's type, read even when the invitation is not published. */
	eventType: EventType | null;
	/** The invitation hero's name(s) alone; null when only the space title is known. */
	honoree: string | null;
}

const DEFAULT_PRESET: ThemePreset = 'jewelry-box';
// Two percentages only: the value lands in a style attribute.
const FOCAL_POINT = /^\d{1,3}(?:\.\d+)?% \d{1,3}(?:\.\d+)?%$/;

function readFocalPoint(...candidates: Array<string | undefined>): string | null {
	for (const candidate of candidates) {
		const value = candidate?.trim();
		if (value && FOCAL_POINT.test(value)) return value;
	}
	return null;
}

function isThemePreset(value: unknown): value is ThemePreset {
	return typeof value === 'string' && (THEME_PRESETS as readonly string[]).includes(value);
}

/** The identity a renderable invitation gives its memory page. */
export function buildMemoriesEventIdentity(
	{ viewModel, rawContent }: { viewModel: InvitationViewModel; rawContent: object },
	fallback: MemoriesEventIdentity,
	eventType: EventType | null,
	now: Date,
): MemoriesEventIdentity {
	const image = viewModel.hero.backgroundImage;
	const coverImage = typeof image?.src === 'string' ? image.src : (image?.src?.src ?? null);
	const preset = viewModel.theme.preset;
	const name = viewModel.hero.name.trim();
	const secondaryName = viewModel.hero.secondaryName?.trim();
	const honoree = name ? (secondaryName ? `${name} & ${secondaryName}` : name) : null;
	return {
		// The invitation hero renders the second name as «& Martín».
		names: honoree ?? fallback.names,
		eventDate: resolveInvitationSchedule('client', rawContent, now).eventDate ?? null,
		preset: isThemePreset(preset) ? preset : DEFAULT_PRESET,
		coverImage,
		coverFocalPoint: coverImage
			? readFocalPoint(viewModel.hero.focalPointMobile, viewModel.hero.focalPoint)
			: null,
		eventType,
		honoree,
	};
}

export function fallbackMemoriesEventIdentity(
	space: Pick<MemoriesSpaceRecord, 'eventTitle'>,
): MemoriesEventIdentity {
	return {
		names: space.eventTitle,
		eventDate: null,
		preset: DEFAULT_PRESET,
		coverImage: null,
		coverFocalPoint: null,
		eventType: null,
		honoree: null,
	};
}

export async function resolveMemoriesEventIdentity(
	space: Pick<MemoriesSpaceRecord, 'eventId' | 'eventTitle'>,
	now = new Date(),
): Promise<MemoriesEventIdentity> {
	const fallback = fallbackMemoriesEventIdentity(space);
	try {
		const event = await findEventByIdService(space.eventId);
		if (!event) return fallback;
		const eventType = isEventType(event.eventType) ? event.eventType : null;
		const resolution = await resolveInvitationContent(event.slug, event.eventType);
		if (!resolution || resolution.source !== 'published') return { ...fallback, eventType };
		return buildMemoriesEventIdentity(resolution, fallback, eventType, now);
	} catch (error) {
		console.error(
			'[memories] Event identity unavailable; using the space title.',
			safeErr(error),
		);
		return fallback;
	}
}

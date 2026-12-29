import {
	ROMINA_ASSET_SPECS,
	ROMINA_EVENT,
	buildRominaPublishedContent,
} from '../../scripts/provision/invitations/romina-rios-chaparro.ts';
import { mapDraftToPublished } from '@/lib/intake/mappers/draft-to-published.mapper';
import { mapNestedToDraftContent } from '@/lib/intake/services/draft-content-mapper';
import { locationDraftSchema } from '@/lib/intake/schemas/draft-sections.schema';
import { computeEffectiveContent } from '@/lib/intake/services/merge-content.service';
import { createPublicationComparison } from '@/lib/intake/services/publication-diff.service';
import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';

const assets = Object.fromEntries(
	ROMINA_ASSET_SPECS.map((asset, index) => [
		asset.key,
		{
			type: 'uploaded',
			assetId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
			src: `https://local.test/${asset.key}.webp`,
		},
	]),
);

const published = buildRominaPublishedContent(assets as never);
function compareDraft(draftContent: ReturnType<typeof mapNestedToDraftContent>) {
	const mapped = mapDraftToPublished({
		invitation: {
			title: ROMINA_EVENT.title,
			eventType: ROMINA_EVENT.eventType,
		},
		themePreset: ROMINA_EVENT.themeId,
		assetSlug: ROMINA_EVENT.assetSlug,
		draftContent: computeEffectiveContent(draftContent, published),
		priorPublishedContent: published,
	});
	const projected = eventContentSchema.parse(mapped);
	return createPublicationComparison({
		draftProjection: {
			content: projected,
			metadata: { title: ROMINA_EVENT.title, slug: ROMINA_EVENT.slug },
		},
		publishedProjection: {
			content: eventContentSchema.parse(published),
			metadata: { title: published.title, slug: ROMINA_EVENT.slug },
		},
	});
}

describe('published restore round-trip', () => {
	it('restores the real Romina snapshot to a clean preflight baseline', () => {
		const restoredDraft = mapNestedToDraftContent(published);
		const comparison = compareDraft(restoredDraft);

		expect(comparison.changedPaths).toEqual([]);
		expect(comparison.changedSections).toEqual([]);
	});

	it('reports exactly one envelope change after a restored draft is edited', () => {
		const editedDraft = mapNestedToDraftContent(published);
		editedDraft.envelope = {
			...editedDraft.envelope,
			envelopeName: 'Romina — edición intencional',
		};
		const comparison = compareDraft(editedDraft);

		expect(comparison.changedPaths).toEqual(['content.envelope.envelopeName']);
		expect(comparison.changedSections).toEqual([
			{
				path: 'content.envelope.envelopeName',
				sectionId: 'envelope',
				sectionLabel: 'Sobre / apertura',
			},
		]);
	});

	it('is structurally stable after multiple roundtrips', () => {
		let round = published;
		for (let i = 0; i < 3; i++) {
			const draft = mapNestedToDraftContent(round);
			const effective = computeEffectiveContent(draft, round);
			const mapped = mapDraftToPublished({
				invitation: {
					title: ROMINA_EVENT.title,
					eventType: ROMINA_EVENT.eventType,
				},
				themePreset: ROMINA_EVENT.themeId,
				assetSlug: ROMINA_EVENT.assetSlug,
				draftContent: effective,
				priorPublishedContent: round,
			});
			round = eventContentSchema.parse(mapped) as unknown as Record<string, unknown>;
		}

		const draft = mapNestedToDraftContent(round);
		const comparison = compareDraft(draft);

		expect(comparison.changedPaths).toEqual([]);
		expect(comparison.changedSections).toEqual([]);
	});
});

describe('venue duration through a republication', () => {
	type Venue = { id?: string; durationMinutes?: number };
	const venuesOf = (content: unknown) =>
		(content as { location: { venues: Venue[] } }).location.venues;
	const durations = venuesOf(published).map((_, index) => 60 + index * 30);
	const timed = {
		...published,
		location: {
			...(published.location as Record<string, unknown>),
			venues: venuesOf(published).map((venue, index) => ({
				...venue,
				durationMinutes: durations[index],
			})),
		},
	};
	const republish = (
		draftContent: ReturnType<typeof mapNestedToDraftContent>,
		prior: Record<string, unknown> = timed,
	) =>
		eventContentSchema.parse(
			mapDraftToPublished({
				invitation: { title: ROMINA_EVENT.title, eventType: ROMINA_EVENT.eventType },
				themePreset: ROMINA_EVENT.themeId,
				assetSlug: ROMINA_EVENT.assetSlug,
				draftContent: computeEffectiveContent(draftContent, prior),
				priorPublishedContent: prior,
			}),
		);

	it('keeps durationMinutes from published to draft and back', () => {
		const draft = mapNestedToDraftContent(timed);
		const saved = locationDraftSchema.parse(draft.location);

		expect(venuesOf({ location: saved }).map((venue) => venue.durationMinutes)).toEqual(
			durations,
		);
		expect(venuesOf(republish(draft)).map((venue) => venue.durationMinutes)).toEqual(durations);
	});

	it('keeps the published duration when a saved draft does not carry it', () => {
		const draft = mapNestedToDraftContent(published);

		expect(venuesOf(republish(draft)).map((venue) => venue.durationMinutes)).toEqual(durations);
	});

	const withIds = {
		...timed,
		location: {
			...timed.location,
			venues: timed.location.venues.map((venue, index) => ({
				...venue,
				id: venue.id ?? `venue-${index}`,
			})),
		},
	};

	it.each([
		['published venues with ids', withIds],
		['published venues without ids', timed],
	])('does not lend the duration to a venue added later (%s)', (_, prior) => {
		const draft = mapNestedToDraftContent(prior);
		const venues = draft.location?.venues ?? [];
		draft.location = {
			...draft.location,
			venues: [
				...venues,
				{ ...venues[0], id: 'venue_9', durationMinutes: undefined, isVisible: true },
			],
		};

		expect(venuesOf(republish(draft, prior)).at(-1)?.durationMinutes).toBeUndefined();
	});

	it('does not lend the duration to another venue of the same type', () => {
		const venue = timed.location.venues[0];
		const prior = {
			...timed,
			location: {
				...timed.location,
				venues: [venue, { ...venue, durationMinutes: undefined }],
			},
		};
		const draft = mapNestedToDraftContent(prior);

		expect(venuesOf(republish(draft, prior)).map((entry) => entry.durationMinutes)).toEqual([
			durations[0],
			undefined,
		]);
	});

	// Hidden venues are not published and legacy ids are not saved, so positions shift.
	it.each([
		['a draft that carries the duration', true],
		['a draft saved earlier', false],
	])('survives hiding and showing a venue without ids (%s)', (_, carries) => {
		const [ceremony, reception] = timed.location.venues;
		const prior = {
			...timed,
			location: {
				...timed.location,
				venues: [{ ...ceremony, durationMinutes: undefined }, reception],
			},
		};
		const draft = mapNestedToDraftContent(prior);
		const venues = draft.location?.venues ?? [];
		if (!carries) venues.forEach((venue) => delete venue.durationMinutes);
		const withCeremony = (isVisible: boolean) => ({
			...draft,
			location: { ...draft.location, venues: [{ ...venues[0], isVisible }, venues[1]] },
		});

		const hidden = republish(withCeremony(false), prior);
		const shown = republish(withCeremony(true), hidden as unknown as Record<string, unknown>);

		expect(venuesOf(shown).map((venue) => venue.durationMinutes)).toEqual([
			undefined,
			durations[1],
		]);
	});
});

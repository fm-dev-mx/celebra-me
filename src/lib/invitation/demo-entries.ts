import { DEMO_INVITATIONS } from '@/invitations/demos';
import {
	DEMO_ENTRY_CATALOG,
	DEMO_ENTRY_IDS,
	type DemoEntryChoice,
	type DemoEntryId,
} from '@/lib/invitation/demo-entry-catalog';
import { getDemoRouteSlug } from '@/lib/invitation/demo-routes';
import type { EventType } from '@/lib/theme/theme-contract';

const DEMO_ENTRY_PARAM = 'entrada';

/** Capture and gate switches: a new opening always starts closed. */
const DROPPED_PARAMS = [
	DEMO_ENTRY_PARAM,
	'animations',
	'forceEnvelope',
	'reveal',
	'screenshot',
	'skipEnvelope',
];

interface DemoEntryOption {
	id: DemoEntryId;
	name: string;
	label: string;
	description: string;
	href: string;
	isCurrent: boolean;
	isOriginal: boolean;
	/** Seconds of its clip without the sample name, for a visitor who typed another. */
	unnamedClip?: readonly [from: number, to: number];
}

export interface DemoEntrySelection {
	demoSlug: string;
	eventType: EventType;
	options: DemoEntryOption[];
	current: DemoEntryOption;
	/** What the page opens with instead of the demo's own; absent on the original. */
	borrowed?: DemoEntryChoice;
}

function buildEntryHref(path: string, search: URLSearchParams, entry?: DemoEntryId): string {
	const params = new URLSearchParams(search);
	for (const name of DROPPED_PARAMS) params.delete(name);
	if (entry) params.set(DEMO_ENTRY_PARAM, entry);
	const query = params.toString();
	return query ? `${path}?${query}` : path;
}

/**
 * The openings a demo offers and the one the address asks for. An unknown value, or an opening
 * this demo does not offer, shows the original; anything that is not a demo with declared
 * openings gets nothing, so the parameter has no effect on a client's invitation.
 */
export function resolveDemoEntrySelection(
	slug: string,
	search: URLSearchParams,
): DemoEntrySelection | undefined {
	const demo = DEMO_INVITATIONS.find((candidate) => candidate.slug === slug);
	const original = demo?.entries?.[0];
	if (!demo?.entries || !original) return undefined;

	const requested = DEMO_ENTRY_IDS.find((id) => id === search.get(DEMO_ENTRY_PARAM));
	const currentId = requested && demo.entries.includes(requested) ? requested : original;
	const path = `/${getDemoRouteSlug(slug) ?? `${demo.eventType}/${slug}`}`;
	const options = demo.entries.map((id) => ({
		id,
		name: DEMO_ENTRY_CATALOG[id].name,
		label: DEMO_ENTRY_CATALOG[id].label,
		description: DEMO_ENTRY_CATALOG[id].description,
		href: buildEntryHref(path, search, id === original ? undefined : id),
		isCurrent: id === currentId,
		isOriginal: id === original,
		unnamedClip: demo.sampleName?.unnamedClips?.[id],
	}));
	const current = options.find((option) => option.isCurrent);
	if (!current) return undefined;
	return {
		demoSlug: slug,
		eventType: demo.eventType,
		options,
		current,
		borrowed: current.isOriginal
			? undefined
			: { id: currentId, envelope: demo.entryContent?.[currentId] },
	};
}

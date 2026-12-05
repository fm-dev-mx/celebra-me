/**
 * Challenge progress kept only on the guest's phone. Storage may be missing or blocked
 * (private mode, strict settings): every access is guarded, and the page keeps working
 * with progress that simply lasts until the guest leaves the page.
 */

const KEY_PREFIX = 'celebra-me:memories-challenges:';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
	try {
		return typeof window === 'undefined' ? null : window.localStorage;
	} catch {
		return null;
	}
}

export function memoriesChallengeStorageKey(publicSlug: string): string {
	return `${KEY_PREFIX}${publicSlug}`;
}

/** Ids saved for this space, keeping only the ones the current list still has. */
export function loadMemoriesChallengeProgress(
	publicSlug: string,
	knownIds: readonly string[],
	storage: StorageLike | null = defaultStorage(),
): string[] {
	if (!storage) return [];
	try {
		const raw = storage.getItem(memoriesChallengeStorageKey(publicSlug));
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const saved = new Set(parsed.filter((id): id is string => typeof id === 'string'));
		return knownIds.filter((id) => saved.has(id));
	} catch {
		return [];
	}
}

const PROBE_KEY = `${KEY_PREFIX}probe`;

/** Whether this browser will keep progress after the page closes (storage present and writable). */
export function canKeepMemoriesChallengeProgress(
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(PROBE_KEY, '1');
		storage.removeItem(PROBE_KEY);
		return true;
	} catch {
		return false;
	}
}

/** Returns false when the phone would not keep it; the caller keeps it in memory. */
export function saveMemoriesChallengeProgress(
	publicSlug: string,
	doneIds: readonly string[],
	storage: StorageLike | null = defaultStorage(),
): boolean {
	if (!storage) return false;
	try {
		storage.setItem(memoriesChallengeStorageKey(publicSlug), JSON.stringify(doneIds));
		return true;
	} catch {
		return false;
	}
}

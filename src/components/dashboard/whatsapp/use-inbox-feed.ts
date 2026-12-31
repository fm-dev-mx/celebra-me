import { useCallback, useEffect, useRef, useState } from 'react';
import type { InboxPageOf } from '@/lib/whatsapp/inbox-view';

const REFRESH_MS = 20_000;

type FeedPhase = 'loading' | 'ready' | 'error' | 'loading-more' | 'error-more';

interface FeedSource<T> {
	load: (cursor: string | null) => Promise<InboxPageOf<T>>;
	momentOf: (item: T) => string;
}

/** Puts the newest page over what is shown, or starts again when messages are missing between. */
function mergeNewest<T extends { id: string }>(
	shown: InboxPageOf<T> | null,
	newest: InboxPageOf<T>,
	momentOf: (item: T) => string,
): InboxPageOf<T> {
	const last = newest.items.at(-1);
	if (!shown?.items.length || !last || !newest.nextCursor) return newest;
	if (momentOf(last) > momentOf(shown.items[0])) return newest;
	const fresh = new Set(newest.items.map(({ id }) => id));
	const older = shown.items.filter(
		(item) => !fresh.has(item.id) && momentOf(item) <= momentOf(last),
	);
	return older.length
		? { items: [...newest.items, ...older], nextCursor: shown.nextCursor }
		: newest;
}

/**
 * A list with the newest first that keeps itself up to date while the page is visible. A `source`
 * that changes starts another list, so it must be the same between renders of the same list.
 */
export function useInboxFeed<T extends { id: string }>(source: FeedSource<T>) {
	const { load, momentOf } = source;
	const [page, setPage] = useState<InboxPageOf<T> | null>(null);
	const [phase, setPhase] = useState<FeedPhase>('loading');
	/** The last update failed, so what is shown may be old. */
	const [isStale, setIsStale] = useState(false);
	const latest = useRef(0);

	const refresh = useCallback(async () => {
		const current = ++latest.current;
		try {
			const newest = await load(null);
			if (latest.current !== current) return;
			setPage((shown) => mergeNewest(shown, newest, momentOf));
			setPhase((now) => (now === 'loading' || now === 'error' ? 'ready' : now));
			setIsStale(false);
		} catch {
			if (latest.current !== current) return;
			setPhase((now) => (now === 'loading' ? 'error' : now));
			setIsStale(true);
		}
	}, [load, momentOf]);

	const reload = useCallback(() => {
		setPhase('loading');
		return refresh();
	}, [refresh]);

	useEffect(() => {
		setPage(null);
		void reload();
		const refreshIfVisible = () => {
			if (document.visibilityState === 'visible') void refresh();
		};
		const timer = setInterval(refreshIfVisible, REFRESH_MS);
		document.addEventListener('visibilitychange', refreshIfVisible);
		return () => {
			latest.current++;
			clearInterval(timer);
			document.removeEventListener('visibilitychange', refreshIfVisible);
		};
	}, [reload, refresh]);

	/** Answers the first item added, so the keyboard can continue from there. */
	async function loadMore(): Promise<string | null> {
		const cursor = page?.nextCursor;
		if (!cursor || phase === 'loading-more') return null;
		setPhase('loading-more');
		try {
			const older = await load(cursor);
			setPage((shown) => {
				// An update may have started the list again in the meantime.
				if (shown?.nextCursor !== cursor) return shown;
				const known = new Set(shown.items.map(({ id }) => id));
				const added = older.items.filter(({ id }) => !known.has(id));
				return { items: [...shown.items, ...added], nextCursor: older.nextCursor };
			});
			setPhase('ready');
			return older.items[0]?.id ?? null;
		} catch {
			setPhase('error-more');
			return null;
		}
	}

	const update = useCallback(
		(id: string, changes: Partial<T>) =>
			setPage(
				(shown) =>
					shown && {
						...shown,
						items: shown.items.map((item) =>
							item.id === id ? { ...item, ...changes } : item,
						),
					},
			),
		[],
	);

	return {
		items: page?.items ?? null,
		hasMore: Boolean(page?.nextCursor),
		phase,
		isStale,
		reload,
		refresh,
		loadMore,
		update,
	};
}

export type InboxFeed<T extends { id: string }> = ReturnType<typeof useInboxFeed<T>>;

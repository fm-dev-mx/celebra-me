import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchClients } from '@/components/dashboard/clients/clients-api';
import { CLIENT_PAGE_SIZE, type ClientFilter, type ClientList } from '@/lib/commercial/client-view';

type ListPhase = 'loading' | 'ready' | 'error' | 'loading-more' | 'error-more';

function appendPage(list: ClientList, page: ClientList): ClientList {
	// A client can move between pages while they are read; it is still shown once.
	const shown = new Set(list.items.map((item) => item.key));
	return {
		...page,
		items: [...list.items, ...page.items.filter((item) => !shown.has(item.key))],
	};
}

/** The filtered list and its pages. A late answer to an earlier filter or search is dropped. */
export function useClientList(filter: ClientFilter | null, query: string) {
	const [list, setList] = useState<ClientList | null>(null);
	const [phase, setPhase] = useState<ListPhase>('loading');
	const generation = useRef(0);

	const load = useCallback(
		async (upTo: number) => {
			if (!filter) return;
			const current = ++generation.current;
			try {
				let next = await fetchClients(filter, query, 0);
				while (next.nextOffset !== null && next.nextOffset < upTo)
					next = appendPage(next, await fetchClients(filter, query, next.nextOffset));
				if (generation.current !== current) return;
				setList(next);
				setPhase('ready');
			} catch {
				if (generation.current === current) setPhase('error');
			}
		},
		[filter, query],
	);

	const reload = useCallback(() => {
		setPhase('loading');
		void load(CLIENT_PAGE_SIZE);
	}, [load]);

	useEffect(() => {
		reload();
		return () => {
			generation.current++;
		};
	}, [reload]);

	// A save can answer after the filter changed, so what is read again is what is on screen now.
	const latest = useRef({ load, shown: CLIENT_PAGE_SIZE });
	useEffect(() => {
		latest.current = { load, shown: list?.items.length ?? CLIENT_PAGE_SIZE };
	}, [load, list]);

	/** Reads again everything on screen without taking it away. */
	const refresh = useCallback(() => latest.current.load(latest.current.shown), []);

	/** Answers the first client added, so the keyboard can continue from there. */
	async function loadMore(): Promise<string | null> {
		if (!filter || !list || list.nextOffset === null) return null;
		const current = ++generation.current;
		setPhase('loading-more');
		try {
			const next = appendPage(list, await fetchClients(filter, query, list.nextOffset));
			if (generation.current !== current) return null;
			setList(next);
			setPhase('ready');
			return next.items[list.items.length]?.key ?? null;
		} catch {
			if (generation.current === current) setPhase('error-more');
			return null;
		}
	}

	return { list, phase, reload, refresh, loadMore };
}

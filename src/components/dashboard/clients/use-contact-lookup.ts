import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fetchClient, fetchClients } from '@/components/dashboard/clients/clients-api';
import { contactKind, prospectFolio } from '@/components/dashboard/clients/order-form';
import { lookUpLead } from '@/components/dashboard/sales/quick-sale-api';
import type { ClientDetail } from '@/lib/commercial/client-view';
import { normalizeCommercialPhone } from '@/lib/commercial/phone';
import type { SaleLead } from '@/lib/commercial/quick-sale/sale-lead';

export type ContactLookup =
	/** `unknown`: nobody has that phone yet. `offline`: the search says nothing about it. */
	| { status: 'idle' | 'loading' | 'unknown' | 'offline' }
	| { status: 'rejected'; message: string }
	/** `lead`: the prospect the order closes; null for someone who only comes back to buy. */
	| { status: 'found'; detail: ClientDetail | null; lead: SaleLead | null };

async function findByFolio(folio: string): Promise<ContactLookup> {
	const [answer, detail] = await Promise.all([
		lookUpLead(folio, api),
		fetchClient(folio).catch(() => null),
	]);
	return answer.status === 'found' ? { status: 'found', detail, lead: answer.lead } : answer;
}

async function findByPhone(national: string): Promise<ContactLookup> {
	try {
		const { items } = await fetchClients('todas', national, 0);
		const match = items.find(
			({ phone }) => normalizeCommercialPhone(phone ?? undefined)?.national === national,
		);
		if (!match) return { status: 'unknown' };
		const detail = await fetchClient(match.key);
		const folio = prospectFolio(detail);
		const answer = folio ? await lookUpLead(folio, api) : null;
		if (answer?.status === 'offline') return answer;
		return { status: 'found', detail, lead: answer?.status === 'found' ? answer.lead : null };
	} catch {
		return { status: 'offline' };
	}
}

/** Whose folio or phone it is. Only the newest search answers. */
export function useContactLookup(
	onFound: (found: Extract<ContactLookup, { status: 'found' }>) => void,
) {
	const [lookup, setLookup] = useState<ContactLookup>({ status: 'idle' });
	const generation = useRef(0);
	const latestOnFound = useRef(onFound);
	useEffect(() => {
		latestOnFound.current = onFound;
	});
	useEffect(
		() => () => {
			generation.current++;
		},
		[],
	);

	/** `key` as `contactKey` gives it; null forgets the last search. */
	const search = useCallback(async (key: string | null) => {
		const current = ++generation.current;
		setLookup({ status: key ? 'loading' : 'idle' });
		if (!key) return;
		const find = contactKind(key) === 'folio' ? findByFolio : findByPhone;
		const answer = await find(key);
		if (generation.current !== current) return;
		setLookup(answer);
		if (answer.status === 'found') latestOnFound.current(answer);
	}, []);

	return { lookup, search };
}

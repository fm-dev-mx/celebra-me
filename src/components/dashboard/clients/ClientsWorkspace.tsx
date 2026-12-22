import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import ClientPanel from '@/components/dashboard/clients/ClientPanel';
import ClientsList from '@/components/dashboard/clients/ClientsList';
import { clientTitle } from '@/components/dashboard/clients/ClientTags';
import { useClientList } from '@/components/dashboard/clients/use-client-list';
import {
	DEFAULT_CLIENT_FILTER,
	parseClientFilter,
	type ClientFilter,
} from '@/lib/commercial/client-view';
import { formatMxn } from '@/lib/shared/dashboard-format';

const SEARCH_DELAY_MS = 300;

/** What the address keeps. A search is left out: it can be a name, a phone or an email. */
interface Address {
	filter: ClientFilter;
	client: string | null;
}

function readAddress(): Address {
	const params = new URLSearchParams(window.location.search);
	return { filter: parseClientFilter(params.get('filtro')), client: params.get('cliente') };
}

function buildAddress({ filter, client }: Address): string {
	const params = new URLSearchParams();
	if (filter !== DEFAULT_CLIENT_FILTER) params.set('filtro', filter);
	if (client) params.set('cliente', client);
	return window.location.pathname + (params.size ? `?${params}` : '');
}

/** Matches the `lg` breakpoint of the styles, where list and client stand side by side. */
const showsBoth = () => window.matchMedia('(min-width: 992px)').matches;

/** `instant`: the page's CSS `scroll-behavior: smooth` would animate the way back to the card. */
const scrollPage = (top: number) => window.scrollTo({ top, left: 0, behavior: 'instant' });

/** Every client once, from first contact to payment, with what to do next. */
export default function ClientsWorkspace() {
	const [address, setAddress] = useState<Address | null>(null);
	const [search, setSearch] = useState('');
	const [query, setQuery] = useState('');
	const root = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	/** Where the list was when a client was opened from it. */
	const leftAt = useRef<{ scroll: number; key: string } | null>(null);
	const focusHeading = useRef(false);

	const clients = useClientList(address?.filter ?? null, query);
	const { list, refresh } = clients;
	const client = address?.client ?? null;

	useEffect(() => {
		const sync = () => setAddress(readAddress());
		sync();
		window.addEventListener('popstate', sync);
		return () => window.removeEventListener('popstate', sync);
	}, []);

	useEffect(() => {
		const timer = setTimeout(
			() => setQuery(search.trim()),
			search.trim() ? SEARCH_DELAY_MS : 0,
		);
		return () => clearTimeout(timer);
	}, [search]);

	// The browser can bring this page back as it was left, after a payment on another screen.
	useEffect(() => {
		const onShow = (event: PageTransitionEvent) => {
			if (event.persisted) window.location.reload();
		};
		window.addEventListener('pageshow', onShow);
		return () => window.removeEventListener('pageshow', onShow);
	}, []);

	const focusCard = (key: string) =>
		root.current
			?.querySelector<HTMLElement>(`[data-client="${CSS.escape(key)}"]`)
			?.focus({ preventScroll: true });

	useLayoutEffect(() => {
		if (client) {
			if (!focusHeading.current) return;
			focusHeading.current = false;
			if (!showsBoth()) scrollPage(0);
			heading.current?.focus({ preventScroll: true });
		} else if (leftAt.current) {
			const { scroll, key } = leftAt.current;
			leftAt.current = null;
			if (!showsBoth()) scrollPage(scroll);
			focusCard(key);
		}
	}, [client]);

	function navigate(next: Address, mode: 'push' | 'replace') {
		const state = mode === 'push' ? { fromList: true } : window.history.state;
		window.history[mode === 'push' ? 'pushState' : 'replaceState'](
			state,
			'',
			buildAddress(next),
		);
		setAddress(next);
	}

	function openClient(key: string) {
		if (!address) return;
		if (!client || showsBoth()) leftAt.current = { scroll: window.scrollY, key };
		focusHeading.current = true;
		if (key === client) heading.current?.focus();
		else navigate({ ...address, client: key }, 'push');
	}

	function backToList() {
		if (window.history.state?.fromList) window.history.back();
		else if (address) navigate({ ...address, client: null }, 'replace');
	}

	function changeFilter(filter: ClientFilter) {
		if (!address) return;
		setSearch('');
		setQuery('');
		navigate({ ...address, filter }, 'replace');
	}

	async function showMore() {
		const added = await clients.loadMore();
		if (added) requestAnimationFrame(() => focusCard(added));
	}

	const known = list?.items.find((item) => item.key === client);
	return (
		<div
			ref={root}
			className="clients"
			data-ready={address !== null}
			data-view={client ? 'client' : 'list'}
		>
			<div className="clients__top">
				<p>
					{list && (
						<>
							Precio vigente de Invitación Completa:{' '}
							<strong>{formatMxn(list.currentPrice)}</strong>
						</>
					)}
				</p>
				<a className="btn-secondary" href="/dashboard/pedidos">
					Nuevo pedido
				</a>
			</div>
			<section className="clients__list" aria-label="Lista de clientes">
				<ClientsList
					filter={address?.filter ?? DEFAULT_CLIENT_FILTER}
					search={search}
					query={query}
					selectedKey={client}
					clients={clients}
					onSearch={setSearch}
					onFilter={changeFilter}
					onOpen={openClient}
					onMore={() => void showMore()}
				/>
			</section>
			<section className="clients__detail" aria-label="Cliente">
				{client ? (
					<ClientPanel
						key={client}
						reference={client}
						knownTitle={known ? clientTitle(known) : null}
						currentPrice={list?.currentPrice ?? null}
						heading={heading}
						onBack={backToList}
						onChanged={() => void refresh()}
					/>
				) : (
					<p className="clients__empty">Seleccione a un cliente para ver sus pasos.</p>
				)}
			</section>
		</div>
	);
}

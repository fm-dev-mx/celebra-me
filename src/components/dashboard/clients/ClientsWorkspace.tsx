import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import ClientPanel from '@/components/dashboard/clients/ClientPanel';
import ClientsList from '@/components/dashboard/clients/ClientsList';
import { clientTitle } from '@/components/dashboard/clients/ClientTags';
import NewOrder from '@/components/dashboard/clients/NewOrder';
import type { SavedOrder } from '@/components/dashboard/clients/OrderForm';
import { useClientList } from '@/components/dashboard/clients/use-client-list';
import LeadCardNotice, {
	leadCardText,
	pendingLeadCard,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import {
	DEFAULT_CLIENT_FILTER,
	newOrderHref,
	parseClientFilter,
	type ClientFilter,
} from '@/lib/commercial/client-view';
import { formatMxn } from '@/lib/shared/dashboard-format';

const SEARCH_DELAY_MS = 300;
/** Marks the top button like a card, so the focus can come back to it. */
const NEW_ORDER_KEY = 'nuevo';

/** What the address keeps. A search is left out: it can be a name, a phone or an email. */
interface Address {
	filter: ClientFilter;
	client: string | null;
	/** The new order form is open, filled in from the client when there is one. */
	order: boolean;
	/** The order whose payment form is open. */
	payment: string | null;
}

/** Until the address is read, which only the browser can do. */
const START: Address = {
	filter: DEFAULT_CLIENT_FILTER,
	client: null,
	order: false,
	payment: null,
};

function readAddress(search = window.location.search): Address {
	const params = new URLSearchParams(search);
	const order = params.get('pedido') === 'nuevo';
	return {
		filter: parseClientFilter(params.get('filtro')),
		client: params.get('cliente'),
		order,
		payment: order ? null : params.get('pago'),
	};
}

function buildAddress({ filter, client, order, payment }: Address): string {
	const params = new URLSearchParams();
	if (filter !== DEFAULT_CLIENT_FILTER) params.set('filtro', filter);
	if (client) params.set('cliente', client);
	if (order) params.set('pedido', 'nuevo');
	if (client && payment) params.set('pago', payment);
	return window.location.pathname + (params.size ? `?${params}` : '');
}

/** Matches the `lg` breakpoint of the styles, where list and client stand side by side. */
const showsBoth = () => window.matchMedia('(min-width: 992px)').matches;

/** `instant`: the page's CSS `scroll-behavior: smooth` would animate the way back to the card. */
const scrollPage = (top: number) => window.scrollTo({ top, left: 0, behavior: 'instant' });

/** Every client once, from first contact to payment, with what to do next. */
export default function ClientsWorkspace({ userId }: { userId: string }) {
	const [address, setAddress] = useState<Address | null>(null);
	const [search, setSearch] = useState('');
	const [query, setQuery] = useState('');
	const [saved, setSaved] = useState<{ client: string; notice: string } | null>(null);
	const [leadCard, setLeadCard] = useState<LeadCardOutcome | null>(null);
	const root = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	/** Where the list was when a client or the new order was opened from it. */
	const leftAt = useRef<{ scroll: number; key: string } | null>(null);
	const focusHeading = useRef(false);

	const clients = useClientList(address?.filter ?? null, query);
	const { list, refresh } = clients;
	const { filter, client, order, payment } = address ?? START;
	const isListOnly = !client && !order;

	useEffect(() => {
		const onPopState = () => {
			focusHeading.current = true;
			setAddress(readAddress());
		};
		setAddress(readAddress());
		window.addEventListener('popstate', onPopState);
		return () => window.removeEventListener('popstate', onPopState);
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
		const focuses = focusHeading.current;
		focusHeading.current = false;
		if (client || order) {
			if (!focuses) return;
			if (!showsBoth()) scrollPage(0);
			heading.current?.focus({ preventScroll: true });
		} else if (leftAt.current) {
			const { scroll, key } = leftAt.current;
			leftAt.current = null;
			if (!showsBoth()) scrollPage(scroll);
			focusCard(key);
		}
	}, [client, order]);

	/** `pushed`: Back stays in this screen. `fromList`: and it shows the list again. */
	function navigate(next: Address, mode: 'push' | 'replace') {
		if (mode === 'push')
			window.history.pushState(
				{ pushed: true, fromList: isListOnly },
				'',
				buildAddress(next),
			);
		else window.history.replaceState(window.history.state, '', buildAddress(next));
		setAddress(next);
	}

	/** Opens a client, a payment or the new order; `key` is where the focus comes back to. */
	function open(next: Address, key: string) {
		if (isListOnly || showsBoth()) leftAt.current = { scroll: window.scrollY, key };
		if (next.client !== client || next.order !== order) focusHeading.current = true;
		navigate(next, 'push');
	}

	function openClient(key: string) {
		if (!address) return;
		if (key === client && !order) heading.current?.focus();
		else open({ ...address, client: key, order: false, payment: null }, key);
	}

	/** Links to this same screen open in place; the rest, and new tabs, are the browser's. */
	function follow(event: MouseEvent<HTMLAnchorElement>, from: string | null) {
		const link = event.currentTarget;
		const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (!address || opensElsewhere || link.pathname !== window.location.pathname) return;
		event.preventDefault();
		const next = { ...readAddress(link.search), filter: address.filter, client: from };
		if (buildAddress(next) !== buildAddress(address)) open(next, from ?? NEW_ORDER_KEY);
	}

	function backToList() {
		if (window.history.state?.fromList) window.history.back();
		else if (address)
			navigate({ ...address, client: null, order: false, payment: null }, 'replace');
	}

	function closeOrder() {
		if (window.history.state?.pushed) return window.history.back();
		focusHeading.current = true;
		if (address) navigate({ ...address, order: false }, 'replace');
	}

	/** From the list it leaves the client open; from the client it goes back a step. */
	function closePayment() {
		const { pushed, fromList } = window.history.state ?? {};
		if (pushed && !fromList) window.history.back();
		else if (address) navigate({ ...address, payment: null }, 'replace');
	}

	function onChanged(outcome?: LeadCardOutcome) {
		setLeadCard((current) => pendingLeadCard(current, outcome));
		void refresh();
	}

	function onOrderSaved({ orderNumber, notice, outcome }: SavedOrder) {
		onChanged(outcome);
		// The answer can arrive after the person left the form; what they opened stays.
		const current = readAddress();
		if (!current.order || current.client !== client) return;
		setSaved({
			client: orderNumber,
			notice: `${notice} ${leadCardText(outcome.leadCard)}`.trim(),
		});
		focusHeading.current = true;
		navigate({ ...current, client: orderNumber, order: false }, 'replace');
	}

	function changeFilter(next: ClientFilter) {
		if (!address) return;
		setSearch('');
		setQuery('');
		navigate({ ...address, filter: next }, 'replace');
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
			data-view={isListOnly ? 'list' : 'client'}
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
				<a
					className="btn-secondary"
					href={newOrderHref(null)}
					data-client={NEW_ORDER_KEY}
					onClick={(event) => follow(event, null)}
				>
					Nuevo pedido
				</a>
			</div>
			<section className="clients__list" aria-label="Lista de clientes">
				<ClientsList
					filter={filter}
					search={search}
					query={query}
					selectedKey={client}
					clients={clients}
					onSearch={setSearch}
					onFilter={changeFilter}
					onOpen={openClient}
					onFollow={follow}
					onMore={() => void showMore()}
				/>
			</section>
			<section className="clients__detail" aria-label={order ? 'Nuevo pedido' : 'Cliente'}>
				<LeadCardNotice outcome={leadCard} />
				{order && (
					<NewOrder
						key={client}
						userId={userId}
						client={client}
						heading={heading}
						onBack={closeOrder}
						onSaved={onOrderSaved}
					/>
				)}
				{client && !order && (
					<ClientPanel
						key={client}
						reference={client}
						knownTitle={known ? clientTitle(known) : null}
						currentPrice={list?.currentPrice ?? null}
						heading={heading}
						payment={payment}
						savedNotice={saved?.client === client ? saved.notice : null}
						onBack={backToList}
						onFollow={follow}
						onClosePayment={closePayment}
						onChanged={onChanged}
					/>
				)}
				{isListOnly && (
					<p className="clients__empty">Seleccione a un cliente para ver sus pasos.</p>
				)}
			</section>
		</div>
	);
}

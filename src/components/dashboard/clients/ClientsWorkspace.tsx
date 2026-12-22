import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import ClientPanel from '@/components/dashboard/clients/ClientPanel';
import ClientsList from '@/components/dashboard/clients/ClientsList';
import { clientTitle } from '@/components/dashboard/clients/ClientTags';
import NewOrder from '@/components/dashboard/clients/NewOrder';
import type { SavedOrder } from '@/components/dashboard/clients/OrderForm';
import SalesTools, { DataToReview } from '@/components/dashboard/clients/SalesTools';
import { useClientList } from '@/components/dashboard/clients/use-client-list';
import LeadCardNotice, {
	leadCardText,
	pendingLeadCard,
	type LeadCardOutcome,
} from '@/components/dashboard/commercial/LeadCardNotice';
import {
	DEFAULT_CLIENT_FILTER,
	newOrderHref,
	ORDER_WORKS,
	parseClientFilter,
	type ClientFilter,
	type ClientSummary,
	type OpenWork,
} from '@/lib/commercial/client-view';
import { formatMxn } from '@/lib/shared/dashboard-format';
import type { DemoInventoryItem } from '@/lib/tracking/demo-conversion-report';

const SEARCH_DELAY_MS = 300;
/** Marks the top button like a card, so the focus can come back to it. */
const NEW_ORDER_KEY = 'nuevo';

/** What the address keeps. A search is left out: it can be a name, a phone or an email. */
interface Address {
	filter: ClientFilter;
	client: string | null;
	/** The new order form is open, filled in from the client when there is one. */
	order: boolean;
	/** The invitation the new order is for, when it was opened from one. */
	invitation: string | null;
	/** The form open on one of the client's orders. */
	work: OpenWork | null;
}

/** Until the address is read, which only the browser can do. */
const START: Address = {
	filter: DEFAULT_CLIENT_FILTER,
	client: null,
	order: false,
	invitation: null,
	work: null,
};

function readWork(params: URLSearchParams): OpenWork | null {
	const kind = ORDER_WORKS.find((name) => params.get(name));
	return kind ? { kind, orderId: params.get(kind) ?? '' } : null;
}

function readAddress(search = window.location.search): Address {
	const params = new URLSearchParams(search);
	const order = params.get('pedido') === 'nuevo';
	return {
		filter: parseClientFilter(params.get('filtro')),
		client: params.get('cliente'),
		order,
		invitation: order ? params.get('invitacion') : null,
		work: order ? null : readWork(params),
	};
}

function buildAddress({ filter, client, order, invitation, work }: Address): string {
	const params = new URLSearchParams();
	if (filter !== DEFAULT_CLIENT_FILTER) params.set('filtro', filter);
	if (client) params.set('cliente', client);
	if (order) params.set('pedido', 'nuevo');
	if (order && invitation) params.set('invitacion', invitation);
	if (client && work) params.set(work.kind, work.orderId);
	return window.location.pathname + (params.size ? `?${params}` : '');
}

/** Matches the `lg` breakpoint of the styles, where list and client stand side by side. */
const showsBoth = () => window.matchMedia('(min-width: 992px)').matches;

/** `instant`: the page's CSS `scroll-behavior: smooth` would animate the way back to the card. */
const scrollPage = (top: number) => window.scrollTo({ top, left: 0, behavior: 'instant' });

/** The client's name when the list already has it, so the title does not wait. */
function knownTitle(items: ClientSummary[] | undefined, key: string): string | null {
	const known = items?.find((item) => item.key === key);
	return known ? clientTitle(known) : null;
}

interface SavedNotice {
	client: string;
	notice: string;
}

/** What was just saved, only for the client it was saved for. */
const noticeFor = (saved: SavedNotice | null, key: string) =>
	saved?.client === key ? saved.notice : null;

/** Every client once, from first contact to payment, with what to do next. */
export default function ClientsWorkspace({
	userId,
	demoInventory = null,
}: {
	userId: string;
	/** Null when the demos could not be read. */
	demoInventory?: DemoInventoryItem[] | null;
}) {
	const [address, setAddress] = useState<Address | null>(null);
	const [search, setSearch] = useState('');
	const [query, setQuery] = useState('');
	const [saved, setSaved] = useState<SavedNotice | null>(null);
	const [leadCard, setLeadCard] = useState<LeadCardOutcome | null>(null);
	const root = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	/** Where the list was when a client or the new order was opened from it. */
	const leftAt = useRef<{ scroll: number; key: string } | null>(null);
	const focusHeading = useRef(false);

	const clients = useClientList(address?.filter ?? null, query);
	const { list, refresh } = clients;
	const { filter, client, order, invitation, work } = address ?? START;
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
		else open({ ...START, filter, client: key }, key);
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
		else navigate({ ...START, filter }, 'replace');
	}

	function closeOrder() {
		if (window.history.state?.pushed) return window.history.back();
		focusHeading.current = true;
		navigate({ ...START, filter, client }, 'replace');
	}

	/** From the list it leaves the client open; from the client it goes back a step. */
	function closeWork() {
		const { pushed, fromList } = window.history.state ?? {};
		if (pushed && !fromList) window.history.back();
		else navigate({ ...START, filter, client }, 'replace');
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
		navigate({ ...START, filter: current.filter, client: orderNumber }, 'replace');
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

	const showsTools = address !== null && isListOnly;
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
			{showsTools && (
				<DataToReview
					onOpenWork={(reference, kind, orderId) =>
						open(
							{ ...START, filter, client: reference, work: { kind, orderId } },
							reference,
						)
					}
				/>
			)}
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
						key={`${client} ${invitation}`}
						userId={userId}
						client={client}
						invitation={invitation}
						heading={heading}
						onBack={closeOrder}
						onSaved={onOrderSaved}
					/>
				)}
				{client && !order && (
					<ClientPanel
						key={client}
						reference={client}
						knownTitle={knownTitle(list?.items, client)}
						currentPrice={list?.currentPrice ?? null}
						heading={heading}
						work={work}
						savedNotice={noticeFor(saved, client)}
						onBack={backToList}
						onFollow={follow}
						onCloseWork={closeWork}
						onChanged={onChanged}
					/>
				)}
				{isListOnly && (
					<p className="clients__empty">Seleccione a un cliente para ver sus pasos.</p>
				)}
			</section>
			{showsTools && (
				<SalesTools demoInventory={demoInventory} onChanged={() => onChanged()} />
			)}
		</div>
	);
}

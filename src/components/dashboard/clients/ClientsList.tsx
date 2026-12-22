import ClientCard, { type FollowLink } from '@/components/dashboard/clients/ClientCard';
import { formatDay } from '@/components/dashboard/clients/ClientTags';
import type { useClientList } from '@/components/dashboard/clients/use-client-list';
import {
	CLIENT_FILTER_LABELS,
	CLIENT_FILTERS,
	type ClientFilter,
	type ClientList,
	type ClientSearchIssue,
} from '@/lib/commercial/client-view';

const MAIN_FILTERS = CLIENT_FILTERS.filter((filter) => filter !== 'sin-identificar');

const SEARCH_ISSUES: Record<ClientSearchIssue, (query: string) => string> = {
	unknown_folio: (query) =>
		`No existe el folio ${query.toUpperCase()}. Revíselo: es CM- y seis letras o números.`,
	incomplete_phone: () => 'Al teléfono le faltan números. Escriba los 10.',
	no_match: (query) => `Nadie coincide con «${query}».`,
};

function EmptyList({
	list,
	filter,
	query,
	onOpen,
}: {
	list: ClientList;
	filter: ClientFilter;
	query: string;
	onOpen: (key: string) => void;
}) {
	const { nextEvent, searchIssue } = list;
	if (searchIssue) return <p className="clients__empty">{SEARCH_ISSUES[searchIssue](query)}</p>;
	if (filter !== 'por-atender')
		return <p className="clients__empty">No hay nadie en «{CLIENT_FILTER_LABELS[filter]}».</p>;
	return (
		<div className="clients__empty">
			<h3>Todo al día</h3>
			{nextEvent ? (
				<>
					<p>
						Próximo evento: {nextEvent.name}, {formatDay(nextEvent.eventDate)}.
					</p>
					<button
						type="button"
						className="btn-secondary"
						data-client={nextEvent.key}
						onClick={() => onOpen(nextEvent.key)}
					>
						Ver<span className="sr-only"> a {nextEvent.name}</span>
					</button>
				</>
			) : (
				<p>No hay eventos próximos.</p>
			)}
		</div>
	);
}

interface Props {
	filter: ClientFilter;
	/** What the box shows, and the part already sent. */
	search: string;
	query: string;
	selectedKey: string | null;
	clients: Omit<ReturnType<typeof useClientList>, 'refresh'>;
	onSearch: (value: string) => void;
	onFilter: (filter: ClientFilter) => void;
	onOpen: (key: string) => void;
	onFollow: FollowLink;
	onMore: () => void;
}

/** The search box, the filters with their counts and the page of clients. */
export default function ClientsList(props: Props) {
	const { filter, query, clients, onFilter, onOpen } = props;
	const { list, phase } = clients;
	const counts = list?.counts;
	const unidentified = counts?.['sin-identificar'] ?? 0;
	const isActive = (value: ClientFilter) => !query && filter === value;
	const showsItems = list && phase !== 'loading' && phase !== 'error';

	return (
		<>
			<form role="search" onSubmit={(event) => event.preventDefault()}>
				<label htmlFor="clients-search">Buscar cliente</label>
				<input
					id="clients-search"
					type="search"
					autoComplete="off"
					maxLength={80}
					placeholder="Folio, teléfono, nombre, correo o pedido"
					value={props.search}
					onChange={(event) => props.onSearch(event.target.value)}
				/>
			</form>
			<div className="clients__filters" role="group" aria-label="Filtrar clientes">
				{MAIN_FILTERS.map((value) => (
					<button
						key={value}
						type="button"
						className="clients__filter"
						aria-pressed={isActive(value)}
						onClick={() => onFilter(value)}
					>
						{CLIENT_FILTER_LABELS[value]}
						{counts && <span> {counts[value]}</span>}
					</button>
				))}
			</div>

			{phase === 'loading' && <p role="status">Cargando clientes…</p>}
			{phase === 'error' && (
				<div role="alert" className="clients__error">
					<p>No se pudo cargar la lista.</p>
					<button type="button" className="btn-secondary" onClick={clients.reload}>
						Reintentar
					</button>
				</div>
			)}
			{showsItems && (
				<>
					{filter === 'sin-identificar' && !query && (
						<p className="clients__meta">
							Folios sin nombre ni teléfono. No cuentan como pendientes.
						</p>
					)}
					<p role="status" className={list.items.length ? 'clients__meta' : 'sr-only'}>
						{list.total === 1 ? '1 resultado' : `${list.total} resultados`}
						{list.items.length < list.total && `, se muestran ${list.items.length}`}
					</p>
					{list.items.length === 0 ? (
						<EmptyList list={list} filter={filter} query={query} onOpen={onOpen} />
					) : (
						<ul className="clients__items" aria-label="Clientes">
							{list.items.map((client) => (
								<ClientCard
									key={client.key}
									client={client}
									selected={client.key === props.selectedKey}
									onOpen={() => onOpen(client.key)}
									onFollow={props.onFollow}
								/>
							))}
						</ul>
					)}
					{phase === 'error-more' && (
						<p role="alert" className="clients__error">
							No se pudieron cargar más. Intente de nuevo.
						</p>
					)}
					{list.nextOffset !== null && (
						<button
							type="button"
							className="btn-secondary"
							disabled={phase === 'loading-more'}
							onClick={props.onMore}
						>
							{phase === 'loading-more' ? 'Cargando…' : 'Ver más'}
						</button>
					)}
				</>
			)}
			{(unidentified > 0 || filter === 'sin-identificar') && (
				<button
					type="button"
					className="btn-ghost clients__unidentified"
					aria-pressed={isActive('sin-identificar')}
					onClick={() => onFilter('sin-identificar')}
				>
					{CLIENT_FILTER_LABELS['sin-identificar']} {unidentified}
				</button>
			)}
		</>
	);
}

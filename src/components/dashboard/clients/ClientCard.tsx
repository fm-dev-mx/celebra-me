import ClientTags, { clientTitle, eventLine } from '@/components/dashboard/clients/ClientTags';
import type { ClientSummary } from '@/lib/commercial/client-view';

/** One person in the list: where they stand, one main action and their detail. */
export default function ClientCard({
	client,
	selected,
	onOpen,
}: {
	client: ClientSummary;
	selected: boolean;
	onOpen: () => void;
}) {
	const title = clientTitle(client);
	const reference = client.orderNumber ?? (client.name ? client.folio : null);
	return (
		<li className="clients__card" data-selected={selected}>
			<h3>{title}</h3>
			<p className="clients__meta">
				{eventLine(client)}
				{reference && ` · ${reference}`}
			</p>
			<ClientTags client={client} />
			<div className="clients__card-actions">
				{client.action && (
					<a className="btn-primary" href={client.action.href}>
						{client.action.label}
						<span className="sr-only"> de {title}</span>
					</a>
				)}
				<button
					type="button"
					className="btn-secondary"
					data-client={client.key}
					aria-current={selected ? 'true' : undefined}
					onClick={onOpen}
				>
					Ver<span className="sr-only"> a {title}</span>
				</button>
			</div>
		</li>
	);
}

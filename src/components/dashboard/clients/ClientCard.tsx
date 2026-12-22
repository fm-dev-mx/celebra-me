import type { MouseEvent } from 'react';
import ClientTags, { clientTitle, eventLine } from '@/components/dashboard/clients/ClientTags';
import type { ClientSummary } from '@/lib/commercial/client-view';

/** A link to this same screen opens without loading it again. `from`: the client it belongs to. */
export type FollowLink = (event: MouseEvent<HTMLAnchorElement>, from: string) => void;

/** One person in the list: where they stand, one main action and their detail. */
export default function ClientCard({
	client,
	selected,
	onOpen,
	onFollow,
}: {
	client: ClientSummary;
	selected: boolean;
	onOpen: () => void;
	onFollow: FollowLink;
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
					<a
						className="btn-primary"
						href={client.action.href}
						onClick={(event) => onFollow(event, client.key)}
					>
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

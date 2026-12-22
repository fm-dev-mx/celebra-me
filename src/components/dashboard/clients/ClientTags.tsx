import type { ClientSummary } from '@/lib/commercial/client-view';
import { labelCommercialEventType } from '@/lib/tracking/commercial-presentation';

const dayFormatter = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' });

/** A `YYYY-MM-DD` calendar day, without moving it to another time zone. */
export const formatDay = (day: string) => dayFormatter.format(new Date(`${day}T00:00:00Z`));

export function clientTitle(client: ClientSummary): string {
	if (client.name) return client.name;
	if (client.folio) return `Prospecto ${client.folio}`;
	return client.orderNumber ?? 'Cliente sin nombre';
}

export function eventLine(event: { eventType: string | null; eventDate: string | null }): string {
	const type = event.eventType ? labelCommercialEventType(event.eventType) : 'Evento por definir';
	return `${type} · ${event.eventDate ? formatDay(event.eventDate) : 'sin fecha'}`;
}

export default function ClientTags({
	client,
}: {
	client: Pick<ClientSummary, 'status' | 'payment'>;
}) {
	return (
		<p className="clients__tags">
			{[client.status, client.payment].map(
				(tag) =>
					tag && (
						<span key={tag.label} className="clients__tag" data-tone={tag.tone}>
							{tag.label}
						</span>
					),
			)}
		</p>
	);
}

import { DashboardApiClient } from '@/lib/dashboard/api-client';
import { sessionExpiredLoginUrl } from '@/lib/dashboard/session-ended';
import type { ClientDetail, ClientFilter, ClientList } from '@/lib/commercial/client-view';
import type { LeadLostReason } from '@/lib/commercial/lead-record';
import type { SalesOrderPayment } from '@/lib/commercial/orders.repository';
import type { LeadOriginResult } from '@/lib/tracking/lead-origin';

const API = '/api/dashboard/commercial';

/** An ended session comes back to the client or form that was open, which the address holds. */
export const api = new DashboardApiClient('', () => {
	const { pathname, search } = window.location;
	window.location.assign(sessionExpiredLoginUrl(pathname + search));
});

export class ClientsApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

async function read<T>(path: string): Promise<T> {
	const result = await api.get<{ data: T }>(`${API}/${path}`);
	if (!result.ok) throw new ClientsApiError(result.message ?? '', result.status);
	return result.data.data;
}

export function fetchClients(
	filter: ClientFilter,
	query: string,
	offset: number,
): Promise<ClientList> {
	const params = new URLSearchParams({ filtro: filter, offset: String(offset) });
	if (query) params.set('q', query);
	return read(`clients?${params}`);
}

export const fetchClient = (key: string): Promise<ClientDetail> =>
	read(`clients?cliente=${encodeURIComponent(key)}`);

export const fetchLeadOrigin = (folio: string): Promise<LeadOriginResult> =>
	read(`clients?origen=${encodeURIComponent(folio)}`);

export async function fetchPayments(orderId: string): Promise<SalesOrderPayment[]> {
	const { payments } = await read<{ payments: SalesOrderPayment[] }>(
		`orders/${encodeURIComponent(orderId)}/detail`,
	);
	return payments;
}

export async function saveLeadStage(
	leadId: string,
	decision: { stage: 'qualified' } | { stage: 'lost'; lostReason: LeadLostReason },
): Promise<void> {
	const result = await api.patch(`${API}/lead-records`, { leadId, ...decision });
	if (!result.ok) throw new ClientsApiError(result.message ?? '', result.status);
}

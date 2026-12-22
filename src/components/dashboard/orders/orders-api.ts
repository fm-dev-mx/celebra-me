import { dashboardApi } from '@/lib/dashboard/api-client';

export const API = '/api/dashboard/commercial';

/** `api`: a client of its own for a screen that must be returned to after the session ends. */
export async function getData<T>(path: string, api = dashboardApi): Promise<T> {
	const result = await api.get<{ data: T }>(path);
	if (!result.ok) throw new Error(result.message || 'No se pudo cargar la información.');
	return result.data.data;
}

export class OrdersMutationError extends Error {
	constructor(
		message: string,
		readonly status: number,
		readonly code?: string,
		readonly details?: unknown,
	) {
		super(message);
	}
}

export async function postData<T>(path: string, body: unknown, api = dashboardApi): Promise<T> {
	const result = await api.post<{ data: T }>(path, body);
	if (!result.ok)
		throw new OrdersMutationError(
			result.message || 'No se pudo guardar. Intente de nuevo.',
			result.status,
			result.code,
			result.details,
		);
	return result.data.data;
}

/** Maps the errors a sales database function raises to the API's answers. Server-only. */
import { ApiError } from '@/lib/rsvp/core/errors';
import { SupabaseHttpError } from '@/lib/server/supabase';

function databaseMessage(error: SupabaseHttpError): string | null {
	try {
		const parsed = JSON.parse(error.body) as { message?: unknown };
		return typeof parsed.message === 'string' ? parsed.message : null;
	} catch {
		return null;
	}
}

export function rpcError(error: unknown, fallback: string): unknown {
	if (error instanceof SupabaseHttpError && error.code === '22023') {
		return new ApiError(400, 'bad_request', databaseMessage(error) ?? fallback);
	}
	if (error instanceof SupabaseHttpError && error.code === 'P0002') {
		return new ApiError(404, 'not_found', 'No se encontró la venta.');
	}
	return error;
}

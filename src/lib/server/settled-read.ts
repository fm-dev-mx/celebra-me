import { safeErr } from '@/lib/server/safe-error';

/**
 * The value of a settled read, or null when it failed. A page made of independent parts shows the
 * rest and says which part is missing instead of failing as a whole.
 */
export function valueOrNull<T>(read: PromiseSettledResult<T>, name: string): T | null {
	if (read.status === 'fulfilled') return read.value;
	console.error(`[dashboard] Unable to load ${name}.`, safeErr(read.reason));
	return null;
}

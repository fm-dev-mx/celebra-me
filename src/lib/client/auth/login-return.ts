/**
 * The page asked for before signing in. An admin passes through the second verification step, which
 * the login address does not reach, so the destination waits in the tab's own storage.
 */
import { resolveNextPath } from '@/lib/rsvp/auth/login';

const STORAGE_KEY = 'celebra:login-return';

/** Called on every sign-in, so a destination never survives into a later one. */
export function rememberLoginReturn(search: string): void {
	const path = resolveNextPath(new URLSearchParams(search).get('next'), '');
	try {
		if (path) window.sessionStorage.setItem(STORAGE_KEY, path);
		else window.sessionStorage.removeItem(STORAGE_KEY);
	} catch {
		// Without storage the person lands on the default page.
	}
}

export function takeLoginReturn(fallbackPath: string): string {
	try {
		const path = window.sessionStorage.getItem(STORAGE_KEY);
		window.sessionStorage.removeItem(STORAGE_KEY);
		return resolveNextPath(path, fallbackPath);
	} catch {
		return fallbackPath;
	}
}

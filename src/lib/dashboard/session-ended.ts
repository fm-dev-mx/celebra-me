import { CLIENTS_PAGE } from '@/lib/commercial/client-view';

const SESSION_EXPIRED_LOGIN_URL = '/login?reason=session_expired';

/**
 * Sends the person to the login page, which explains that the session ended. The sales screen keeps
 * what is open in its address, so whatever was being done there is found again afterwards.
 */
export function goToLoginAfterSessionEnded(): void {
	if (typeof window === 'undefined') return;
	const { pathname, search } = window.location;
	window.location.assign(
		pathname === CLIENTS_PAGE
			? sessionExpiredLoginUrl(pathname + search)
			: SESSION_EXPIRED_LOGIN_URL,
	);
}

/** The same address, asking the login page to come back to `path` afterwards. */
export function sessionExpiredLoginUrl(path: string): string {
	return `${SESSION_EXPIRED_LOGIN_URL}&next=${encodeURIComponent(path)}`;
}

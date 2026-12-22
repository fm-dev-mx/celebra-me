const SESSION_EXPIRED_LOGIN_URL = '/login?reason=session_expired';

/** Sends the person to the login page, which explains that the session ended. */
export function goToLoginAfterSessionEnded(): void {
	if (typeof window !== 'undefined') window.location.assign(SESSION_EXPIRED_LOGIN_URL);
}

/** The same address, asking the login page to come back to `path` afterwards. */
export function sessionExpiredLoginUrl(path: string): string {
	return `${SESSION_EXPIRED_LOGIN_URL}&next=${encodeURIComponent(path)}`;
}

import {
	getSupabaseUserByAccessToken,
	getTokenFromAuthorizationHeader,
	type SessionContext,
} from '@/lib/rsvp/auth/auth';
import { hasMfaEvidence } from '@/lib/rsvp/auth/auth-mfa-evidence';
import { refreshAccessToken } from '@/lib/rsvp/auth/auth-api';
import { normalizeAppRole } from '@/lib/rsvp/auth/roles';
import { isTemporaryPasswordExpired } from '@/lib/rsvp/auth/temporary-password';
import type { AppUserRole } from '@/interfaces/auth/session.interface';
import { verifyTrustedDevice } from '@/lib/rsvp/security/trusted-device';
import { setCsrfToken } from '@/lib/rsvp/security/csrf';
import { ApiError, isRejectedAuthCredential } from '@/lib/rsvp/core/errors';
import { errorResponse } from '@/lib/server/http';
import { isSalesRoute } from '@/lib/commercial/sales-redirects';
import { PRIVATE_CACHE_CONTROL } from '@/lib/http/private-cache-path';
import { isDevMfaBypassEnabled } from '@/lib/server/dev-mfa-bypass';
import { isLocalProcess } from '@/lib/server/deploy-identity';
import { isPreviewMfaBypassEnabled } from '@/lib/server/preview-mfa-bypass';
import { setIgnoreTrackingCookie } from '@/lib/tracking/internal-exclusion';
import { INBOX_UNREAD_API } from '@/lib/whatsapp/inbox-view';
import {
	isAdminOnlyPath,
	isPreviewRoute,
	privateRedirect,
	type CookieStore,
} from '@/lib/server/middleware/route-guards';

interface AuthContext {
	role: AppUserRole | null;
	hasMfa: boolean;
	trustedDevice: boolean;
	hasAdminStrongAuth: boolean;
}

export interface AuthLocals {
	session?: SessionContext;
	hasAdminStrongAuth?: boolean;
	csrfToken?: string;
}

const IDLE_TIMEOUT_SECONDS = 60 * 30;
const TRUST_DEVICE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function buildCookieOptions(maxAge: number) {
	return {
		path: '/',
		httpOnly: true,
		sameSite: 'lax' as const,
		maxAge,
		secure: !isLocalProcess(),
	};
}

function clearPrimaryAuthCookies(cookies: CookieStore) {
	cookies.delete('sb-access-token', { path: '/' });
	cookies.delete('sb-refresh-token', { path: '/' });
	cookies.delete('sb-trust-device', { path: '/' });
}

/**
 * Ends an idle session but keeps `sb-trust-device`: the next sign-in asks for the password only,
 * not for MFA again. The cookie is still verified against the user and browser on every request.
 */
function clearIdleSessionCookies(cookies: CookieStore) {
	cookies.delete('sb-access-token', { path: '/' });
	cookies.delete('sb-refresh-token', { path: '/' });
	cookies.delete('sb-mfa-session', { path: '/dashboard/mfa-setup' });
	cookies.delete('sb-idle-seen', { path: '/' });
}

/**
 * Only the super admin has an idle cutoff. Hosts leave the panel for long stretches to share
 * invitations in other apps, so their session lasts as long as the refresh token (30 days).
 */
function hasIdleCutoff(role: ReturnType<typeof normalizeAppRole>): boolean {
	return role === 'super_admin';
}

function isIdleSessionExpired(cookies: CookieStore, now: number) {
	const idleSeenRaw = cookies.get('sb-idle-seen')?.value || '';
	const idleSeenAt = Number(idleSeenRaw);
	return (
		!Number.isFinite(idleSeenAt) ||
		idleSeenAt <= 0 ||
		idleSeenAt > now ||
		now - idleSeenAt > IDLE_TIMEOUT_SECONDS
	);
}

async function refreshUserSession(cookies: CookieStore, refreshToken: string) {
	try {
		const refreshed = await refreshAccessToken({ refreshToken });
		const accessToken = refreshed.access_token;
		const nextRefreshToken = refreshed.refresh_token;
		const user = refreshed.user;

		cookies.set('sb-access-token', accessToken, buildCookieOptions(60 * 60));
		cookies.set('sb-refresh-token', nextRefreshToken, buildCookieOptions(60 * 60 * 24 * 30));

		return {
			accessToken,
			refreshToken: nextRefreshToken,
			user,
		};
	} catch (error) {
		if (isRejectedAuthCredential(error)) {
			clearPrimaryAuthCookies(cookies);
			return { accessToken: '', refreshToken: '', user: null };
		}
		throw error;
	}
}

// The MFA setup now runs on /api/auth/mfa/*; these only retire cookies set by older deployments.
function clearMfaSetupCookies(cookies: CookieStore) {
	cookies.delete('sb-mfa-session', { path: '/dashboard/mfa-setup' });
	cookies.delete('sb-mfa-refresh', { path: '/dashboard/mfa-setup' });
}

function resolveAuthenticatedRedirect(
	pathname: string,
	role: string | null,
	hasAdminStrongAuth: boolean,
	mustChangePassword = false,
) {
	if (mustChangePassword) {
		if (pathname === '/dashboard/cambiar-contrasena') return null;
		return '/dashboard/cambiar-contrasena';
	}

	if (pathname === '/login') {
		if (role === 'super_admin') {
			return hasAdminStrongAuth ? '/dashboard/admin' : '/dashboard/mfa-setup';
		}

		return '/dashboard/invitados';
	}

	if (role === 'super_admin' && !hasAdminStrongAuth && pathname !== '/dashboard/mfa-setup') {
		return '/dashboard/mfa-setup';
	}

	if (role !== 'super_admin' && isAdminOnlyPath(pathname)) {
		return '/dashboard/invitados';
	}

	if (role !== 'super_admin' && pathname === '/dashboard/mfa-setup') {
		return '/dashboard/invitados';
	}

	if (role === 'super_admin' && pathname === '/dashboard/mfa-setup' && hasAdminStrongAuth) {
		return '/dashboard/admin';
	}

	return null;
}

async function resolveAuthenticatedUser(cookies: CookieStore) {
	let accessToken = cookies.get('sb-access-token')?.value || '';
	let refreshToken = cookies.get('sb-refresh-token')?.value || '';
	let user = accessToken ? await getSupabaseUserByAccessToken(accessToken) : null;

	if (!user && refreshToken) {
		const refreshed = await refreshUserSession(cookies, refreshToken);
		accessToken = refreshed.accessToken;
		refreshToken = refreshed.refreshToken;
		user = refreshed.user;
	} else if (accessToken && !user) {
		clearPrimaryAuthCookies(cookies);
		accessToken = '';
		refreshToken = '';
	}

	return { accessToken, refreshToken, user };
}

async function resolveAuthContext(
	cookies: CookieStore,
	request: Request,
	user: NonNullable<Awaited<ReturnType<typeof getSupabaseUserByAccessToken>>>,
	accessToken: string,
): Promise<AuthContext> {
	const role = normalizeAppRole(user.app_metadata?.role);
	const hasMfa = hasMfaEvidence({ token: accessToken, amr: user.amr });
	const trustCookie = cookies.get('sb-trust-device')?.value || '';
	const trustedDevice =
		role === 'super_admin' && trustCookie
			? await verifyTrustedDevice({
					token: trustCookie,
					userId: user.id,
					userAgent: request.headers.get('user-agent') || '',
					role,
				})
			: false;

	if (role === 'super_admin' && trustCookie && !trustedDevice) {
		cookies.delete('sb-trust-device', { path: '/' });
	}

	return {
		role,
		hasMfa,
		trustedDevice,
		hasAdminStrongAuth: hasMfa || trustedDevice,
	};
}

function syncPostAuthCookies(
	cookies: CookieStore,
	authContext: AuthContext,
	trustCookie: string,
	now: number,
	isBackground: boolean,
) {
	if (authContext.hasMfa && cookies.get('sb-mfa-session')) {
		clearMfaSetupCookies(cookies);
	}

	if (authContext.role === 'super_admin' && authContext.trustedDevice) {
		cookies.set(
			'sb-trust-device',
			trustCookie,
			buildCookieOptions(TRUST_DEVICE_MAX_AGE_SECONDS),
		);
	}

	if (!isBackground) {
		cookies.set('sb-idle-seen', String(now), buildCookieOptions(IDLE_TIMEOUT_SECONDS));
	}

	// Owner devices stop sending landing analytics and Meta events. The cookie is readable by
	// the client tracker on purpose; the server ingestion reads the same flag.
	if (authContext.role === 'super_admin') {
		setIgnoreTrackingCookie(cookies, isLocalProcess());
	}
}

function buildSessionFromUser(
	user: NonNullable<Awaited<ReturnType<typeof getSupabaseUserByAccessToken>>>,
	accessToken: string,
	role: ReturnType<typeof normalizeAppRole>,
	mustChangePassword = false,
): SessionContext {
	const resolvedEmail = typeof user.email === 'string' ? user.email.trim().slice(0, 320) : '';
	return {
		userId: user.id,
		email: resolvedEmail,
		accessToken,
		role,
		isSuperAdmin: role === 'super_admin',
		mustChangePassword,
		amr: user.amr,
	};
}

function computeMfaBypass(
	authContext: AuthContext,
	email?: string,
): {
	hasDevMfaBypass: boolean;
	hasPreviewBypass: boolean;
	effectiveAdminStrongAuth: boolean;
} {
	const isSuperAdmin = authContext.role === 'super_admin';
	const hasDevMfaBypass =
		!authContext.hasAdminStrongAuth && isSuperAdmin && isDevMfaBypassEnabled();
	const hasPreviewBypass =
		!authContext.hasAdminStrongAuth &&
		isSuperAdmin &&
		isPreviewMfaBypassEnabled({ userEmail: email ?? '', userRole: authContext.role ?? '' });
	return {
		hasDevMfaBypass,
		hasPreviewBypass,
		effectiveAdminStrongAuth:
			authContext.hasAdminStrongAuth || hasDevMfaBypass || hasPreviewBypass,
	};
}

function loginPathFor(url: URL, reason?: string): string {
	const params = new URLSearchParams();
	if (reason) params.set('reason', reason);
	// The address holds the open client, so signing in again has to come back to it.
	if (isSalesRoute(url.pathname)) params.set('next', url.pathname + url.search);
	return params.size ? `/login?${params}` : '/login';
}

function handleUnauthenticatedResponse(
	url: URL,
	isApiRoute: boolean,
	redirect: (path: string) => Response,
): Response | null {
	if (isApiRoute) return null;
	return url.pathname === '/login' ? null : privateRedirect(redirect, loginPathFor(url));
}

function clearLegacyMfaCookies(cookies: CookieStore): void {
	if (cookies.get('sb-mfa-session') || cookies.get('sb-mfa-refresh')) {
		clearMfaSetupCookies(cookies);
	}
}

function passwordChangeRequiredResponse(): Response {
	const response = errorResponse(
		new ApiError(
			403,
			'password_change_required',
			'Es necesario cambiar la contraseña temporal para continuar.',
		),
	);
	response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
	return response;
}

/** A temporary password past its 24h window ends the session instead of letting it continue. */
function rejectExpiredTemporaryPassword(
	user: { app_metadata?: Record<string, unknown> },
	url: URL,
	cookies: CookieStore,
	redirect: (path: string) => Response,
): Response | null {
	if (!isTemporaryPasswordExpired(user.app_metadata)) return null;
	clearPrimaryAuthCookies(cookies);
	const isApiRoute = url.pathname.startsWith('/api/dashboard');
	if (!isApiRoute) return privateRedirect(redirect, '/login?reason=temporary_password_expired');
	return handleUnauthenticatedResponse(url, isApiRoute, redirect);
}

function rejectIdleSession(
	user: { app_metadata?: Record<string, unknown> },
	url: URL,
	cookies: CookieStore,
	redirect: (path: string) => Response,
	now: number,
): Response | null {
	if (!hasIdleCutoff(normalizeAppRole(user.app_metadata?.role))) return null;
	if (!isIdleSessionExpired(cookies, now)) return null;
	clearIdleSessionCookies(cookies);
	if (url.pathname.startsWith('/api/dashboard')) {
		return errorResponse(
			new ApiError(401, 'unauthorized', 'Su sesión ha expirado. Inicie sesión de nuevo.'),
		);
	}
	return privateRedirect(redirect, loginPathFor(url, 'session_expired'));
}

function dashboardBearerToken(url: URL, request: Request): string {
	return url.pathname.startsWith('/api/dashboard')
		? getTokenFromAuthorizationHeader(request.headers.get('authorization'))
		: '';
}

function unauthorizedApiResponse(): Response {
	const response = errorResponse(
		new ApiError(401, 'unauthorized', 'Su sesión no es válida. Inicie sesión de nuevo.'),
	);
	response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
	return response;
}

async function handleBearerDashboardAuth(
	accessToken: string,
	cookies: CookieStore,
	request: Request,
	locals: AuthLocals,
): Promise<Response | null> {
	const user = await getSupabaseUserByAccessToken(accessToken);
	if (!user) return null;
	// Expired temporary passwords also carry must_change_password, just as in cookie auth.
	if (user.app_metadata?.must_change_password === true) return passwordChangeRequiredResponse();
	const authContext = await resolveAuthContext(cookies, request, user, accessToken);
	if (!authContext.role) return unauthorizedApiResponse();
	locals.session = buildSessionFromUser(user, accessToken, authContext.role);
	locals.hasAdminStrongAuth = computeMfaBypass(authContext, user.email).effectiveAdminStrongAuth;
	return null;
}

export async function handleProtectedAuthRequest(
	url: URL,
	cookies: CookieStore,
	redirect: (path: string) => Response,
	request: Request,
	locals: AuthLocals,
): Promise<Response | null> {
	const now = Math.floor(Date.now() / 1000);
	const isApiRoute = url.pathname.startsWith('/api/dashboard');

	// Match API token precedence without refreshing another identity's cookie session or
	// applying browser idle expiry, redirects and cookie rotation to an independent API token.
	const bearerToken = dashboardBearerToken(url, request);
	if (bearerToken) return handleBearerDashboardAuth(bearerToken, cookies, request, locals);

	if (
		url.pathname === '/login' &&
		!cookies.get('sb-access-token') &&
		!cookies.get('sb-refresh-token')
	) {
		return null;
	}

	const { accessToken, user } = await resolveAuthenticatedUser(cookies);
	if (!user) {
		return handleUnauthenticatedResponse(url, isApiRoute, redirect);
	}

	const expired = rejectExpiredTemporaryPassword(user, url, cookies, redirect);
	if (expired) return expired;

	const idle = rejectIdleSession(user, url, cookies, redirect, now);
	if (idle) return idle;

	const authContext = await resolveAuthContext(cookies, request, user, accessToken);
	if (!authContext.role) {
		clearPrimaryAuthCookies(cookies);
		if (!isApiRoute)
			return privateRedirect(redirect, '/login?reason=account_access_incomplete');
		return handleUnauthenticatedResponse(url, isApiRoute, redirect);
	}

	const trustCookie = cookies.get('sb-trust-device')?.value || '';
	const { effectiveAdminStrongAuth } = computeMfaBypass(authContext, user.email);
	const mustChangePassword = user.app_metadata?.must_change_password === true;

	if (mustChangePassword && isApiRoute) {
		return passwordChangeRequiredResponse();
	}

	clearLegacyMfaCookies(cookies);

	if (!isApiRoute) {
		const redirectTarget = resolveAuthenticatedRedirect(
			url.pathname,
			authContext.role,
			effectiveAdminStrongAuth,
			mustChangePassword,
		);
		if (redirectTarget) return privateRedirect(redirect, redirectTarget);
	}

	// The panel asks for new messages by itself, so that request does not count as someone using it.
	const isBackground = url.pathname === INBOX_UNREAD_API;
	syncPostAuthCookies(cookies, authContext, trustCookie, now, isBackground);

	locals.session = buildSessionFromUser(user, accessToken, authContext.role, mustChangePassword);
	locals.hasAdminStrongAuth = effectiveAdminStrongAuth;
	if (!isApiRoute && !isPreviewRoute(url.pathname)) {
		locals.csrfToken = setCsrfToken(cookies);
	}

	return null;
}

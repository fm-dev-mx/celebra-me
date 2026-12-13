import {
	isPrivateNoStorePath,
	PRIVATE_CACHE_CONTROL,
	withPrivateNoStore,
} from '@/lib/http/private-cache-path';
import { isLocalProcess, isLocalSupabaseUrl } from '@/lib/server/deploy-identity';
import { getEnv } from '@/lib/server/env';
import { MEMORIES_ENV } from '@/lib/memories/server/config';
import { resolveMemoriesWorkerUrl } from '@/lib/memories/server/private-request';
import {
	clearIgnoreTrackingCookie,
	setIgnoreTrackingCookie,
} from '@/lib/tracking/internal-exclusion';

export interface CookieStore {
	get(name: string): { value: string } | undefined;
	set(name: string, value: string, options: Record<string, unknown>): void;
	delete(name: string, options: Record<string, unknown>): void;
}

const ADMIN_ONLY_PATHS = ['/dashboard/admin', '/dashboard/usuarios', '/dashboard/invitaciones'];
const BLOCKED_SCANNER_SEGMENTS = new Set(['wp-admin', 'wp-content', 'wp-includes', 'cgi-bin']);
const INTERNAL_MARKER_PARAM = 'interno';

/**
 * Normalize a URL pathname for safe prefix comparison: decode percent-encoding,
 * collapse consecutive slashes, resolve `.`/`..` segments, and lowercase.
 */
function normalizePathname(raw: string): string {
	let decoded: string;
	try {
		decoded = decodeURIComponent(raw);
	} catch {
		decoded = raw;
	}
	const collapsed = decoded.replace(/\/\/+/g, '/');
	const segments: string[] = [];
	for (const seg of collapsed.split('/')) {
		if (seg === '..') segments.pop();
		else if (seg !== '.') segments.push(seg);
	}
	return segments.join('/').toLowerCase() || '/';
}

export function isAdminOnlyPath(pathname: string): boolean {
	const normalized = normalizePathname(pathname);
	return ADMIN_ONLY_PATHS.some(
		(path) => normalized === path || normalized.startsWith(`${path}/`),
	);
}

export function shouldHandleAuth(pathname: string): boolean {
	return (
		pathname === '/login' ||
		pathname.startsWith('/dashboard') ||
		pathname.startsWith('/api/dashboard')
	);
}

function isShortIdRoute(pathname: string): boolean {
	// NB: The regex is broader than necessary (matches any /{a}/{b}/i/{c}).
	// Only 404s are affected, so the imprecision is acceptable.
	return /^\/i\/[^/]+\/?$/.test(pathname) || /^\/[^/]+\/[^/]+\/i\/[^/]+\/?$/.test(pathname);
}

function appendVaryHeader(response: Response, value: string) {
	const current = response.headers.get('Vary');
	const values = new Set(
		(current ?? '')
			.split(',')
			.map((entry) => entry.trim())
			.filter(Boolean),
	);
	values.add(value);
	response.headers.set('Vary', Array.from(values).join(', '));
}

/** 404 (missing) and 403 (disabled by the administrator) invitation responses stay private. */
function isUnavailableInvitationStatus(status: number): boolean {
	return status === 404 || status === 403;
}

function applyShortId404Headers(pathname: string, response: Response): Response {
	if (!isShortIdRoute(pathname) || !isUnavailableInvitationStatus(response.status)) {
		return response;
	}

	response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
	appendVaryHeader(response, 'User-Agent');
	return response;
}

export function isPreviewRoute(pathname: string): boolean {
	return pathname.startsWith('/dashboard/invitaciones/') && pathname.endsWith('/preview');
}

export function privateRedirect(redirect: (path: string) => Response, path: string): Response {
	const response = redirect(path);
	if (response instanceof Response) response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
	return response;
}

function applyInvitationRoute404Headers(pathname: string, response: Response): Response {
	if (
		!/^\/[^/]+(?:\/[^/]+)?\/?$/.test(pathname) ||
		!isUnavailableInvitationStatus(response.status)
	) {
		return response;
	}

	response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
	return response;
}

function applyPrivateNoStore(pathname: string, response: Response): Response {
	if (!isPrivateNoStorePath(pathname)) {
		return response;
	}
	if (typeof response?.headers?.set !== 'function') {
		return response;
	}
	return withPrivateNoStore(response);
}

export function finalizeMiddlewareResponse(pathname: string, response: Response): Response {
	return applyPrivateNoStore(
		pathname,
		applyInvitationRoute404Headers(pathname, applyShortId404Headers(pathname, response)),
	);
}

/**
 * Marker link for the owner's devices: `?interno=1` sets the internal-traffic cookie without
 * signing in, `?interno=0` clears it. Either way the visit redirects to the same URL without the
 * param, so the marker never lands in analytics or a shared link.
 * The dedicated `/interno` SSR route handles its own redirection and cookie assignment.
 */
export function handleInternalTrafficMarker(
	url: URL,
	method: string | undefined,
	cookies: CookieStore,
): Response | null {
	if (normalizePathname(url.pathname) === '/interno') return null;
	if (method !== 'GET' && method !== 'HEAD') return null;
	const marker = url.searchParams.get(INTERNAL_MARKER_PARAM);
	if (marker !== '1' && marker !== '0') return null;

	if (marker === '1') {
		setIgnoreTrackingCookie(cookies, isLocalProcess());
	} else {
		clearIgnoreTrackingCookie(cookies);
	}

	const target = new URL(url);
	target.searchParams.delete(INTERNAL_MARKER_PARAM);
	return new Response(null, {
		status: 302,
		headers: {
			Location: `${target.pathname}${target.search}${target.hash}`,
			'Cache-Control': PRIVATE_CACHE_CONTROL,
		},
	});
}

export function isScannerRequest(pathname: string): boolean {
	const lowercasePath = pathname.toLowerCase();
	const segments = lowercasePath.split('/').filter(Boolean);
	if (segments.some((seg) => BLOCKED_SCANNER_SEGMENTS.has(seg))) {
		return true;
	}
	if (lowercasePath.endsWith('.php') || lowercasePath.includes('.php/')) {
		return true;
	}
	return false;
}

/** Local Supabase origin for the CSP, so local and CI storage images are allowed. */
export function resolveLocalSupabaseOrigin(): string | undefined {
	const supabaseUrl = getEnv('SUPABASE_URL');
	return supabaseUrl && isLocalSupabaseUrl(supabaseUrl) ? new URL(supabaseUrl).origin : undefined;
}

/**
 * Origin of the memories Sign Worker for the CSP `connect-src`, so guests' browsers may PUT photos
 * to it. Uses the same validation as the upload gateway; a missing or invalid value adds nothing.
 */
export function resolveMemoriesUploadOrigin(): string | undefined {
	return resolveMemoriesWorkerUrl(MEMORIES_ENV.uploadOrigin, '/')?.origin;
}

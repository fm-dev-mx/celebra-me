/**
 * Security headers and legacy redirects, served from the Astro middleware.
 * `tests/integration/security-headers-middleware.test.ts` pins the served values.
 *
 * The immutable cache header for `/_astro/*` is intentionally not handled
 * here: static assets never reach the middleware, and each adapter writes
 * that rule for its own CDN.
 */

import { findDemoByRouteSlug } from '@/lib/invitation/demo-routes';

export type HeaderEntry = readonly [name: string, value: string];

/**
 * Enforced Content-Security-Policy allowlist (`frame-ancestors` is added per profile).
 *
 * Uses `'unsafe-inline'` for `script-src` because 9+ Astro components use `is:inline` scripts
 * and GA4/Meta Pixel/Cloudflare inject scripts via `createElement`. Violations are still
 * reported to `/api/security/csp-report`.
 *
 * Allowlist inventory (external origins):
 * - script-src: googletagmanager.com (GA4), connect.facebook.net (Meta Pixel),
 *   static.cloudflareinsights.com (Cloudflare Web Analytics)
 * - connect-src: googletagmanager.com, analytics.google.com, www.google-analytics.com,
 *   region1.google-analytics.com, www.google.com (GA4 collection; region1 is the regional
 *   collector, named exactly instead of Google's `*.google-analytics.com`), connect.facebook.net
 *   (Meta Pixel), cloudflareinsights.com (CF beacon), *.supabase.co + wss (MFA, Realtime). The
 *   memories Sign Worker origin that guests upload photos to is not listed here: it differs per
 *   environment, so `resolveSecurityHeaders` adds the configured `MEMORIES_PRIVATE_UPLOAD_ORIGIN`.
 * - img-src: media.celebra-me.com, media-staging.celebra-me.com (R2), *.supabase.co (storage),
 *   facebook.com (Meta Pixel image beacon `/tr`), connect.facebook.net (Meta Pixel error beacon
 *   `/log/error`)
 * - media-src: media.celebra-me.com, media-staging.celebra-me.com (invitation music)
 * - font-src: self only (@fontsource bundles all fonts locally)
 * - frame-src: self only (dashboard preview iframe, landing showroom)
 */
const CSP_DIRECTIVES = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://connect.facebook.net https://static.cloudflareinsights.com",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: blob: https://media.celebra-me.com https://media-staging.celebra-me.com https://*.supabase.co https://www.facebook.com https://connect.facebook.net",
	"font-src 'self' data:",
	"connect-src 'self' https://www.googletagmanager.com https://analytics.google.com https://www.google-analytics.com https://region1.google-analytics.com https://www.google.com https://connect.facebook.net https://cloudflareinsights.com https://*.supabase.co wss://*.supabase.co",
	"frame-src 'self'",
	"media-src 'self' blob: https://media.celebra-me.com https://media-staging.celebra-me.com",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	'report-uri /api/security/csp-report',
] as const;

/** `frame-ancestors` sources: nobody may frame a page, except same-origin previews and demos. */
export type FrameAncestors = "'none'" | "'self'";

/** Directives that load Supabase resources: storage images, API calls and stored media. */
const SUPABASE_RESOURCE_DIRECTIVES = new Set(['img-src', 'connect-src', 'media-src']);

export interface SecurityHeaderOptions {
	/** Origin of Local Supabase, set only when the server talks to it. */
	readonly localSupabaseOrigin?: string;
	/** Origin of the memories Sign Worker that guests' browsers PUT photos to. */
	readonly memoriesUploadOrigin?: string;
}

/**
 * The enforced policy for one framing profile, with the environment's extra origins. Local and CI
 * runs serve storage from Local Supabase (`http://127.0.0.1:54321`), which the hosted allowlist
 * omits, and each environment uploads memories to its own Sign Worker host. A response carries
 * exactly one `Content-Security-Policy` header, so `frame-ancestors` lives inside it.
 */
export function buildCspValue(
	frameAncestors: FrameAncestors = "'none'",
	options: SecurityHeaderOptions = {},
): string {
	const { localSupabaseOrigin, memoriesUploadOrigin } = options;
	return [
		...CSP_DIRECTIVES.map((directive) => {
			const name = directive.split(' ')[0];
			const extra = [
				SUPABASE_RESOURCE_DIRECTIVES.has(name) ? localSupabaseOrigin : undefined,
				name === 'connect-src' ? memoriesUploadOrigin : undefined,
			].filter((origin): origin is string => Boolean(origin));
			return [directive, ...extra].join(' ');
		}),
		`frame-ancestors ${frameAncestors}`,
	].join('; ');
}

export const CSP_VALUE = buildCspValue("'none'");
export const CSP_PREVIEW_VALUE = buildCspValue("'self'");

/** Security headers applied to every response except the same-origin frames below. */
export const SECURITY_HEADERS: readonly HeaderEntry[] = [
	['X-Content-Type-Options', 'nosniff'],
	['X-Frame-Options', 'DENY'],
	['X-XSS-Protection', '0'],
	['Referrer-Policy', 'strict-origin-when-cross-origin'],
	['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
	['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
	['Content-Security-Policy', CSP_VALUE],
];

/**
 * The dashboard embeds `/dashboard/invitaciones/:id/preview` and the landing showroom embeds the
 * demo short routes (`/brisa`) in an iframe, so those pages allow same-origin framing instead of
 * denying it outright.
 */
export const INVITATION_PREVIEW_SECURITY_HEADERS: readonly HeaderEntry[] = [
	['X-Content-Type-Options', 'nosniff'],
	['X-Frame-Options', 'SAMEORIGIN'],
	['X-XSS-Protection', '0'],
	['Referrer-Policy', 'strict-origin-when-cross-origin'],
	['Permissions-Policy', 'camera=(), microphone=(), geolocation=()'],
	['Strict-Transport-Security', 'max-age=31536000; includeSubDomains'],
	['Content-Security-Policy', CSP_PREVIEW_VALUE],
];

/** The door app scans pass QR codes with the phone camera, so `/puerta` allows its own camera. */
const DOOR_SECURITY_HEADERS: readonly HeaderEntry[] = SECURITY_HEADERS.map(([name, value]) =>
	name === 'Permissions-Policy'
		? [name, 'camera=(self), microphone=(), geolocation=()']
		: [name, value],
);

const DOOR_PATH = /^\/puerta(?:\/.*)?$/;

const INVITATION_PREVIEW_PATH = /^\/dashboard\/invitaciones\/[^/]+\/preview$/;

const SHORT_ROUTE_PATH = /^\/([a-z0-9-]+)$/;

function isInvitationPreviewPath(pathname: string): boolean {
	return INVITATION_PREVIEW_PATH.test(pathname);
}

/** Demo short routes only: public sample content, never a guest's invitation. */
function isDemoShortRoutePath(pathname: string): boolean {
	const routeSlug = SHORT_ROUTE_PATH.exec(pathname)?.[1];
	return routeSlug !== undefined && findDemoByRouteSlug(routeSlug) !== undefined;
}

export function resolveSecurityHeaders(
	pathname: string,
	options: SecurityHeaderOptions = {},
): readonly HeaderEntry[] {
	const frameable = isInvitationPreviewPath(pathname) || isDemoShortRoutePath(pathname);
	const entries = DOOR_PATH.test(pathname)
		? DOOR_SECURITY_HEADERS
		: frameable
			? INVITATION_PREVIEW_SECURITY_HEADERS
			: SECURITY_HEADERS;
	if (!options.localSupabaseOrigin && !options.memoriesUploadOrigin) return entries;

	const policy = buildCspValue(frameable ? "'self'" : "'none'", options);
	return entries.map(([name, value]): HeaderEntry =>
		name === 'Content-Security-Policy' ? [name, policy] : [name, value],
	);
}

function hasMutableHeaderApi(response: unknown): response is Response {
	return (
		typeof response === 'object' &&
		response !== null &&
		typeof (response as { headers?: { set?: unknown } }).headers?.set === 'function'
	);
}

/**
 * Sets the security headers on a response. Responses produced by `fetch()` carry
 * an immutable header guard, so those are rewrapped before the headers are added.
 * Values that are not real `Response` objects are returned untouched.
 */
export function withSecurityHeaders(
	pathname: string,
	response: Response,
	options: SecurityHeaderOptions = {},
): Response {
	if (!hasMutableHeaderApi(response)) return response;

	const entries = resolveSecurityHeaders(pathname, options);
	try {
		for (const [name, value] of entries) response.headers.set(name, value);
		return response;
	} catch {
		const headers = new Headers(response.headers);
		for (const [name, value] of entries) headers.set(name, value);
		return new Response(response.body, {
			status: response.status,
			statusText: response.statusText,
			headers,
		});
	}
}

export interface PermanentRedirectRule {
	/** Source path: literal segments or `:param` placeholders (one segment each). */
	readonly source: string;
	/** Destination with the same `:param` placeholders, substituted from the match. */
	readonly destination: string;
}

/** Permanent (301) redirects for retired URLs. */
export const PERMANENT_REDIRECTS: readonly PermanentRedirectRule[] = [
	{
		source: '/boda/demo-boda-jewelry-box-wedding',
		destination: '/brisa',
	},
	{
		source: '/boda/demo-boda-jewelry-box-wedding/',
		destination: '/brisa',
	},
	{
		source: '/bautizo/demo-bautismo-angelic-presence',
		destination: '/angelical',
	},
	{
		source: '/primera-comunion/demo-primera-comunion-illustrated',
		destination: '/comunion-angelical',
	},
	{
		source: '/adriana-y-israel',
		destination: '/adriana-e-israel',
	},
	{
		source: '/adriana-y-israel/',
		destination: '/adriana-e-israel',
	},
	{
		source: '/boda/adriana-y-israel',
		destination: '/adriana-e-israel',
	},
	{
		source: '/boda/adriana-y-israel/i/:shortId',
		destination: '/boda/adriana-e-israel/i/:shortId',
	},
	{
		source: '/adriana-y-israel/:code',
		destination: '/adriana-e-israel/:code',
	},
	{
		source: '/adriana-y-israel/:code/',
		destination: '/adriana-e-israel/:code',
	},
];

const PARAM_PLACEHOLDER = /:([A-Za-z_][A-Za-z0-9_]*)/g;

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface CompiledRedirect {
	readonly pattern: RegExp;
	readonly paramNames: readonly string[];
	readonly destination: string;
}

function compileRedirect(rule: PermanentRedirectRule): CompiledRedirect {
	const paramNames: string[] = [];
	let pattern = '';
	let lastIndex = 0;
	for (const match of rule.source.matchAll(PARAM_PLACEHOLDER)) {
		pattern += escapeRegExp(rule.source.slice(lastIndex, match.index));
		pattern += '([^/]+)';
		paramNames.push(match[1]);
		lastIndex = match.index + match[0].length;
	}
	pattern += escapeRegExp(rule.source.slice(lastIndex));
	return { pattern: new RegExp(`^${pattern}$`), paramNames, destination: rule.destination };
}

const COMPILED_REDIRECTS = PERMANENT_REDIRECTS.map(compileRedirect);

/** Returns the redirect target for a pathname, or `null` when no rule applies. */
export function resolvePermanentRedirectPath(pathname: string): string | null {
	for (const redirect of COMPILED_REDIRECTS) {
		const match = redirect.pattern.exec(pathname);
		if (!match) continue;
		const params = new Map(redirect.paramNames.map((name, index) => [name, match[index + 1]]));
		return redirect.destination.replace(PARAM_PLACEHOLDER, (_, name: string) => {
			const value = params.get(name);
			return value === undefined ? `:${name}` : value;
		});
	}
	return null;
}

/**
 * Builds the 301 response for a retired URL, keeping the query string, or
 * returns `null` when the URL is not covered by any rule.
 */
export function resolvePermanentRedirect(url: URL): Response | null {
	const target = resolvePermanentRedirectPath(url.pathname);
	if (target === null) return null;
	return new Response(null, {
		status: 301,
		headers: { Location: `${target}${url.search}` },
	});
}

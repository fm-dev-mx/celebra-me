import { defineMiddleware } from 'astro:middleware';
import { ApiError, isAuthRequestError } from '@/lib/rsvp/core/errors';
import { errorResponse } from '@/lib/server/http';
import { PRIVATE_CACHE_CONTROL } from '@/lib/http/private-cache-path';
import { authHtmlFailure } from '@/lib/server/middleware/auth-error-page';
import { handleProtectedAuthRequest } from '@/lib/server/middleware/auth-session';
import {
	finalizeMiddlewareResponse,
	handleInternalTrafficMarker,
	isScannerRequest,
	resolveLocalSupabaseOrigin,
	resolveMemoriesUploadOrigin,
	shouldHandleAuth,
} from '@/lib/server/middleware/route-guards';
import { resolvePermanentRedirect, withSecurityHeaders } from '@/lib/server/security-headers';
import { isQaAgentRequestForbidden, qaAgentForbiddenError } from '@/lib/server/qa-agent-guard';

type MiddlewareContext = Parameters<Parameters<typeof defineMiddleware>[0]>[0];
type MiddlewareNext = Parameters<Parameters<typeof defineMiddleware>[0]>[1];

async function handleRequest(
	{ url, cookies, redirect, request, locals }: MiddlewareContext,
	next: MiddlewareNext,
): Promise<Response> {
	if (isScannerRequest(url.pathname)) {
		return new Response(null, { status: 404 });
	}

	if (isQaAgentRequestForbidden(request, url.pathname)) {
		return finalizeMiddlewareResponse(url.pathname, errorResponse(qaAgentForbiddenError()));
	}

	const markerRedirect = handleInternalTrafficMarker(url, request.method, cookies);
	if (markerRedirect) return markerRedirect;

	if (!shouldHandleAuth(url.pathname)) {
		const response = await next();
		return finalizeMiddlewareResponse(url.pathname, response);
	}

	let authRedirect: Response | null;
	try {
		authRedirect = await handleProtectedAuthRequest(url, cookies, redirect, request, locals);
	} catch (error) {
		if (url.pathname === '/login') {
			const response = await next();
			return finalizeMiddlewareResponse(url.pathname, response);
		}

		const isApiRoute = url.pathname.startsWith('/api/dashboard');
		if (isAuthRequestError(error)) {
			return isApiRoute
				? finalizeMiddlewareResponse(url.pathname, errorResponse(error))
				: authHtmlFailure(error.retryable ? 503 : 502);
		}

		if (isApiRoute) {
			const response = errorResponse(
				new ApiError(500, 'internal_error', 'No fue posible validar la sesión.'),
			);
			response.headers.set('Cache-Control', PRIVATE_CACHE_CONTROL);
			return response;
		}
		return authHtmlFailure(500);
	}

	if (authRedirect) {
		return finalizeMiddlewareResponse(url.pathname, authRedirect);
	}

	const response = await next();
	return finalizeMiddlewareResponse(url.pathname, response);
}

export const onRequest = defineMiddleware(async (context, next) => {
	const headerOptions = {
		localSupabaseOrigin: resolveLocalSupabaseOrigin(),
		memoriesUploadOrigin: resolveMemoriesUploadOrigin(),
	};
	const permanentRedirect = resolvePermanentRedirect(context.url);
	if (permanentRedirect) {
		return withSecurityHeaders(context.url.pathname, permanentRedirect, headerOptions);
	}

	const response = await handleRequest(context, next);
	return withSecurityHeaders(context.url.pathname, response, headerOptions);
});

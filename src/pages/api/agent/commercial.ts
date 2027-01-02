import { createHash, timingSafeEqual } from 'node:crypto';
import type { APIRoute } from 'astro';
import { loadAgentCommercial } from '@/lib/commercial/agent-commercial.server';
import { ApiError } from '@/lib/rsvp/core/errors';
import { checkRateLimit } from '@/lib/rsvp/security/rate-limit-provider';
import { getEnv } from '@/lib/server/env';
import {
	errorResponse,
	getIp,
	jsonResponse,
	unauthorizedResponse,
	withPrivateCache,
} from '@/lib/server/http';

export const prerender = false;

const MIN_TOKEN_LENGTH = 32;

const sha256 = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Compares digests, so neither the content nor the length of the key leaks by timing. */
function hasAgentKey(request: Request, expected: string): boolean {
	const received = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
	return received !== undefined && timingSafeEqual(sha256(received), sha256(expected));
}

/** Only the outcome: never the key nor the visitor IP. */
const logAccess = (outcome: 'closed' | 'rejected' | 'granted') =>
	console.info(`[agent-commercial] access ${outcome}`);

async function respond(request: Request): Promise<Response> {
	const allowed = await checkRateLimit({
		namespace: 'dashboard',
		entityId: 'agent-commercial',
		ip: getIp(request),
		maxHits: 10,
		windowSec: 60,
	});
	if (!allowed) {
		return errorResponse(new ApiError(429, 'rate_limited', 'Too many requests.'));
	}

	const expected = getEnv('AGENT_READ_TOKEN');
	if (expected.length < MIN_TOKEN_LENGTH) {
		logAccess('closed');
		return errorResponse(new ApiError(404, 'not_found', 'Not found.'));
	}
	if (!hasAgentKey(request, expected)) {
		logAccess('rejected');
		return unauthorizedResponse();
	}
	logAccess('granted');
	return jsonResponse(await loadAgentCommercial());
}

/**
 * Read-only commercial figures for an agent, without a session. It is the single exception to the
 * admin strong session (`.agent/rules/api-contracts.md`), so it protects itself with its own key.
 */
export const GET: APIRoute = async ({ request }) => {
	try {
		return withPrivateCache(await respond(request));
	} catch (error) {
		return withPrivateCache(errorResponse(error));
	}
};

/**
 * Rate limiting for administrative endpoints.
 */

import { checkRateLimit, hashIp } from '@/lib/rsvp/security/rate-limit-provider';
import { ApiError } from '@/lib/rsvp/core/errors';
import { getClientIp } from '@/lib/server/platform-request';

interface RateLimitConfig {
	maxHits: number;
	windowSec: number;
}

// Limits by operation category. Keep keys explicit (not Record<string,...>) so
// missing registrations fail TypeScript at call sites.
const RATE_LIMITS = {
	// Listing operations are the least restrictive.
	'admin:list': { maxHits: 60, windowSec: 60 }, // 60 req/min

	// Create operations are moderately restricted.
	'admin:create': { maxHits: 20, windowSec: 60 }, // 20 req/min

	// Update operations are moderately restricted.
	'admin:update': { maxHits: 30, windowSec: 60 }, // 30 req/min

	// Delete operations are intentionally tighter.
	'admin:delete': { maxHits: 10, windowSec: 60 }, // 10 req/min

	// Role changes are the most sensitive mutation.
	'admin:role': { maxHits: 5, windowSec: 60 }, // 5 req/min
	'admin:user-membership': { maxHits: 10, windowSec: 60 }, // 10 req/min
	// Password resets are privileged credential mutations.
	'admin:users:reset_password': { maxHits: 5, windowSec: 60 }, // 5 req/min
	// Login-alias remaps are privileged credential mutations.
	'admin:users:update_login_alias': { maxHits: 5, windowSec: 60 }, // 5 req/min

	// Event memory spaces (guest photo/video QR) administration.
	'memories:list': { maxHits: 60, windowSec: 60 },
	'memories:create': { maxHits: 20, windowSec: 60 },
	'memories:update': { maxHits: 30, windowSec: 60 },
	'memories:qr': { maxHits: 30, windowSec: 60 },
	// Live checks send a few outbound requests each; keep them a manual action.
	'memories:diagnostics': { maxHits: 12, windowSec: 60 },
	// Platform usage console: one aggregate read per provider card refresh.
	'platform:usage': { maxHits: 30, windowSec: 60 },
	'engagement:ranking': { maxHits: 30, windowSec: 60 },
	'engagement:demos': { maxHits: 30, windowSec: 60 },
	'intake:list': { maxHits: 60, windowSec: 60 },
	'intake:update': { maxHits: 30, windowSec: 60 },
	// Payment status and public access: deliberate, low-frequency administrator decisions.
	'intake:access': { maxHits: 20, windowSec: 60 },
	'intake:assign-owner': { maxHits: 10, windowSec: 60 },
	'intake:regenerate': { maxHits: 5, windowSec: 60 },
	'intake:revoke': { maxHits: 5, windowSec: 60 },
	'intake:draft': { maxHits: 10, windowSec: 60 },
	'intake:publish': { maxHits: 5, windowSec: 60 },
	'intake:delete': { maxHits: 10, windowSec: 60 }, // 10 req/min

	// Commercial / Sales Workspace
	'commercial:chat-queue:read': { maxHits: 60, windowSec: 60 },
	'commercial:chat-queue:write': { maxHits: 60, windowSec: 60 },
	'commercial:quote-reminders:read': { maxHits: 30, windowSec: 60 },
	'commercial:quote-reminders:write': { maxHits: 20, windowSec: 60 },
	'commercial:customers:create': { maxHits: 20, windowSec: 60 }, // 20 req/min
	'commercial:demo-followups:write': { maxHits: 20, windowSec: 60 },
	'commercial:clients:read': { maxHits: 60, windowSec: 60 },
	'commercial:lead-records:read': { maxHits: 60, windowSec: 60 },
	'commercial:lead-records:write': { maxHits: 30, windowSec: 60 },
	'commercial:lead-ad-codes:write': { maxHits: 20, windowSec: 60 },
	'commercial:lead-conversations:write': { maxHits: 30, windowSec: 60 },
	'commercial:customers:search': { maxHits: 60, windowSec: 60 }, // 60 req/min
	'commercial:reconciliation:search': { maxHits: 60, windowSec: 60 }, // 60 req/min
	'commercial:orders:create': { maxHits: 20, windowSec: 60 }, // 20 req/min
	'commercial:orders:confirm': { maxHits: 30, windowSec: 60 }, // 30 req/min
	'commercial:orders:deposit-paid': { maxHits: 30, windowSec: 60 }, // 30 req/min
	'commercial:orders:payments': { maxHits: 30, windowSec: 60 }, // 30 req/min
	'commercial:orders:event-date': { maxHits: 30, windowSec: 60 }, // 30 req/min
	'commercial:meta-conversions:process': { maxHits: 20, windowSec: 60 }, // 20 req/min
	'commercial:meta-conversions:requeue': { maxHits: 10, windowSec: 60 }, // 10 req/min
	'commercial:classifications:write': { maxHits: 20, windowSec: 60 }, // 20 req/min
	// Quick sale registry: one sale per form submit; edits, cancellations and QA marks.
	'commercial:quick-sales:create': { maxHits: 20, windowSec: 60 },
	'commercial:quick-sales:update': { maxHits: 30, windowSec: 60 },
	// Past-sales sheet: a dry run, or one batch of the load (the panel repeats until done).
	'commercial:quick-sales:past-sales': { maxHits: 60, windowSec: 60 },
	// Private invitation data link: issue or replace a link, mark answers as reviewed.
	'commercial:invitation-data:write': { maxHits: 20, windowSec: 60 },
} as const satisfies Record<string, RateLimitConfig>;

export type AdminRateLimitOperation = keyof typeof RATE_LIMITS;

/**
 * Applies rate limiting to an administrative operation.
 */
export async function requireAdminRateLimit(
	request: Request,
	operation: AdminRateLimitOperation,
	userId?: string,
): Promise<void> {
	const config = RATE_LIMITS[operation];
	if (!config) {
		// Fail closed with a controlled API error (not an opaque 500 from Error).
		throw new ApiError(
			500,
			'internal_error',
			`Missing rate-limit configuration for operation: ${String(operation)}`,
		);
	}

	// Fallback bucket when no trusted IP header is present (dev server).
	const ip = getClientIp(request) ?? 'unknown';

	// Prefer user-level throttling when a user id is available.
	const entityId = `${operation}:${userId || hashIp(ip)}`;

	const namespace = 'dashboard';

	const allowed = await checkRateLimit({
		namespace,
		entityId,
		ip,
		maxHits: config.maxHits,
		windowSec: config.windowSec,
	});

	if (!allowed) {
		throw new ApiError(
			429,
			'rate_limited',
			`Too many requests. Wait ${config.windowSec} seconds before retrying.`,
		);
	}
}

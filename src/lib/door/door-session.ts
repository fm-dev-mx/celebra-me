import type { AstroCookies } from 'astro';
import { ApiError } from '@/lib/rsvp/core/errors';
import { checkRateLimit } from '@/lib/rsvp/security/rate-limit-provider';
import { isLocalProcess } from '@/lib/server/deploy-identity';
import { resolveDoorEvent } from '@/lib/door/door.service';
import type { DoorEvent } from '@/lib/door/door.types';

const DOOR_COOKIE_NAME = 'cm_door';
/**
 * Two weeks: staff often open the link days before the event to try it. Rotating or disabling the
 * link still cuts access at once, because every request checks the token again.
 */
const DOOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

export function setDoorCookie(cookies: AstroCookies, token: string): void {
	cookies.set(DOOR_COOKIE_NAME, token, {
		httpOnly: true,
		secure: !isLocalProcess(),
		sameSite: 'lax',
		path: '/',
		maxAge: DOOR_COOKIE_MAX_AGE_SECONDS,
	});
}

/** Raw door token from the cookie; only to rebuild the door link for its own holder. */
export function readDoorToken(cookies: AstroCookies): string | null {
	return cookies.get(DOOR_COOKIE_NAME)?.value || null;
}

/** The event the door cookie grants access to, or null when absent, rotated or disabled. */
export async function readDoorSession(cookies: AstroCookies): Promise<DoorEvent | null> {
	const token = cookies.get(DOOR_COOKIE_NAME)?.value;
	if (!token) return null;
	return await resolveDoorEvent(token);
}

export async function requireDoorSession(cookies: AstroCookies): Promise<DoorEvent> {
	const event = await readDoorSession(cookies);
	if (!event) {
		throw new ApiError(401, 'unauthorized', 'El acceso a la entrada no es válido o expiró.');
	}
	return event;
}

/**
 * Per event and IP: a door phone works fast, but never at machine speed. The door link itself is
 * the guest-list secret: its holder may read the whole list (`/api/puerta/guests`).
 */
export async function requireDoorRateLimit(
	door: DoorEvent,
	action: 'check-in' | 'lookup' | 'stats',
	ip: string,
): Promise<void> {
	const allowed = await checkRateLimit({
		namespace: 'dashboard',
		entityId: `door-${action}:${door.eventId}`,
		ip,
		maxHits: action === 'check-in' ? 60 : 120,
		windowSec: 60,
	});
	if (!allowed) throw new ApiError(429, 'rate_limited', 'Too many requests.');
}

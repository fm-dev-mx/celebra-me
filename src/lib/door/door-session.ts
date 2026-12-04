import type { AstroCookies } from 'astro';
import { ApiError } from '@/lib/rsvp/core/errors';
import { isLocalProcess } from '@/lib/server/deploy-identity';
import { resolveDoorEvent } from '@/lib/door/door.service';
import type { DoorEvent } from '@/lib/door/door.types';

export const DOOR_COOKIE_NAME = 'cm_door';
const DOOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 3;

export function setDoorCookie(cookies: AstroCookies, token: string): void {
	cookies.set(DOOR_COOKIE_NAME, token, {
		httpOnly: true,
		secure: !isLocalProcess(),
		sameSite: 'lax',
		path: '/',
		maxAge: DOOR_COOKIE_MAX_AGE_SECONDS,
	});
}

export function clearDoorCookie(cookies: AstroCookies): void {
	cookies.delete(DOOR_COOKIE_NAME, { path: '/' });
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

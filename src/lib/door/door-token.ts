/** Door access tokens: 32 random bytes as base64url; only the sha256 hex is stored. Worker-safe. */
export const DOOR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateDoorToken(): string {
	return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

export function isWellFormedDoorToken(token: string): boolean {
	return DOOR_TOKEN_PATTERN.test(token);
}

export async function hashDoorToken(token: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
	return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(
		'',
	);
}

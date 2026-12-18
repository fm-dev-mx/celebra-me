/** Guest codes are 4 characters from an alphabet without 0/o/1/l/i (see migration 20261020120000). */
const GUEST_CODE_PATTERN = /^[a-hjkmnp-z2-9]{4}$/;

export function isGuestCodeFormat(value: string): boolean {
	return GUEST_CODE_PATTERN.test(value);
}

/** Short ids of `/i/{shortId}` links: 8 letters and digits, up to the 12 the lookup accepts. */
const SHORT_ID_PATTERN = /^[0-9A-Za-z]{6,12}$/;

export function isShortIdFormat(value: string): boolean {
	return SHORT_ID_PATTERN.test(value);
}

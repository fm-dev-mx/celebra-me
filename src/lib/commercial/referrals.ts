/** Canonical customer referral code pattern (e.g. ANA24, CLB1001). */
const REFERRAL_CODE_PATTERN = /^[A-Z0-9]{4,16}$/;

/** Base used to read a relative referral link. */
const DEFAULT_PUBLIC_ORIGIN = 'https://www.celebra-me.com';

/**
 * Normalizes a candidate referral code by trimming and uppercasing it.
 * Returns undefined if it does not match the canonical pattern.
 */
export function normalizeReferralCode(raw: unknown): string | undefined {
	if (typeof raw !== 'string') return undefined;
	const cleaned = raw.trim().toUpperCase();
	return REFERRAL_CODE_PATTERN.test(cleaned) ? cleaned : undefined;
}

/**
 * Reads a valid `?ref=CODE` referral code from a URL string.
 */
export function readReferralCodeFromUrl(url: string): string | undefined {
	try {
		const parsed = new URL(url, DEFAULT_PUBLIC_ORIGIN);
		return normalizeReferralCode(parsed.searchParams.get('ref'));
	} catch {
		return undefined;
	}
}

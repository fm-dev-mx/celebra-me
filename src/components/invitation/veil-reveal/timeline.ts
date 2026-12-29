/** Clock of the `veil` opening, in seconds since the tap; a negative time is the closed cover. */
export const VEIL_DURATION = 3;
/** When the overlay starts handing over to the real page. */
export const VEIL_HANDOVER = 2.75;
export const VEIL_FADE_SECONDS = 0.6;

export function smooth(from: number, to: number, value: number): number {
	const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return x * x * (3 - 2 * x);
}

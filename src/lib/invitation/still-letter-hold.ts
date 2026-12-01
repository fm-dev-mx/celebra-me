/** Reading beat for the still card under reduced motion (`reducedMotionLetter`). */
export const REDUCED_MOTION_LETTER_HOLD_MS = 4000;

/**
 * Holds the still card for a reading beat, then calls `onDone`. Any tap on `host` or any key
 * hands over sooner. Returns a cancel function that removes the listeners without calling
 * `onDone`.
 */
export function holdStillLetter(
	host: HTMLElement,
	onDone: () => void,
	holdMs = REDUCED_MOTION_LETTER_HOLD_MS,
): () => void {
	let timer = 0;
	const cancel = () => {
		window.clearTimeout(timer);
		host.removeEventListener('pointerdown', handOver);
		document.removeEventListener('keydown', handOver);
	};
	function handOver() {
		cancel();
		onDone();
	}
	timer = window.setTimeout(handOver, holdMs);
	host.addEventListener('pointerdown', handOver);
	document.addEventListener('keydown', handOver);
	return cancel;
}

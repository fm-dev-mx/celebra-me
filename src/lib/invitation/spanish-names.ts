const STARTS_WITH_I_SOUND = /^(?:[ií]|h[ií](?![aeoáéó]))/iu;

/** The Spanish "and" before a name: "y" becomes "e" before an /i/ sound. */
function conjunctionBefore(name: string): 'y' | 'e' {
	return STARTS_WITH_I_SOUND.test(name.trim()) ? 'e' : 'y';
}

/** Joins two names with the Spanish conjunction. */
export function joinSpanishNames(first: string, second: string): string {
	return `${first} ${conjunctionBefore(second)} ${second}`;
}

/** The parts of a couple's names, for a lockup that sets the conjunction in its own style. */
export function splitSpanishNames(first: string, second?: string) {
	return second ? { first, conjunction: conjunctionBefore(second), second } : { first };
}

import { findMexicanCity, getMexicanStateNames } from '@/lib/commercial/mexican-cities';
import { createHash } from 'node:crypto';

export function hashSha256(val: string): string {
	return createHash('sha256').update(val.trim().toLowerCase()).digest('hex');
}

export function normalizeAndHashEmail(email?: string | null): string | undefined {
	const trimmed = email?.trim().toLowerCase();
	if (!trimmed || !trimmed.includes('@')) return undefined;
	return hashSha256(trimmed);
}

export function normalizeAndHashPhone(phoneE164?: string | null): string | undefined {
	const trimmed = phoneE164?.trim();
	if (!trimmed) return undefined;
	const digits = trimmed.replace(/\D/g, '');
	if (!digits) return undefined;
	return createHash('sha256').update(digits).digest('hex');
}

/**
 * Meta's name, city and state normalization: lowercase, no spaces, digits or punctuation. Meta's
 * docs recommend Roman a–z, while its own SDK keeps accented letters, so both spellings are
 * returned when they differ («Ciudad Juárez» → `ciudadjuárez`, `ciudadjuarez`).
 */
function normalizeMetaLetterVariants(value: string): string[] {
	const lower = value.normalize('NFC').toLowerCase();
	const accented = lower.replace(/[^\p{L}]/gu, '');
	const plain = lower
		.normalize('NFD')
		.replace(/\p{M}/gu, '')
		.replace(/[^a-z]/g, '');
	return [...new Set([accented, plain])].filter((variant) => variant.length > 0);
}

function hashMetaLetterVariants(values: readonly string[]): string[] {
	return [...new Set(values.flatMap(normalizeMetaLetterVariants))].map(hashSha256);
}

/** Spanish surname particles that belong to the surname after them («de la Garza»). */
const SURNAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'san', 'van', 'von']);

/**
 * Hashed `fn` and `ln` from a full name. The first word is the first name. Particles join the
 * surname after them, and the last name may be one or two surnames, so the last two surnames are
 * sent as `ln` candidates, a particle surname also without its particles
 * («Gloria de la Garza López» → fn `gloria`, ln `delagarza`, `garza` and `lópez`/`lopez`).
 */
export function normalizeAndHashName(fullName?: string | null): { fn?: string[]; ln?: string[] } {
	const words = (fullName ?? '')
		.split(/\s+/)
		.filter((word) => normalizeMetaLetterVariants(word).length > 0);
	if (words.length === 0) return {};
	const fn = hashMetaLetterVariants([words[0]]);

	const surnames: { joined: string; core: string }[] = [];
	let particles: string[] = [];
	for (const word of words.slice(1)) {
		if (SURNAME_PARTICLES.has(normalizeMetaLetterVariants(word).at(-1) ?? '')) {
			particles.push(word);
			continue;
		}
		surnames.push({ joined: [...particles, word].join(''), core: word });
		particles = [];
	}
	const lnSources = surnames.slice(-2).flatMap(({ joined, core }) => [joined, core]);
	const ln = hashMetaLetterVariants(lnSources);
	return ln.length > 0 ? { fn, ln } : { fn };
}

/** Hashed `ct` candidates (accented and plain) from a city name. */
export function normalizeAndHashCity(city?: string | null): string[] {
	return hashMetaLetterVariants(city ? [city] : []);
}

/**
 * Hashed `st` candidates for a listed Mexican city: its state's common and INEGI official names,
 * accented and plain («Saltillo» → `coahuila`, `coahuiladezaragoza`).
 */
export function normalizeAndHashStateForCity(city?: string | null): string[] {
	return hashMetaLetterVariants(getMexicanStateNames(findMexicanCity(city)));
}

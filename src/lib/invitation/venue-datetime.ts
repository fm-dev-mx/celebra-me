/**
 * Venue date/time presentation helpers.
 *
 * Persistence contract (canonical):
 *   date → YYYY-MM-DD
 *   time → HH:mm
 *
 * Legacy Published prose (`28 de noviembre de 2026`, `5:30 p. m.`) is accepted
 * only at this read/normalize boundary. Spanish formatting is presentation-only.
 */
import { toEditorDate, trimmedStr } from '@/lib/shared/data-utils';
import { formatTimeSpanish, normalizeTime } from '@/lib/time/time-format';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True when a persisted date string is already canonical `YYYY-MM-DD`. */
export function isCanonicalVenueDate(value: unknown): boolean {
	return typeof value === 'string' && ISO_DATE.test(value);
}

/** True when a persisted time string is already canonical `HH:mm`. */
export function isCanonicalVenueTime(value: unknown): boolean {
	return typeof value === 'string' && normalizeTime(value) === value;
}

/** True when value looks like Spanish long-date prose (or other non-canonical text). */
export function isLegacyVenueDateProse(value: unknown): boolean {
	const raw = trimmedStr(value);
	if (!raw || isCanonicalVenueDate(raw)) return false;
	return toEditorDate(raw) !== undefined;
}

/** True when value is a display time that normalizes to HH:mm but is not already HH:mm. */
export function isLegacyVenueTimeProse(value: unknown): boolean {
	const raw = trimmedStr(value);
	if (!raw || isCanonicalVenueTime(raw)) return false;
	return normalizeTime(raw) !== undefined;
}

/**
 * Normalize a venue date to canonical Draft/Published machine form.
 * Returns undefined when the value cannot be parsed.
 */
export function toCanonicalVenueDate(value: unknown): string | undefined {
	return toEditorDate(value);
}

/**
 * Normalize a venue time to canonical Draft/Published machine form (`HH:mm`).
 * Returns undefined when the value cannot be parsed.
 */
export function toCanonicalVenueTime(value: unknown): string | undefined {
	return normalizeTime(value);
}

/**
 * Spanish long date for venue cards (`14 de agosto de 2026`).
 * Accepts canonical YYYY-MM-DD, ISO datetime, or legacy Spanish prose.
 */
export function formatVenueDateForDisplay(value: unknown): string | null {
	const canonical = toCanonicalVenueDate(value);
	if (!canonical) return null;
	const d = new Date(`${canonical}T00:00:00.000Z`);
	if (isNaN(d.getTime())) return null;
	return formatSpanishLongDate(d);
}

/** Spanish long date in UTC (`14 de agosto de 2026`) for hero and cover dates. */
export function formatSpanishLongDate(value: string | Date): string {
	const date = value instanceof Date ? value : new Date(value);
	return date.toLocaleDateString('es-MX', {
		day: 'numeric',
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	});
}

/** The long date with its weekday (`Sábado, 1 de mayo de 2027`), in UTC like the rest. */
export function formatSpanishWeekdayDate(value: string | Date): string {
	const weekday = new Date(value).toLocaleDateString('es-MX', {
		weekday: 'long',
		timeZone: 'UTC',
	});
	return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${formatSpanishLongDate(value)}`;
}

/**
 * Spanish display time for venue cards (`5:30 p. m.`).
 * Accepts canonical HH:mm or legacy `a. m.` / `p. m.` / AM/PM forms.
 */
export function formatVenueTimeForDisplay(value: unknown): string | null {
	const canonical = toCanonicalVenueTime(value);
	if (!canonical) {
		const raw = trimmedStr(value);
		return raw ?? null;
	}
	return formatTimeSpanish(canonical);
}

const HOUR_WORDS = [
	'doce',
	'una',
	'dos',
	'tres',
	'cuatro',
	'cinco',
	'seis',
	'siete',
	'ocho',
	'nueve',
	'diez',
	'once',
] as const;

function dayPeriod(hour: number): string {
	if (hour >= 5 && hour < 12) return 'de la mañana';
	if (hour >= 12 && hour < 19) return 'de la tarde';
	return 'de la noche';
}

/**
 * Stationery wording for a venue time (`a las cinco de la tarde`). Only whole hours, quarter
 * and half hours have a conventional written form; other minutes fall back to the numeric
 * display so the time is never rounded. Without the period it reads `a las cinco`, for a line that
 * already makes the time of day plain.
 */
export function formatVenueTimeInWords(
	value: unknown,
	{ withPeriod = true }: { withPeriod?: boolean } = {},
): string | null {
	const canonical = toCanonicalVenueTime(value);
	if (!canonical) return formatVenueTimeForDisplay(value);
	const [hour, minute] = canonical.split(':').map(Number);
	const suffix =
		minute === 0 ? '' : minute === 15 ? ' y cuarto' : minute === 30 ? ' y media' : null;
	if (suffix === null) return formatVenueTimeForDisplay(value);
	const word = HOUR_WORDS[hour % 12];
	const article = hour % 12 === 1 ? 'a la' : 'a las';
	const period = withPeriod ? ` ${dayPeriod(hour)}` : '';
	return `${article} ${word}${suffix}${period}`;
}

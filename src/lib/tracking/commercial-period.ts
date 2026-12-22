import { fromZonedTime } from 'date-fns-tz';

/** Local time of the business (UTC-7, no daylight saving). The whole commercial dashboard uses it. */
export const COMMERCIAL_TIME_ZONE = 'America/Mazatlan';

/** Noon of a `YYYY-MM-DD` business day as an ISO instant. */
export function commercialNoon(date: string): string {
	return fromZonedTime(`${date}T12:00:00`, COMMERCIAL_TIME_ZONE).toISOString();
}

/** Start of a `YYYY-MM-DD` business day as an ISO instant. */
export function commercialMidnight(date: string): string {
	return fromZonedTime(`${date}T00:00:00`, COMMERCIAL_TIME_ZONE).toISOString();
}

const dayFormatter = new Intl.DateTimeFormat('en-CA', {
	timeZone: COMMERCIAL_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
});

/** `YYYY-MM-DD` business day of an instant. */
export function commercialDate(instant: Date): string {
	const parts = dayFormatter.formatToParts(instant);
	const part = (type: string) => parts.find((p) => p.type === type)!.value;
	return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Short date and hour in business time, for server-rendered and client dashboard views. */
export function formatDateTime(value: string | null | undefined): string {
	if (value == null) return 'Sin datos';
	const date = new Date(value);
	if (isNaN(date.getTime())) return 'Fecha inválida';
	return new Intl.DateTimeFormat('es-MX', {
		dateStyle: 'short',
		timeStyle: 'short',
		timeZone: COMMERCIAL_TIME_ZONE,
	}).format(date);
}

export function commercialPeriod(days: 30 | 60 = 30, now = new Date()) {
	const today = commercialDate(now);
	const startDay = new Date(`${today}T00:00:00Z`);
	startDay.setUTCDate(startDay.getUTCDate() - days);
	const lastDay = new Date(`${today}T00:00:00Z`);
	lastDay.setUTCDate(lastDay.getUTCDate() - 1);
	return {
		days,
		timeZone: COMMERCIAL_TIME_ZONE,
		startDate: startDay.toISOString().slice(0, 10),
		endDate: lastDay.toISOString().slice(0, 10),
		start: commercialMidnight(startDay.toISOString().slice(0, 10)),
		end: commercialMidnight(today),
	};
}

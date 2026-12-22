/** Wording shared by the number views. `null` always reads «Sin dato», never zero. */
export const NO_DATA = 'Sin dato';

const integer = new Intl.NumberFormat('es-MX');
const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

type Figure = number | null | undefined;

export const money = (value: Figure): string => (value == null ? NO_DATA : pesos.format(value));
export const count = (value: Figure): string => (value == null ? NO_DATA : integer.format(value));
export const plural = (value: number, one: string, many: string): string =>
	`${integer.format(value)} ${value === 1 ? one : many}`;

const dayAndMonth = new Intl.DateTimeFormat('es-MX', {
	day: 'numeric',
	month: 'short',
	timeZone: 'UTC',
});

/** «23 nov» for a `YYYY-MM-DD` business day. */
export const shortDate = (date: string): string =>
	dayAndMonth.format(new Date(`${date}T00:00:00Z`));

/** «7 al 13 dic», or «30 nov al 6 dic» when the range crosses a month. */
export function dateRange(startDate: string, endDate: string): string {
	const sameMonth = startDate.slice(0, 7) === endDate.slice(0, 7);
	const start = sameMonth ? String(Number(startDate.slice(8))) : shortDate(startDate);
	return `${start} al ${shortDate(endDate)}`;
}

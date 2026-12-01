import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';

const MXN_FORMATTER = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export function formatMxn(value: number): string {
	return MXN_FORMATTER.format(value);
}

/** Today's date as `YYYY-MM-DD` in the dashboard time zone. */
export function todayInDashboardZone(): string {
	return new Date().toLocaleDateString('en-CA', { timeZone: COMMERCIAL_TIME_ZONE });
}

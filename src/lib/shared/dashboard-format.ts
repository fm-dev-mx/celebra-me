const MXN_FORMATTER = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export const DASHBOARD_TIME_ZONE = 'America/Mazatlan';

export function formatMxn(value: number): string {
	return MXN_FORMATTER.format(value);
}

/** Today's date as `YYYY-MM-DD` in the dashboard time zone. */
export function todayInDashboardZone(): string {
	return new Date().toLocaleDateString('en-CA', { timeZone: DASHBOARD_TIME_ZONE });
}

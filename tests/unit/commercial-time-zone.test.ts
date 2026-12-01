import { saleDateInput, saleDateLabel } from '@/components/dashboard/sales/quick-sale-form';
import { formatPlatformTime } from '@/lib/platform/dashboard-copy';
import { todayInDashboardZone } from '@/lib/shared/dashboard-format';
import { formatDateTime } from '@/lib/tracking/commercial-dashboard';
import { COMMERCIAL_TIME_ZONE, commercialNoon } from '@/lib/tracking/commercial-period';

// 06:30 UTC on 1 December is 23:30 on 30 November at UTC-7.
const LATE_EVENING = '2026-12-01T06:30:00.000Z';

describe('commercial dashboard time zone (UTC-7)', () => {
	afterEach(() => jest.useRealTimers());

	it('uses the business time zone', () => {
		expect(COMMERCIAL_TIME_ZONE).toBe('America/Mazatlan');
	});

	it('places noon of a business day at 19:00 UTC all year', () => {
		expect(commercialNoon('2026-01-15')).toBe('2026-01-15T19:00:00.000Z');
		expect(commercialNoon('2026-07-15')).toBe('2026-07-15T19:00:00.000Z');
	});

	it('shows dates and hours in UTC-7', () => {
		expect(formatDateTime(LATE_EVENING)).toMatch(/30\/11\/(20)?26.*11:30/);
		expect(formatPlatformTime(LATE_EVENING)).toMatch(/30\/11\/(20)?26.*11:30/);
		expect(saleDateLabel(LATE_EVENING)).toBe('30/11/2026');
		expect(saleDateInput(LATE_EVENING)).toBe('2026-11-30');
	});

	it('takes today from the business day, not the UTC one', () => {
		jest.useFakeTimers().setSystemTime(new Date(LATE_EVENING));
		expect(todayInDashboardZone()).toBe('2026-11-30');
	});
});

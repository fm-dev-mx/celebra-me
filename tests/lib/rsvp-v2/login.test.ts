import { resolveNextPath } from '@/lib/rsvp/auth/login';

describe('rsvp login helpers', () => {
	it('resolves safe next path and falls back for unsafe values', () => {
		expect(resolveNextPath('/dashboard/invitados', '/fallback')).toBe('/dashboard/invitados');
		expect(resolveNextPath('/dashboard/mfa-setup', '/fallback')).toBe('/dashboard/mfa-setup');
		const client = '/dashboard/ventas/nueva?filtro=por-cobrar&cliente=CM-AB12CD';
		expect(resolveNextPath(client, '/fallback')).toBe(client);
		expect(resolveNextPath('/dashboard?next=//evil.com', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('/dashboard?a=1?b=2', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('/dashboard?a=<b>', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('/admin', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('/%2F%2Fevil.com', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('/dashboard\\evil', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('https://evil.com', '/fallback')).toBe('/fallback');
		expect(resolveNextPath('//evil.com', '/fallback')).toBe('/fallback');
		expect(resolveNextPath(null, '/fallback')).toBe('/fallback');
	});
});

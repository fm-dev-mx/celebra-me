/** @jest-environment jsdom */
import { rememberLoginReturn, takeLoginReturn } from '@/lib/client/auth/login-return';

const PATH = '/dashboard/ventas/nueva?cliente=customer-1';

it('gives the page asked for before signing in, once', () => {
	rememberLoginReturn(`?reason=session_expired&next=${encodeURIComponent(PATH)}`);
	expect(takeLoginReturn('/dashboard/admin')).toBe(PATH);
	expect(takeLoginReturn('/dashboard/admin')).toBe('/dashboard/admin');
});

it('forgets it when a later sign-in asks for nothing', () => {
	rememberLoginReturn(`?next=${encodeURIComponent(PATH)}`);
	rememberLoginReturn('');
	expect(takeLoginReturn('/dashboard/admin')).toBe('/dashboard/admin');
});

it('never leaves the dashboard', () => {
	rememberLoginReturn(`?next=${encodeURIComponent('//evil.com')}`);
	expect(takeLoginReturn('/dashboard/admin')).toBe('/dashboard/admin');
});

import type { APIContext } from 'astro';
import { onRequest as middleware } from '../../src/middleware';
import {
	CSP_PREVIEW_VALUE,
	CSP_VALUE,
	INVITATION_PREVIEW_SECURITY_HEADERS,
	PERMANENT_REDIRECTS,
	SECURITY_HEADERS,
	buildCspValue,
	resolvePermanentRedirectPath,
	resolveSecurityHeaders,
} from '../../src/lib/server/security-headers';

/**
 * `src/middleware.ts` is the only source of the security headers and permanent redirects.
 * The literal values below are the served contract, so a change to any of them is a
 * deliberate edit to both the module and this suite.
 */

const EXPECTED_GLOBAL_HEADERS: Record<string, string> = {
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY',
	'x-xss-protection': '0',
	'referrer-policy': 'strict-origin-when-cross-origin',
	'permissions-policy': 'camera=(), microphone=(), geolocation=()',
	'strict-transport-security': 'max-age=31536000; includeSubDomains',
	'content-security-policy': CSP_VALUE,
};

const EXPECTED_PREVIEW_HEADERS: Record<string, string> = {
	...EXPECTED_GLOBAL_HEADERS,
	'x-frame-options': 'SAMEORIGIN',
	'content-security-policy': CSP_PREVIEW_VALUE,
};

const EXPECTED_REDIRECTS = [
	{
		source: '/boda/demo-boda-jewelry-box-wedding',
		destination: '/brisa',
	},
	{
		source: '/boda/demo-boda-jewelry-box-wedding/',
		destination: '/brisa',
	},
	{
		source: '/bautizo/demo-bautismo-angelic-presence',
		destination: '/angelical',
	},
	{
		source: '/primera-comunion/demo-primera-comunion-illustrated',
		destination: '/comunion-angelical',
	},
	{
		source: '/adriana-y-israel',
		destination: '/adriana-e-israel',
	},
	{
		source: '/adriana-y-israel/',
		destination: '/adriana-e-israel',
	},
	{
		source: '/boda/adriana-y-israel',
		destination: '/adriana-e-israel',
	},
	{
		source: '/boda/adriana-y-israel/i/:shortId',
		destination: '/boda/adriana-e-israel/i/:shortId',
	},
	{
		source: '/adriana-y-israel/:code',
		destination: '/adriana-e-israel/:code',
	},
	{
		source: '/adriana-y-israel/:code/',
		destination: '/adriana-e-israel/:code',
	},
];

const PREVIEW_PATH = /^\/dashboard\/invitaciones\/[^/]+\/preview$/;
// The landing showroom frames the demo short routes.
const FRAMEABLE_DEMO_PATHS = new Set(['/brisa', '/jardin-de-luz']);

const SAMPLE_PATHS = [
	'/',
	'/login',
	'/boda/daniela-y-martin',
	'/boda/daniela-y-martin/i/ABC123',
	'/i/ABC123',
	'/dashboard/invitados',
	'/dashboard/invitaciones',
	'/dashboard/invitaciones/inv_123',
	'/dashboard/invitaciones/inv_123/preview',
	'/dashboard/invitaciones/inv_123/preview/extra',
	'/dashboard/invitaciones/inv_123/editar',
	'/api/dashboard/guests',
	'/api/tracking/events',
	'/api/memories/upload',
	'/wp-admin/index.php',
	'/bautizo/demo-bautismo-angelic-presence',
	'/primera-comunion/demo-primera-comunion-illustrated',
	'/brisa',
	'/jardin-de-luz',
	'/brisa/extra',
	'/america',
];

function toHeaderRecord(entries: Iterable<readonly [string, string]>): Record<string, string> {
	const record: Record<string, string> = {};
	for (const [name, value] of entries) record[name.toLowerCase()] = value;
	return record;
}

function expectedHeaders(pathname: string): Record<string, string> {
	return PREVIEW_PATH.test(pathname) || FRAMEABLE_DEMO_PATHS.has(pathname)
		? EXPECTED_PREVIEW_HEADERS
		: EXPECTED_GLOBAL_HEADERS;
}

function createContext(path: string) {
	return {
		url: new URL(`http://localhost${path}`),
		cookies: { get: jest.fn(), set: jest.fn(), delete: jest.fn() },
		redirect: jest.fn(
			(target: string) => new Response(null, { status: 302, headers: { Location: target } }),
		),
		request: { headers: new Map([['user-agent', 'parity-test']]) },
		locals: {},
	} as unknown as APIContext;
}

describe('Middleware security headers', () => {
	it('declares the global security headers', () => {
		expect(toHeaderRecord(SECURITY_HEADERS)).toEqual(EXPECTED_GLOBAL_HEADERS);
	});

	it('declares the invitation preview headers', () => {
		expect(toHeaderRecord(INVITATION_PREVIEW_SECURITY_HEADERS)).toEqual(
			EXPECTED_PREVIEW_HEADERS,
		);
	});

	it.each(['/puerta', '/puerta/abc', '/puerta/p/00000000-0000-4000-8000-000000000000'])(
		'lets the door app at %s use its own camera and nothing else',
		(pathname) => {
			expect(toHeaderRecord(resolveSecurityHeaders(pathname))).toEqual({
				...EXPECTED_GLOBAL_HEADERS,
				'permissions-policy': 'camera=(self), microphone=(), geolocation=()',
			});
		},
	);

	it.each(['/api/puerta/stats', '/puertas', '/boda/puerta'])(
		'keeps the camera off at %s',
		(pathname) => {
			expect(toHeaderRecord(resolveSecurityHeaders(pathname))['permissions-policy']).toBe(
				'camera=(), microphone=(), geolocation=()',
			);
		},
	);

	it.each(SAMPLE_PATHS)('resolves the expected header set for %s', (pathname) => {
		expect(toHeaderRecord(resolveSecurityHeaders(pathname))).toEqual(expectedHeaders(pathname));
	});

	it.each([
		['/boda/daniela-y-martin', 200],
		['/boda/daniela-y-martin', 404],
		['/api/tracking/events', 200],
	])(
		'sets the headers on the response the middleware returns for %s (%i)',
		async (path, status) => {
			const next = jest.fn(async () => new Response(null, { status }));
			const response = await middleware(createContext(path), next);

			expect(response).toBeInstanceOf(Response);
			if (!(response instanceof Response)) throw new Error('Expected a Response.');
			expect(response.status).toBe(status);
			for (const [name, value] of Object.entries(expectedHeaders(path))) {
				expect(response.headers.get(name)).toBe(value);
			}
		},
	);

	it('sets the headers on responses the middleware produces itself', async () => {
		const next = jest.fn(async () => new Response(null, { status: 200 }));
		const path = '/dashboard/invitados';
		const response = await middleware(createContext(path), next);

		if (!(response instanceof Response)) throw new Error('Expected a redirect Response.');
		expect(response.status).toBe(302);
		expect(response.headers.get('Location')).toBe('/login');
		expect(next).not.toHaveBeenCalled();
		for (const [name, value] of Object.entries(expectedHeaders(path))) {
			expect(response.headers.get(name)).toBe(value);
		}
	});

	it('uses the preview header set on the login redirect for an unauthenticated preview', async () => {
		const next = jest.fn(async () => new Response(null, { status: 200 }));
		const path = '/dashboard/invitaciones/inv_123/preview';
		const response = await middleware(createContext(path), next);

		if (!(response instanceof Response)) throw new Error('Expected a redirect Response.');
		expect(response.status).toBe(302);
		expect(response.headers.get('X-Frame-Options')).toBe('SAMEORIGIN');
		expect(response.headers.get('Content-Security-Policy')).toBe(CSP_PREVIEW_VALUE);
		for (const [name, value] of Object.entries(expectedHeaders(path))) {
			expect(response.headers.get(name)).toBe(value);
		}
	});

	it('rewraps responses whose headers are immutable instead of failing', async () => {
		const immutable = new Response('ok', { status: 200 });
		jest.spyOn(immutable.headers, 'set').mockImplementation(() => {
			throw new TypeError('immutable');
		});
		const next = jest.fn(async () => immutable);
		const response = await middleware(createContext('/boda/daniela-y-martin'), next);

		if (!(response instanceof Response)) throw new Error('Expected a Response.');
		expect(response).not.toBe(immutable);
		expect(response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(await response.text()).toBe('ok');
	});
});

describe('Middleware permanent redirects', () => {
	it('declares the retired demo URLs', () => {
		expect([...PERMANENT_REDIRECTS]).toEqual(EXPECTED_REDIRECTS);
	});

	it('resolves every retired URL to its destination', () => {
		for (const rule of EXPECTED_REDIRECTS) {
			expect(resolvePermanentRedirectPath(rule.source)).toBe(rule.destination);
		}
	});

	it.each([
		'/boda/daniela-y-martin',
		'/boda/daniela-y-martin/i/ABC123',
		'/bautizo/demo-bautismo-angelic-presence/extra',
		'/demo-bautismo-angelic-presence',
		'/bautizo/demo-bautizo-angelic-presence',
		'/adriana-e-israel',
		'/adriana-e-israel/i/ABC123',
		'/adriana-y-israel/i/ABC123',
		'/i/adriana-y-israel/ABC123',
	])('leaves %s alone', (pathname) => {
		expect(resolvePermanentRedirectPath(pathname)).toBeNull();
	});

	it('answers a renamed demo URL with a 301 that keeps the query string', async () => {
		const next = jest.fn(async () => new Response(null, { status: 200 }));
		const response = await middleware(
			createContext('/bautizo/demo-bautismo-angelic-presence?utm_source=whatsapp'),
			next,
		);

		if (!(response instanceof Response)) throw new Error('Expected a Response.');
		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe('/angelical?utm_source=whatsapp');
		expect(response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(next).not.toHaveBeenCalled();
	});

	it('answers the renamed demo URLs with a 301', async () => {
		const next = jest.fn(async () => new Response(null, { status: 200 }));
		const response = await middleware(
			createContext('/primera-comunion/demo-primera-comunion-illustrated'),
			next,
		);

		if (!(response instanceof Response)) throw new Error('Expected a Response.');
		expect(response.status).toBe(301);
		expect(response.headers.get('Location')).toBe('/comunion-angelical');
		expect(next).not.toHaveBeenCalled();
	});
	it('sends personalized links of the old slug to the new one', () => {
		expect(resolvePermanentRedirectPath('/boda/adriana-y-israel/i/ABC123')).toBe(
			'/boda/adriana-e-israel/i/ABC123',
		);
	});

	// `/i/{slug}/{code}` answers 404 to a direct request, so it can never be a destination.
	it('sends guest code links of the old slug to the public guest link', () => {
		expect(resolvePermanentRedirectPath('/adriana-y-israel/k7q2')).toBe(
			'/adriana-e-israel/k7q2',
		);
		expect(resolvePermanentRedirectPath('/adriana-y-israel/k7q2/')).toBe(
			'/adriana-e-israel/k7q2',
		);
		for (const { destination } of PERMANENT_REDIRECTS) {
			expect(destination).not.toMatch(/^\/i\/[^/]+\/[^/]+$/);
		}
	});
});

describe('Enforced CSP', () => {
	it('carries frame-ancestors inside a single Content-Security-Policy header per profile', () => {
		const profiles = [
			[SECURITY_HEADERS, "frame-ancestors 'none'"],
			[INVITATION_PREVIEW_SECURITY_HEADERS, "frame-ancestors 'self'"],
			[resolveSecurityHeaders('/puerta'), "frame-ancestors 'none'"],
		] as const;
		for (const [entries, frameAncestors] of profiles) {
			const names = entries.map(([name]) => name.toLowerCase());
			expect(names.filter((name) => name === 'content-security-policy')).toHaveLength(1);
			expect(names).not.toContain('content-security-policy-report-only');
			expect(new Map(entries).get('Content-Security-Policy')?.split('; ')).toContain(
				frameAncestors,
			);
		}
	});
});

describe('CSP for GA4 and Meta Pixel', () => {
	const sources = (name: string): string[] | undefined =>
		CSP_VALUE.split('; ')
			.find((entry) => entry.startsWith(`${name} `))
			?.split(' ');

	it('allows the global and the regional GA4 collector', () => {
		expect(sources('connect-src')).toContain('https://www.google-analytics.com');
		expect(sources('connect-src')).toContain('https://region1.google-analytics.com');
	});

	it('names each Google host instead of using a wildcard', () => {
		expect(sources('connect-src')?.filter((source) => /\*.*google/.test(source))).toEqual([]);
	});

	it('allows the Meta Pixel error beacon as an image', () => {
		expect(sources('img-src')).toContain('https://connect.facebook.net');
	});

	it('leaves the Conversions API Gateway hosts from the pixel configuration blocked', () => {
		expect(CSP_VALUE).not.toMatch(/on\.aws|cloud\.run/);
	});
});

describe('CSP for Local Supabase', () => {
	const LOCAL_ORIGIN = 'http://127.0.0.1:54321';

	function directive(policy: string, name: string): string | undefined {
		return policy.split('; ').find((entry) => entry.split(' ')[0] === name);
	}

	it('keeps the hosted policy when no local origin is given', () => {
		expect(buildCspValue()).toBe(CSP_VALUE);
		expect(resolveSecurityHeaders('/', {})).toBe(SECURITY_HEADERS);
	});

	it('allows the local origin only for Supabase resource directives', () => {
		const policy = buildCspValue("'none'", { localSupabaseOrigin: LOCAL_ORIGIN });

		for (const name of ['img-src', 'connect-src', 'media-src']) {
			expect(directive(policy, name)?.endsWith(` ${LOCAL_ORIGIN}`)).toBe(true);
		}
		for (const name of ['script-src', 'default-src', 'frame-src']) {
			expect(directive(policy, name)).toBe(directive(CSP_VALUE, name));
		}
	});

	it('serves the local policy with the framing profile of each route', () => {
		const options = { localSupabaseOrigin: LOCAL_ORIGIN };
		const routes = [
			['/', "'none'"],
			['/puerta', "'none'"],
			['/dashboard/invitaciones/abc/preview', "'self'"],
		] as const;
		for (const [pathname, frameAncestors] of routes) {
			const headers = new Map(resolveSecurityHeaders(pathname, options));
			expect(headers.get('Content-Security-Policy')).toBe(
				buildCspValue(frameAncestors, options),
			);
		}
	});
});

describe('CSP for the memories upload origin', () => {
	const UPLOAD_ORIGIN = 'https://celebra-memories-sign.example-account.workers.dev';

	function directive(policy: string, name: string): string | undefined {
		return policy.split('; ').find((entry) => entry.split(' ')[0] === name);
	}

	it('allows the configured Sign Worker origin only in connect-src', () => {
		const policy = buildCspValue("'none'", { memoriesUploadOrigin: UPLOAD_ORIGIN });

		expect(directive(policy, 'connect-src')?.endsWith(` ${UPLOAD_ORIGIN}`)).toBe(true);
		for (const name of ['img-src', 'media-src', 'script-src', 'default-src']) {
			expect(directive(policy, name)).toBe(directive(CSP_VALUE, name));
		}
	});

	it('hardcodes no memories Worker host in the base policy', () => {
		expect(CSP_VALUE).not.toContain('celebra-memories-sign');
	});

	it('serves the upload origin on public invitations, the album and previews', () => {
		const options = { memoriesUploadOrigin: UPLOAD_ORIGIN };
		for (const pathname of [
			'/',
			'/r/recuerdos-fixture',
			'/dashboard/invitaciones/abc/preview',
		]) {
			const policy = new Map(resolveSecurityHeaders(pathname, options)).get(
				'Content-Security-Policy',
			);
			expect(directive(policy ?? '', 'connect-src')).toContain(UPLOAD_ORIGIN);
		}
	});

	it('combines the upload origin with Local Supabase', () => {
		const policy = buildCspValue("'none'", {
			localSupabaseOrigin: 'http://127.0.0.1:54321',
			memoriesUploadOrigin: UPLOAD_ORIGIN,
		});
		expect(
			directive(policy, 'connect-src')?.endsWith(` http://127.0.0.1:54321 ${UPLOAD_ORIGIN}`),
		).toBe(true);
	});
});

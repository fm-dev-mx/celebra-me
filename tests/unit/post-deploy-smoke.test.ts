import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	formatEvidenceSummary,
	listSmokePageRoutes,
	passedOwnerAction,
	resolveSmokeBaseUrl,
	runDeploymentSmoke,
	runProductionSmoke,
	toPostDeployPayload,
	type PostDeployEvidence,
} from '../../scripts/ops/post-deploy-smoke';
import { listPublishedInvitationDefinitions } from '../../scripts/provision/invitations/registry';
import {
	discoverDemoCases,
	visualPageRoute,
} from '../../scripts/screenshot/visual-coverage-contract';

function response(status: number, body = '', headers: Record<string, string> = {}): Response {
	return {
		status,
		headers: new Headers(headers),
		text: async () => body,
		json: async () => JSON.parse(body) as unknown,
	} as unknown as Response;
}

const PAGE_ROUTES = listSmokePageRoutes();
const PAGE_PATHS = new Set(PAGE_ROUTES.map(visualPageRoute));

function productionFetch(): jest.MockedFunction<
	(input: string, init?: RequestInit) => Promise<Response>
> {
	return jest.fn(async (input: string) => {
		const pathname = new URL(input).pathname;
		if (pathname === '/') {
			return response(200, '<script src="/_astro/app.abc123.js"></script>', {
				'x-content-type-options': 'nosniff',
				'x-frame-options': 'DENY',
				'referrer-policy': 'strict-origin-when-cross-origin',
				'permissions-policy': 'camera=(), microphone=(), geolocation=()',
				'strict-transport-security': 'max-age=31536000; includeSubDomains',
			});
		}
		if (pathname === '/login') {
			return response(200);
		}
		if (PAGE_PATHS.has(pathname)) {
			return response(200, '<html><head><title>Invitación</title></head></html>');
		}
		if (pathname === '/api/auth/session') {
			return response(401, '', { 'cache-control': 'no-store, private' });
		}
		if (pathname === '/api/health') {
			return response(
				200,
				JSON.stringify({ status: 'healthy', checks: { runtime: { status: 'ok' } } }),
			);
		}
		if (pathname === '/api/health/invitations') {
			return response(
				200,
				JSON.stringify({
					status: 'healthy',
					checks: { database: { status: 'ok' }, invitations: { active: 3, failing: 0 } },
				}),
			);
		}
		if (pathname === '/_astro/app.abc123.js') {
			return response(200, '', { 'cache-control': 'public, max-age=31536000, immutable' });
		}
		return response(404);
	});
}

describe('post-deploy smoke', () => {
	it('sends no credentials and never follows redirects', async () => {
		const fetchMock = productionFetch();
		const host = 'celebra.example.workers.dev';
		const result = await runProductionSmoke(`https://${host}`, fetchMock);
		expect(result.failedProbeCount).toBe(0);
		for (const [url, init] of fetchMock.mock.calls) {
			expect(new URL(url).hostname).toBe(host);
			expect(init?.redirect).toBe('manual');
			const headers = new Headers(init?.headers);
			expect(headers.has('cookie')).toBe(false);
			expect(headers.has('authorization')).toBe(false);
		}
		expect(result.authBoundaryVerified).toBe(true);
	});
	it('does not follow a redirect or an external asset to another origin', async () => {
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async () =>
			response(302, '<script src="https://external.example/_astro/app.js"></script>', {
				location: 'https://external.example/login',
			}),
		);
		const result = await runProductionSmoke('https://celebra.example.workers.dev', fetchMock);
		expect(result.failureCodes).toContain('asset_failed');
		expect(
			fetchMock.mock.calls.every(
				([url]) => new URL(url).hostname === 'celebra.example.workers.dev',
			),
		).toBe(true);
	});

	it('verifies public Production runtime, auth boundary, assets, and security headers', async () => {
		const result = await runProductionSmoke('https://celebra-me.com', productionFetch());

		expect(result).toEqual({
			probeCount: 7 + PAGE_ROUTES.length,
			failedProbeCount: 0,
			networkRetryCount: 0,
			runtimeHealthVerified: true,
			assetVerified: true,
			authBoundaryVerified: true,
			headerPolicyVerified: true,
			failureCodes: [],
			pendingContentTargets: [],
			probeResults: expect.arrayContaining([
				expect.objectContaining({
					probe: 'homepage',
					target: 'root',
					status_code: 200,
					failure_class: 'none',
					retry_count: 0,
				}),
			]),
		});
	});

	it('lists every published invitation and demo from the catalog', () => {
		const targets = PAGE_ROUTES.map(
			(route) => `${route.kind} /${route.eventType}/${route.slug}`,
		);

		expect(new Set(targets).size).toBe(targets.length);
		expect(targets).toEqual(
			expect.arrayContaining(['invitation /xv/mia-pintor', 'demo /xv/demo-xv-editorial']),
		);
		expect(PAGE_ROUTES.filter((route) => route.kind === 'invitation').length).toBeGreaterThan(
			0,
		);
		expect(PAGE_ROUTES.filter((route) => route.kind === 'demo').length).toBeGreaterThan(0);
	});

	it('excludes only the retired Preview copy while preserving Production and all demos', () => {
		const now = new Date('2026-10-27T12:00:00Z');
		const production = listSmokePageRoutes(now, 'production');
		const preview = listSmokePageRoutes(now, 'preview');
		const archived = { kind: 'invitation', eventType: 'boda', slug: 'daniela-y-martin' };

		expect(production).toContainEqual(archived);
		expect(listSmokePageRoutes(now)).toEqual(production);
		expect(preview).toEqual(
			production.filter(
				(route) =>
					!(
						route.kind === archived.kind &&
						route.eventType === archived.eventType &&
						route.slug === archived.slug
					),
			),
		);
		expect(preview).not.toContainEqual(archived);
	});

	it('opens a catalog demo at its short alias instead of the redirecting long route', async () => {
		const pages = [{ kind: 'demo', eventType: 'boda', slug: 'demo-brisa' }] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/boda/demo-brisa') return response(301);
			if (pathname === '/brisa') return response(200, '<title>Brisa</title>');
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failureCodes).toEqual([]);
		expect(fetchMock).toHaveBeenCalledWith('https://celebra-me.com/brisa', expect.anything());
	});

	it('reports a 404 invitation as pending content only while no invitation fails', async () => {
		const pages = [
			{ kind: 'invitation', eventType: 'xv', slug: 'unpublished' },
			{ kind: 'demo', eventType: 'xv', slug: 'demo-missing' },
		] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/xv/unpublished' || pathname === '/xv/demo-missing') {
				return response(404);
			}
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failureCodes).toEqual(['demo_failed:xv:demo-missing']);
		expect(result.pendingContentTargets).toEqual(['xv:unpublished']);
		expect(result.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					probe: 'invitations_health',
					target: 'invitations_health',
					status_code: 200,
					failure_class: 'none',
				}),
				expect.objectContaining({
					probe: 'invitation',
					target: 'xv:unpublished',
					status_code: 404,
					failure_class: 'pending_content',
				}),
			]),
		);
	});

	it('passes the release smoke with unpublished catalog invitations and names them as pending', async () => {
		const pages = [
			{ kind: 'invitation', eventType: 'xv', slug: 'abril-michelle-becerra-rea' },
			{ kind: 'invitation', eventType: 'xv', slug: 'valeria-hernandez' },
			{ kind: 'invitation', eventType: 'boda', slug: 'published' },
		] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (
				pathname === '/xv/abril-michelle-becerra-rea' ||
				pathname === '/xv/valeria-hernandez'
			)
				return response(404);
			if (pathname === '/boda/published')
				return response(200, '<html><head><title>Boda</title></head></html>');
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failedProbeCount).toBe(0);
		expect(result.pendingContentTargets).toEqual([
			'xv:abril-michelle-becerra-rea',
			'xv:valeria-hernandez',
		]);
		expect(toPostDeployPayload(result).pending_content_count).toBe(2);
		expect(passedOwnerAction(result.pendingContentTargets)).toBe(
			'Publique el contenido pendiente con `pnpm prod:apply` (después del Worker): xv:abril-michelle-becerra-rea, xv:valeria-hernandez.',
		);
		expect(passedOwnerAction([])).toBe(
			'No se requiere acción; conserve el Job Summary como evidencia.',
		);
	});

	it('fails a 404 invitation when the health probe answers 200 but counts a failing invitation', async () => {
		const pages = [{ kind: 'invitation', eventType: 'xv', slug: 'published-broken' }] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/xv/published-broken') return response(404);
			if (pathname === '/api/health/invitations') {
				return response(
					200,
					JSON.stringify({ checks: { invitations: { active: 3, failing: 1 } } }),
				);
			}
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failureCodes).toEqual([
			'invitations_health_failed',
			'invitation_failed:xv:published-broken',
		]);
		expect(result.pendingContentTargets).toEqual([]);
		expect(result.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					target: 'xv:published-broken',
					status_code: 404,
					failure_class: 'http_status',
				}),
			]),
		);
	});

	it('never treats a 404 demo, or a 404 invitation without the health proof, as pending content', async () => {
		const pages = [
			{ kind: 'demo', eventType: 'xv', slug: 'demo-missing' },
			{ kind: 'invitation', eventType: 'xv', slug: 'unpublished' },
		] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/xv/demo-missing' || pathname === '/xv/unpublished')
				return response(404);
			return baseFetch(input);
		});

		// No invitations health probe (Preview): nothing proves the 404 is unpublished content.
		const result = await runDeploymentSmoke(
			new URL('https://celebra-me.com'),
			fetchMock,
			{},
			pages,
		);

		expect(result.failureCodes).toEqual([
			'demo_failed:xv:demo-missing',
			'invitation_failed:xv:unpublished',
		]);
		expect(result.pendingContentTargets).toEqual([]);
	});

	it('fails the invitations health probe and every 404 invitation when content fails to resolve', async () => {
		const pages = [{ kind: 'invitation', eventType: 'xv', slug: 'invalid-content' }] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/xv/invalid-content') return response(404);
			if (pathname === '/api/health/invitations') {
				return response(
					503,
					JSON.stringify({
						status: 'unhealthy',
						checks: {
							database: { status: 'ok' },
							invitations: { active: 28, failing: 4 },
						},
					}),
				);
			}
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failureCodes).toEqual([
			'invitations_health_failed',
			'invitation_failed:xv:invalid-content',
		]);
		expect(result.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					probe: 'invitations_health',
					status_code: 503,
					failure_class: 'http_status',
					retry_count: 1,
				}),
			]),
		);
	});

	it('opens each page and accepts 403 only for an administrator-disabled invitation', async () => {
		const pages = [
			{ kind: 'invitation', eventType: 'xv', slug: 'disabled' },
			{ kind: 'invitation', eventType: 'boda', slug: 'blank' },
			{ kind: 'demo', eventType: 'xv', slug: 'demo-forbidden' },
			{ kind: 'demo', eventType: 'xv', slug: 'demo-ok' },
		] as const;
		const baseFetch = productionFetch();
		const fetchMock = productionFetch();
		fetchMock.mockImplementation(async (input: string) => {
			const pathname = new URL(input).pathname;
			if (pathname === '/xv/disabled' || pathname === '/xv/demo-forbidden') {
				return response(403);
			}
			if (pathname === '/boda/blank') return response(200, '<html></html>');
			if (pathname === '/xv/demo-ok') return response(200, '<title>Demo</title>');
			return baseFetch(input);
		});

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock, { pages });

		expect(result.failureCodes).toEqual([
			'invitation_failed:boda:blank',
			'demo_failed:xv:demo-forbidden',
		]);
		expect(result.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					probe: 'invitation',
					target: 'xv:disabled',
					status_code: 403,
					failure_class: 'none',
				}),
				expect.objectContaining({
					probe: 'invitation',
					target: 'boda:blank',
					failure_class: 'contract_mismatch',
				}),
				expect.objectContaining({
					probe: 'demo',
					target: 'xv:demo-forbidden',
					failure_class: 'http_status',
				}),
			]),
		);
	});

	it('resolves a configurable base host limited to approved origins', () => {
		expect(resolveSmokeBaseUrl([], {})).toBe('https://www.celebra-me.com');
		expect(
			resolveSmokeBaseUrl([], { SMOKE_BASE_URL: 'https://celebra.example.workers.dev' }),
		).toBe('https://celebra.example.workers.dev');
		expect(
			resolveSmokeBaseUrl(['--base-url=https://staging.celebra-me.com/'], {
				SMOKE_BASE_URL: 'https://celebra.example.workers.dev',
			}),
		).toBe('https://staging.celebra-me.com');
		expect(() => resolveSmokeBaseUrl(['--base-url=https://example.com'], {})).toThrow(
			'unapproved host',
		);
		expect(() => resolveSmokeBaseUrl(['--base-url=http://www.celebra-me.com'], {})).toThrow(
			'HTTPS origin',
		);
	});

	it('runs the same probes against a Cloudflare Worker host without credentials', async () => {
		const fetchMock = productionFetch();
		const result = await runProductionSmoke('https://celebra.example.workers.dev', fetchMock);

		expect(result.failedProbeCount).toBe(0);
		expect(
			fetchMock.mock.calls.every(
				([url, init]) =>
					new URL(url).hostname === 'celebra.example.workers.dev' &&
					!new Headers(init?.headers).has('authorization'),
			),
		).toBe(true);
	});

	it('performs only one retry for a transient network response', async () => {
		const fetchMock = productionFetch();
		fetchMock.mockResolvedValueOnce(response(503));

		const result = await runProductionSmoke('https://celebra-me.com', fetchMock);

		expect(result.networkRetryCount).toBe(1);
		expect(result.failedProbeCount).toBe(0);
		expect(result.probeResults[0]).toMatchObject({ retry_count: 1, failure_class: 'none' });
	});

	it('records safe HTTP, JSON, and network diagnostics without request data', async () => {
		const http = await runProductionSmoke(
			'https://celebra-me.com',
			jest.fn(async () => response(403)),
		);
		expect(http.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					probe: 'homepage',
					status_code: 403,
					failure_class: 'http_status',
				}),
			]),
		);

		const baseFetch = productionFetch();
		const invalidJson = productionFetch();
		invalidJson.mockImplementation(async (input: string) =>
			new URL(input).pathname === '/api/health'
				? response(200, 'not-json')
				: baseFetch(input),
		);
		const json = await runProductionSmoke('https://celebra-me.com', invalidJson);
		expect(json.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					probe: 'runtime_health',
					status_code: 200,
					failure_class: 'json_invalid',
				}),
			]),
		);

		const network = await runProductionSmoke(
			'https://celebra-me.com',
			jest.fn(async () => Promise.reject(new Error('secret-url?token=do-not-log'))),
		);
		expect(network.probeResults).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					status_code: null,
					failure_class: 'network_error',
					retry_count: 1,
				}),
			]),
		);
		expect(JSON.stringify(network.probeResults)).not.toContain('secret-url');
	});

	it('renders probe diagnostics without URLs, query strings, or response data', () => {
		const evidence: PostDeployEvidence = {
			schemaVersion: 1,
			check: 'post_deploy_smoke',
			environment: 'production',
			runId: 'run_abcdef123',
			startedAt: '2026-09-10T22:00:00.000Z',
			completedAt: '2026-09-10T22:00:01.000Z',
			observedAt: '2026-09-10T22:00:01.000Z',
			status: 'FAILED',
			reasonCode: 'post_deploy_smoke_failed',
			source: 'github_actions',
			ownerAction: 'Revise el Job Summary.',
			commitSha: 'a'.repeat(40),
			deploymentId: 'dpl_abcdef123',
			payload: {
				probe_count: 7,
				failed_probe_count: 1,
				pending_content_count: 0,
				network_retry_count: 0,
				runtime_health_verified: false,
				asset_verified: false,
				auth_boundary_verified: false,
				header_policy_verified: false,
				probe_results: [
					{
						probe: 'homepage',
						target: 'root',
						status_code: 403,
						failure_class: 'http_status',
						retry_count: 0,
						duration_ms: 8,
					},
				],
			},
		};

		const summary = formatEvidenceSummary(evidence);
		expect(summary).toContain('| homepage | root | 403 | http_status | 0 | 8 |');
		expect(summary).not.toMatch(/https?:\/\/|\?|cookie|body|token|secret/i);
		expect(summary).not.toContain('Pending content');
	});

	it('lists pending content targets in the summary of a verified smoke', () => {
		const evidence: PostDeployEvidence = {
			schemaVersion: 1,
			check: 'post_deploy_smoke',
			environment: 'production',
			runId: 'run_abcdef123',
			startedAt: '2026-09-10T22:00:00.000Z',
			completedAt: '2026-09-10T22:00:01.000Z',
			observedAt: '2026-09-10T22:00:01.000Z',
			status: 'VERIFIED',
			reasonCode: 'url_smoke_passed',
			source: 'github_actions',
			ownerAction: passedOwnerAction(['xv:valeria-hernandez']),
			payload: {
				probe_count: 8,
				failed_probe_count: 0,
				pending_content_count: 1,
				network_retry_count: 0,
				runtime_health_verified: true,
				asset_verified: true,
				auth_boundary_verified: true,
				header_policy_verified: true,
				probe_results: [
					{
						probe: 'invitation',
						target: 'xv:valeria-hernandez',
						status_code: 404,
						failure_class: 'pending_content',
						retry_count: 0,
						duration_ms: 12,
					},
				],
			},
		};

		const summary = formatEvidenceSummary(evidence);
		expect(summary).toContain(
			'- Pending content (not a failure; publish with `pnpm prod:apply`): `xv:valeria-hernandez`',
		);
		expect(summary).toContain(
			'| invitation | xv:valeria-hernandez | 404 | pending_content | 0 | 12 |',
		);
	});

	it('runs a separate daily read-only Production image audit', () => {
		const workflow = readFileSync(
			resolve('.github', 'workflows', 'production-image-audit.yml'),
			'utf8',
		);
		expect(workflow).toContain('schedule:');
		expect(workflow).toContain('workflow_dispatch:');
		expect(workflow).toContain('environment: Production');
		expect(workflow).toContain('pnpm invitation:media:verify -- --target production --all');
		expect(workflow).not.toMatch(/prod:apply|--apply|cloudinary.*secret/i);
	});

	it('runs a weekly read-only invitation delivery budget that alerts by issue', () => {
		const workflow = readFileSync(
			resolve('.github', 'workflows', 'invitation-delivery-budget.yml'),
			'utf8',
		);
		expect(workflow).toContain('schedule:');
		expect(workflow).toContain('workflow_dispatch:');
		expect(workflow).not.toMatch(/pull_request|push:/);
		expect(workflow).toContain('pnpm invitation:delivery:baseline');
		expect(workflow).toContain('--origin https://www.celebra-me.com');
		expect(workflow).toContain('--assert-budget');
		expect(workflow).toContain('gh issue create');
		expect(workflow).not.toMatch(/\$\{\{\s*secrets\.|prod:apply|--apply/);
	});

	it('matches the canonical invitation registry and demo catalog without importing Zod schemas', () => {
		const now = new Date('2026-10-27T12:00:00Z');
		const expected = [
			...listPublishedInvitationDefinitions(now).map((definition) => ({
				kind: 'invitation' as const,
				eventType: definition.eventType,
				slug: definition.slug,
			})),
			...discoverDemoCases().map((demo) => ({
				kind: 'demo' as const,
				eventType: demo.eventType,
				slug: demo.slug,
			})),
		];
		expect(listSmokePageRoutes(now, 'production')).toEqual(expected);
	});

	it('prints usage and exits cleanly on --help in native Node', () => {
		const result = spawnSync(
			process.execPath,
			[resolve('scripts/ops/post-deploy-smoke.ts'), '--help'],
			{ encoding: 'utf8' },
		);
		expect(result.status).toBe(0);
		expect(result.stdout).toContain('Usage: post-deploy-smoke.ts check [--base-url=<origin>]');
	});

	it('runs a read-only Production smoke every 15 minutes in native Node and alerts after two failures', () => {
		const workflow = readFileSync(
			resolve('.github', 'workflows', 'production-uptime.yml'),
			'utf8',
		);
		expect(workflow).toContain("- cron: '*/15 * * * *'");
		// The catalog must be the released one: develop lists demos Production does not serve yet.
		expect(workflow).toMatch(/uses: actions\/checkout@v\d+\s+with:\s+ref: main\s/u);
		expect(workflow).toContain(
			'node scripts/ops/post-deploy-smoke.ts check --base-url=https://www.celebra-me.com',
		);
		expect(workflow).not.toMatch(/pnpm\/action-setup|pnpm install|cache:\s*'pnpm'/u);
		expect(workflow).toMatch(/permissions:\s+contents: read\s+actions: read\s+issues: write/u);
		expect(workflow).toContain('select(.databaseId != $GITHUB_RUN_ID)');
		expect(workflow).toContain('if [ "$previous" != "failure" ]; then');
		expect(workflow).toContain('gh issue create');
		expect(workflow).not.toMatch(
			/secrets\.|environment:|prod:apply|--apply|vercel |wrangler/iu,
		);
	});

	it('keeps generated sitemap URLs on the public origin during builds', () => {
		const config = readFileSync(resolve('astro.config.mjs'), 'utf8');
		expect(config).toContain('!isHostedBuild && !isBuildCommand');
		expect(config).toContain('publicSiteUrl');
		expect(config).toContain("'https://www.celebra-me.com'");
		expect(config).toMatch(/127\\\.0\\\.0\\\.1\|localhost/);
	});
});

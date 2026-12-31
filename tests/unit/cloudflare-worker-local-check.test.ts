import {
	PAGE_EXPECTATIONS,
	SCHEDULED_HANDLER_PATH,
	SCHEDULED_JOB_LOG_MARKERS,
	VIDEO_RANGE_PATH,
	WORKERD_CONTACT_WHATSAPP,
	expectedUploadOrigin,
	runLocalWorkerChecks,
} from '../../scripts/ops/cloudflare-worker-local-check.ts';
import { SCHEDULED_JOB_CRONS } from '@/lib/server/scheduled-jobs';
import { resolveSecurityHeaders } from '@/lib/server/security-headers';

const ORIGIN = 'http://127.0.0.1:8799';
const SHA = 'a'.repeat(40);

interface FakeWorkerOptions {
	dropHeader?: string;
	healthStatus?: number;
	scheduledBody?: string;
	/** Answers a video range with the whole file, as Workers static assets do. */
	ignoresRange?: boolean;
	contactLocation?: string;
	localSupabaseOrigin?: string;
	memoriesUploadOrigin?: string;
	/** Also adds the upload origin to the static asset, which no healthy Worker does. */
	originsOnStaticAsset?: boolean;
}

/** Answers like a healthy local Worker; options break one behavior at a time. */
function fakeWorker(options: FakeWorkerOptions = {}) {
	const requested: string[] = [];
	const fetchImpl = jest.fn(async (input: string | URL | Request) => {
		const url = new URL(String(input));
		requested.push(`${url.pathname}${url.search}`);
		const isStaticAsset = url.pathname === '/' || url.pathname === VIDEO_RANGE_PATH;
		const headers = new Headers(
			resolveSecurityHeaders(url.pathname, {
				localSupabaseOrigin: isStaticAsset ? undefined : options.localSupabaseOrigin,
				memoriesUploadOrigin:
					isStaticAsset && !options.originsOnStaticAsset
						? undefined
						: options.memoriesUploadOrigin,
			})
				.filter(([name]) => name !== options.dropHeader)
				.map(([name, value]): [string, string] => [name, value]),
		);
		if (url.pathname === SCHEDULED_HANDLER_PATH) {
			return new Response(options.scheduledBody ?? 'ok', { status: 200 });
		}
		if (url.pathname === VIDEO_RANGE_PATH) {
			if (options.ignoresRange) return new Response('0123456789', { status: 200, headers });
			headers.set('content-range', 'bytes 0-1/10');
			return new Response('01', { status: 206, headers });
		}
		if (url.pathname === '/api/whatsapp') {
			headers.set(
				'location',
				options.contactLocation ?? `https://wa.me/${WORKERD_CONTACT_WHATSAPP}${url.search}`,
			);
			return new Response(null, { status: 302, headers });
		}
		if (url.pathname === '/api/health') {
			const status = options.healthStatus ?? 200;
			headers.set('content-type', 'application/json');
			const body = JSON.stringify({
				status: status === 200 ? 'healthy' : 'unhealthy',
				build: { commitSha: SHA },
				checks: {
					runtime: { status: 'ok' },
					database: { status: status === 200 ? 'ok' : 'error' },
				},
			});
			return new Response(body, { status, headers });
		}
		const page = PAGE_EXPECTATIONS.find((entry) => entry.path === url.pathname);
		if (!page) return new Response('not found', { status: 404, headers });
		if (page.status !== 200) headers.set('location', page.location ?? '/login');
		return new Response(null, { status: page.status, headers });
	});
	return { fetchImpl: fetchImpl as unknown as typeof fetch, requested };
}

const fullLog = Object.values(SCHEDULED_JOB_LOG_MARKERS).join('\n');

describe('cloudflare-worker-local-check', () => {
	it('passes a Worker that serves headers, health and every cron', async () => {
		const { fetchImpl, requested } = fakeWorker();

		await expect(
			runLocalWorkerChecks({
				origin: ORIGIN,
				fetchImpl,
				expectedSha: SHA,
				readLog: () => fullLog,
			}),
		).resolves.toEqual([]);
		for (const cron of Object.values(SCHEDULED_JOB_CRONS)) {
			expect(requested).toContain(
				`${SCHEDULED_HANDLER_PATH}?cron=${encodeURIComponent(cron)}`,
			);
		}
	});

	it('expects the CSP that allows the Local Supabase origin', async () => {
		const localSupabaseOrigin = 'http://127.0.0.1:54321';
		const { fetchImpl } = fakeWorker({ localSupabaseOrigin });

		await expect(
			runLocalWorkerChecks({
				origin: ORIGIN,
				fetchImpl,
				expectedSha: SHA,
				localSupabaseOrigin,
			}),
		).resolves.toEqual([]);
		const failures = await runLocalWorkerChecks({ origin: ORIGIN, fetchImpl });
		expect(failures).toContain(
			`/login: header Content-Security-Policy is ${
				resolveSecurityHeaders('/login', { localSupabaseOrigin }).find(
					([name]) => name === 'Content-Security-Policy',
				)?.[1]
			}`,
		);
	});

	it('expects the CSP that allows the configured memories upload origin', async () => {
		const memoriesUploadOrigin = 'http://127.0.0.1:8787';
		const { fetchImpl } = fakeWorker({ memoriesUploadOrigin });

		await expect(
			runLocalWorkerChecks({
				origin: ORIGIN,
				fetchImpl,
				expectedSha: SHA,
				memoriesUploadOrigin,
			}),
		).resolves.toEqual([]);
	});

	it.each([
		['none is configured', undefined],
		['another one is configured', 'http://127.0.0.1:8787'],
	])('reports an unexpected upload origin when %s', async (_case, memoriesUploadOrigin) => {
		const { fetchImpl } = fakeWorker({ memoriesUploadOrigin: 'https://other.example' });

		const failures = await runLocalWorkerChecks({
			origin: ORIGIN,
			fetchImpl,
			memoriesUploadOrigin,
		});

		expect(failures).toContainEqual(
			expect.stringMatching(/^\/login: header Content-Security-Policy .*other\.example/),
		);
		expect(failures).toContainEqual(
			expect.stringMatching(/^\/api\/health: header Content-Security-Policy /),
		);
	});

	it('reports the upload origin on a static asset page', async () => {
		const memoriesUploadOrigin = 'http://127.0.0.1:8787';
		const { fetchImpl } = fakeWorker({ memoriesUploadOrigin, originsOnStaticAsset: true });

		const failures = await runLocalWorkerChecks({
			origin: ORIGIN,
			fetchImpl,
			memoriesUploadOrigin,
		});

		expect(failures).toEqual([
			expect.stringMatching(/^\/: header Content-Security-Policy /),
			expect.stringMatching(/opening\.mp4: header Content-Security-Policy /),
		]);
	});

	it('takes the upload origin from the option, then from the variable', () => {
		const name = 'MEMORIES_PRIVATE_UPLOAD_ORIGIN';
		const saved = process.env[name];
		try {
			delete process.env[name];
			expect(expectedUploadOrigin(undefined)).toBeUndefined();
			process.env[name] = 'http://127.0.0.1:8787/';
			expect(expectedUploadOrigin(undefined)).toBe('http://127.0.0.1:8787');
			expect(expectedUploadOrigin('http://localhost:8788')).toBe('http://localhost:8788');
		} finally {
			if (saved === undefined) delete process.env[name];
			else process.env[name] = saved;
		}
	});

	it('reports a security header the Worker drops', async () => {
		const { fetchImpl } = fakeWorker({ dropHeader: 'X-Frame-Options' });

		const failures = await runLocalWorkerChecks({ origin: ORIGIN, fetchImpl });

		expect(failures).toContain('/: header X-Frame-Options is missing');
		expect(failures).toContain('/api/health: header X-Frame-Options is missing');
	});

	it('reports an unhealthy database and a different build', async () => {
		const { fetchImpl } = fakeWorker({ healthStatus: 503 });

		const failures = await runLocalWorkerChecks({
			origin: ORIGIN,
			fetchImpl,
			expectedSha: 'b'.repeat(40),
		});

		expect(failures).toEqual(
			expect.arrayContaining([
				'/api/health: status 503 (unhealthy)',
				'/api/health: database check is not ok',
				`/api/health: commitSha ${SHA}, expected ${'b'.repeat(40)}`,
			]),
		);
	});

	it('reports a WhatsApp redirect that does not use the runtime CONTACT_WHATSAPP', async () => {
		const { fetchImpl } = fakeWorker({
			contactLocation: 'https://wa.me/521000000000?text=Hola',
		});

		const failures = await runLocalWorkerChecks({ origin: ORIGIN, fetchImpl });

		expect(failures).toContain(
			`/api/whatsapp?text=Hola: status 302 to https://wa.me/521000000000?text=Hola, expected 302 to https://wa.me/${WORKERD_CONTACT_WHATSAPP}?text=Hola`,
		);
	});

	it('reports a video served whole when a range was asked', async () => {
		const { fetchImpl } = fakeWorker({ ignoresRange: true });

		await expect(runLocalWorkerChecks({ origin: ORIGIN, fetchImpl })).resolves.toEqual([
			`${VIDEO_RANGE_PATH}: range answered 200 with 10 bytes ` +
				'(content-range none), expected 206 with 2',
		]);
	});

	it('reports a cron whose job never logs, as when scheduled() drops the job', async () => {
		const { fetchImpl } = fakeWorker();

		const failures = await runLocalWorkerChecks({
			origin: ORIGIN,
			fetchImpl,
			readLog: () =>
				[
					SCHEDULED_JOB_LOG_MARKERS.memories_cleanup,
					SCHEDULED_JOB_LOG_MARKERS.platform_usage,
				].join('\n'),
			logTimeoutMs: 0,
			sleep: async () => undefined,
		});

		expect(failures).toEqual([
			`scheduled engagement_maintenance (${SCHEDULED_JOB_CRONS.engagement_maintenance}): no "${SCHEDULED_JOB_LOG_MARKERS.engagement_maintenance}" line in the wrangler log`,
		]);
	});

	it('reports a scheduled handler that does not answer ok', async () => {
		const { fetchImpl } = fakeWorker({ scheduledBody: 'Not Found' });

		const failures = await runLocalWorkerChecks({ origin: ORIGIN, fetchImpl });

		expect(failures).toHaveLength(Object.keys(SCHEDULED_JOB_CRONS).length);
		expect(failures[0]).toMatch(/^scheduled memories_cleanup .*: 200 Not Found$/);
	});
});

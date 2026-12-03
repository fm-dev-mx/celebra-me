import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	buildPostgrestDockerArgs,
	POSTGRES_IMAGE,
	POSTGREST_IMAGE,
} from '../../scripts/db/disposable-test-env.ts';
import {
	buildCloneFromTemplateSql,
	buildCreateTemplateSql,
	buildPgTapBatchScript,
	computeDisposableTemplateDigest,
	formatTemplateComment,
	hasTapAssertionFailure,
	MIGRATED_TEMPLATE_DB,
	parsePgTapBatchOutput,
	parseTemplateComment,
	type PgTapFileOutput,
} from '../../scripts/db/disposable-template-pgtap.ts';
import {
	classifyImagePullFailure,
	computeImagePullRetryDelayMs,
	IMAGE_RETRY_COUNT,
	parseRetryAfterMs,
	pullImageWithRetry,
} from '../../scripts/db/image-pull-retry.ts';
import {
	DISPOSABLE_START_COMMAND,
	ensureDisposableDbAvailable,
} from '../../scripts/db/disposable-availability.ts';
import { redactCredentials } from '../../scripts/db/db-target-config.ts';

// ---------------------------------------------------------------------------
// Cross-platform CI fixes: curl.exe removal, Linux Docker --add-host,
// failure diagnostics, and secret redaction.
// ---------------------------------------------------------------------------
describe('disposable-test-env — cross-platform fixes', () => {
	describe('Supabase disposable image references', () => {
		it('uses upstream Docker Hub images without changing the pinned versions or digests', () => {
			expect(POSTGRES_IMAGE).toBe(
				'docker.io/supabase/postgres:17.6.1.143@sha256:80d7b27c3e8d77cfa7226eee9508671796da214781ff15a35b3670d7ad5ee453',
			);
			expect(POSTGREST_IMAGE).toBe(
				'docker.io/postgrest/postgrest:v14.14@sha256:d2009b5c9deffc210c8a5592698472fede14fd9f6ca89823c8474ca54d58c012',
			);
		});

		it.each([
			'toomanyrequests: Data limit exceeded',
			'toomanyrequests: retry-after: 904.5µs, allowed: 44000/minute',
		])('classifies registry quota responses as rate-limit: %s', (errorOutput) => {
			expect(classifyImagePullFailure(errorOutput)).toBe('rate-limit');
		});

		it.each([
			'unauthorized: authentication required',
			'manifest unknown: requested image was not found',
		])('classifies permanent registry rejection: %s', (errorOutput) => {
			expect(classifyImagePullFailure(errorOutput)).toBe('registry-rejected');
		});

		it('keeps transient network failures eligible for bounded retry', () => {
			expect(classifyImagePullFailure('TLS handshake timeout')).toBe('transient');
		});
	});

	describe('image pull retry', () => {
		const GHCR_RATE_LIMIT =
			'Error response from daemon: toomanyrequests: retry-after: 904.5µs, allowed: 44000/minute';

		it.each([
			['toomanyrequests: retry-after: 904.5µs', 0.9045],
			['retry-after: 1.5s', 1_500],
			['Retry-After: 30', 30_000],
			['retry-after: 2m', 120_000],
			['retry-after: 250ms', 250],
		])('parses retry-after hint %s', (errorOutput, expected) => {
			expect(parseRetryAfterMs(errorOutput)).toBeCloseTo(expected);
		});

		it('returns null without a retry-after hint', () => {
			expect(parseRetryAfterMs('toomanyrequests: Data limit exceeded')).toBeNull();
		});

		it('floors tiny rate-limit retry-after hints and backs off exponentially', () => {
			const noJitter = () => 0;
			expect(computeImagePullRetryDelayMs(1, 'rate-limit', GHCR_RATE_LIMIT, noJitter)).toBe(
				15_000,
			);
			expect(computeImagePullRetryDelayMs(2, 'rate-limit', GHCR_RATE_LIMIT, noJitter)).toBe(
				30_000,
			);
			expect(computeImagePullRetryDelayMs(3, 'rate-limit', GHCR_RATE_LIMIT, noJitter)).toBe(
				60_000,
			);
		});

		it('honors a longer retry-after up to the cap', () => {
			const noJitter = () => 0;
			expect(
				computeImagePullRetryDelayMs(1, 'rate-limit', 'retry-after: 40s', noJitter),
			).toBe(40_000);
			expect(
				computeImagePullRetryDelayMs(1, 'rate-limit', 'retry-after: 10m', noJitter),
			).toBe(60_000);
		});

		it('adds bounded jitter', () => {
			expect(computeImagePullRetryDelayMs(1, 'transient', '', () => 0)).toBe(5_000);
			expect(computeImagePullRetryDelayMs(1, 'transient', '', () => 0.999)).toBeLessThan(
				6_250,
			);
		});

		function fakeDeps(results: Array<{ status: number; stderr: string }>) {
			const sleeps: number[] = [];
			let pulls = 0;
			return {
				sleeps,
				pulls: () => pulls,
				deps: {
					pull: () => results[pulls++] ?? { status: 1, stderr: 'unexpected extra pull' },
					sleep: (ms: number) => sleeps.push(ms),
					random: () => 0,
					log: () => {},
				},
			};
		}

		it('uses every attempt when the registry keeps rate-limiting', () => {
			const fake = fakeDeps(Array(4).fill({ status: 1, stderr: GHCR_RATE_LIMIT }));
			const result = pullImageWithRetry('ghcr.io/x/y:1', fake.deps, 4);
			expect(result).toMatchObject({ ok: false, attempts: 4, failureClass: 'rate-limit' });
			expect(fake.pulls()).toBe(4);
			expect(fake.sleeps).toEqual([15_000, 30_000, 60_000]);
		});

		it('succeeds after a rate-limited attempt', () => {
			const fake = fakeDeps([
				{ status: 1, stderr: GHCR_RATE_LIMIT },
				{ status: 0, stderr: '' },
			]);
			expect(pullImageWithRetry('ghcr.io/x/y:1', fake.deps, 4)).toEqual({
				ok: true,
				attempts: 2,
			});
			expect(fake.sleeps).toEqual([15_000]);
		});

		it('stops immediately on a permanent registry rejection', () => {
			const fake = fakeDeps([{ status: 1, stderr: 'manifest unknown' }]);
			expect(pullImageWithRetry('ghcr.io/x/y:1', fake.deps, 4)).toMatchObject({
				ok: false,
				attempts: 1,
				failureClass: 'registry-rejected',
			});
			expect(fake.sleeps).toEqual([]);
		});
	});

	// -----------------------------------------------------------------------
	// 1. No curl.exe dependency
	// -----------------------------------------------------------------------
	describe('readiness check', () => {
		it('does not reference curl.exe anywhere in the source', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
				'utf8',
			);
			expect(source).not.toContain('curl.exe');
		});

		it('uses Node.js fetch for PostgREST readiness', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
				'utf8',
			);
			// The waitForPostgrestReady function uses fetch()
			expect(source).toContain("fetch('http://127.0.0.1:54331/'");
		});
	});

	// -----------------------------------------------------------------------
	// 2. Linux Docker host mapping
	// -----------------------------------------------------------------------
	describe('buildPostgrestDockerArgs', () => {
		it('includes --add-host=host.docker.internal:host-gateway on Linux', () => {
			const args = buildPostgrestDockerArgs(true);
			expect(args).toContain('--add-host=host.docker.internal:host-gateway');
		});

		it('does not include --add-host on non-Linux', () => {
			const args = buildPostgrestDockerArgs(false);
			expect(args).not.toContain('--add-host');
			expect(args[args.length - 1]).toBe(POSTGREST_IMAGE);
		});

		it('splice inserts --add-host at position 3 (after --rm, before --name)', () => {
			const args = buildPostgrestDockerArgs(true);
			const spliceIndex = args.indexOf('--add-host=host.docker.internal:host-gateway');
			expect(spliceIndex).toBe(3);
			expect(args[spliceIndex - 1]).toBe('--rm');
			expect(args[spliceIndex + 1]).toBe('--name');
		});

		it('retains all required docker flags', () => {
			const args = buildPostgrestDockerArgs(false);
			expect(args).toContain('run');
			expect(args).toContain('-d');
			expect(args).toContain('--rm');
			expect(args).toContain('--name');
			expect(args).toContain('-p');
			expect(args).toContain('-e');
		});

		it('includes PGRST_DB_URI with host.docker.internal', () => {
			const args = buildPostgrestDockerArgs(false);
			const dbUriArg = args.find((a) => a.startsWith('PGRST_DB_URI='));
			expect(dbUriArg).toBeDefined();
			expect(dbUriArg).toContain('host.docker.internal');
		});

		it('includes the real dbPassword in PGRST_DB_URI (not literal ***)', () => {
			const args = buildPostgrestDockerArgs(false);
			const dbUriArg = args.find((a) => a.startsWith('PGRST_DB_URI='));
			expect(dbUriArg).toBeDefined();
			expect(dbUriArg).not.toContain(':***@');
			expect(dbUriArg).toMatch(/PGRST_DB_URI=postgresql:\/\/supabase_admin:postgres@/);
		});
	});

	// -----------------------------------------------------------------------
	// 3. Child-process stdout/stderr propagation & secret redaction
	// -----------------------------------------------------------------------
	describe('failure diagnostics', () => {
		it('disposable-test-env.ts failure paths redact credentials', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
				'utf8',
			);
			// Each cmdRun* failure path must call redactCredentials on stderr/stdout
			const redactUsages = source.match(/redactCredentials\(result\.(stderr|stdout)\)/g);
			expect(redactUsages).not.toBeNull();
			// All three cmdRun* functions should have redaction
			expect(redactUsages!.length).toBeGreaterThanOrEqual(4);
		});

		it('disposable-test-env.ts prints stderr and stdout labels on failure', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
				'utf8',
			);
			expect(source).toContain("console.error('Application flow stderr:");
			expect(source).toContain("console.error('Application flow stdout:");
			expect(source).toContain("console.error('Concurrency test stderr:");
			expect(source).toContain("console.error('Stale baseline test stderr:");
		});

		it('validate-pipeline.ts runDisposableTestCommand preserves nested failure', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/validate-pipeline.ts'),
				'utf8',
			);
			// Must reference stdout and stderr in the failure path
			const failSectionLines = source
				.split('\n')
				.filter(
					(l) =>
						l.includes('.stdout') ||
						l.includes('.stderr') ||
						l.includes('redactCredentials'),
				);
			// At minimum one call to each after the import
			const stdoutRefs = failSectionLines.filter((l) => l.includes('.stdout'));
			const stderrRefs = failSectionLines.filter((l) => l.includes('.stderr'));
			const redactRefs = failSectionLines.filter((l) => l.includes('redactCredentials'));
			expect(stdoutRefs.length).toBeGreaterThanOrEqual(1);
			expect(stderrRefs.length).toBeGreaterThanOrEqual(1);
			expect(redactRefs.length).toBeGreaterThanOrEqual(1);
		});
	});

	// -----------------------------------------------------------------------
	// 4. redactCredentials edge cases
	// -----------------------------------------------------------------------
	describe('redactCredentials', () => {
		it('redacts postgres:// URLs', () => {
			const input = 'Error: postgres://user:secret@host:5432/db';
			expect(redactCredentials(input)).not.toContain('secret');
			expect(redactCredentials(input)).toMatch(/\/\/<redacted>/);
		});

		it('redacts postgresql:// URLs', () => {
			const input = 'postgresql://supabase_admin:***@127.0.0.1:54332/postgres';
			const result = redactCredentials(input);
			expect(result).not.toContain(':***@');
			expect(result).toContain('<redacted>');
		});

		it('redacts URLs with user but no password', () => {
			const input = 'postgresql://user@host:5432/db';
			expect(redactCredentials(input)).toContain('<redacted>');
			expect(redactCredentials(input)).not.toContain('user@host');
		});

		it('passes through text without any URL', () => {
			const input = 'plain text without any connection string';
			expect(redactCredentials(input)).toBe(input);
		});

		it('handles empty string', () => {
			expect(redactCredentials('')).toBe('');
		});

		it('preserves text around redacted URLs', () => {
			const input = 'prefix postgresql://u:p@h/d suffix';
			const result = redactCredentials(input);
			expect(result).toContain('prefix ');
			expect(result).toContain(' suffix');
		});
	});

	// -----------------------------------------------------------------------
	// 5. Source integrity — no accidental regression
	// -----------------------------------------------------------------------
	describe('source integrity', () => {
		it('disposable-test-env.ts has async main() with catch handler', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
				'utf8',
			);
			expect(source).toContain('async function main()');
			// The entry point handles the promise
			expect(source).toContain('main().catch(');
		});

		it('validate-pipeline.ts imports redactCredentials', () => {
			const source = readFileSync(
				resolve(process.cwd(), 'scripts/db/validate-pipeline.ts'),
				'utf8',
			);
			const importLine = source.match(
				/import\s*\{[^}]+\}\s*from\s*['"]\.\/db-target-config/,
			)?.[0];
			expect(importLine).toContain('redactCredentials');
		});
	});
});

// ---------------------------------------------------------------------------
// 6. Startup resilience — two-stage readiness, extended timeout, image retries
// ---------------------------------------------------------------------------
describe('startup resilience', () => {
	it('defines READINESS_TIMEOUT_MS >= 120_000 for cold runners', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		// Must use an extended timeout for GitHub-hosted cold runners
		// The constant uses numeric separator: 120_000
		const match = source.match(/READINESS_TIMEOUT_MS\s*=\s*120_000/);
		expect(match).not.toBeNull();
	});

	it('fresh container is NOT recreated after 30s (no unconditional delete)', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		// The old behavior had an unconditional recreate loop after 30 iterations.
		// Verify: no "for (let i = 0; i < 30; i++)" + "rm -f" pattern remains
		// in the startup path for fresh containers.
		const cmdStartSection = source.slice(source.indexOf('export function cmdStart'));
		const recreateAfterTimeout = cmdStartSection.match(/rm\s+-f/);
		// The only rm -f should be in the stale-container branch, guarded
		// by containerExists() being true and waitForContainerReady() failing
		if (recreateAfterTimeout) {
			// Must be guarded by the stale-container check, not in a fresh-create path
			const rmIndex = cmdStartSection.indexOf('rm');
			const guardStart = cmdStartSection.slice(Math.max(0, rmIndex - 120), rmIndex);
			expect(guardStart).toContain('stale or broken');
		}
	});

	it('uses two-stage readiness: pg_isready internal then external psql', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		expect(source).toContain('pg_isready');
		expect(source).toContain('isDisposableDbReady');
	});

	it('isDisposableDbReady remains the final success condition', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		// waitForContainerReady must call isDisposableDbReady as the final gate
		const waitFn = source.slice(source.indexOf('function waitForContainerReady'));
		expect(waitFn).toContain('isDisposableDbReady');
		// Must be the check that sets the success flag
		expect(waitFn).toMatch(/isDisposableDbReady/);
	});

	it('image pull retries are bounded (IMAGE_RETRY_COUNT)', () => {
		expect(IMAGE_RETRY_COUNT).toBeGreaterThan(1);
		expect(IMAGE_RETRY_COUNT).toBeLessThan(10); // no unbounded retries
	});

	it('emits docker container state and logs diagnostics on failure', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		const diagSection = source.slice(source.indexOf('// Diagnostics for failure'));
		// Must capture container state via docker inspect
		expect(diagSection).toContain("'inspect'");
		expect(diagSection).toContain("'logs'");
		expect(diagSection).toContain('Container state');
		expect(diagSection).toContain('Last 30 log lines');
	});

	it('failWithDiagnostics does not print database URLs or secrets', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		// Find the function body between braces
		const fnStart = source.indexOf('function failWithDiagnostics');
		const fnBodyStart = source.indexOf('{', fnStart);
		// Match the closing brace at the same indentation level
		const bodyMatch = source.slice(fnBodyStart).match(/\{([^}]*)\}/);
		const failFnBody = bodyMatch?.[1] ?? '';
		expect(failFnBody).not.toContain('DISPOSABLE_DB_URL');
		expect(failFnBody).not.toContain('dbPassword');
	});

	it('isContainerPgReady uses docker exec with pg_isready and DISPOSABLE_TEST.dbUser', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		const fnSection = source.slice(source.indexOf('function isContainerPgReady'));
		// Find the function body
		const braceStart = fnSection.indexOf('{');
		const braceEnd = fnSection.indexOf('}', braceStart);
		const body = fnSection.slice(braceStart, braceEnd + 1);
		expect(body).toContain('docker');
		expect(body).toContain('exec');
		expect(body).toContain('pg_isready');
		expect(body).toContain('DISPOSABLE_TEST.dbUser');
	});

	it('no production or preview database can be targeted', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/disposable-test-env.ts'),
			'utf8',
		);
		// Must NOT reference PROD_DB_URL or PREVIEW_DB_URL
		expect(source).not.toContain('PROD_DB_URL');
		expect(source).not.toContain('PREVIEW_DB_URL');
	});
});

// ---------------------------------------------------------------------------
// Cross-platform loader: no hardcoded Windows paths
// ---------------------------------------------------------------------------
describe('test-asset-loader', () => {
	const LOADER_PATH = resolve(process.cwd(), 'scripts/db/test-asset-loader.mjs');

	it('contains no machine-specific absolute path', () => {
		const source = readFileSync(LOADER_PATH, 'utf8');
		expect(source).not.toMatch(/D:\//);
		expect(source).not.toMatch(/[A-Z]:\\/);
		expect(source).not.toMatch(/file:\/\/\/[A-Z]:/i);
	});

	it('stubs astro:content with an empty collection instead of demo content', () => {
		const source = readFileSync(LOADER_PATH, 'utf8');
		const astroContentLoad = source.slice(source.indexOf("url === 'astro:content'"));
		expect(astroContentLoad).toContain('return [];');
		expect(source).not.toContain('xv-jewelry-box');
	});

	it('preserves the existing schema and registry stubs', () => {
		const source = readFileSync(LOADER_PATH, 'utf8');
		expect(source).toContain('test:asset-registry');
		expect(source).toContain('test:event-content-schema');
		expect(source).toContain('isValidEvent');
		expect(source).toContain('eventContentSchema');
	});
});

describe('ensureDisposableDbAvailable', () => {
	const log = jest.fn();

	it('does not start the container when the database already answers', () => {
		const start = jest.fn();
		expect(ensureDisposableDbAvailable({ isReady: () => true, start, log })).toEqual({
			reachable: true,
			started: false,
		});
		expect(start).not.toHaveBeenCalled();
	});

	it('starts a stopped container and reports it reachable', () => {
		const states = [false, true];
		const start = jest.fn();
		const result = ensureDisposableDbAvailable({
			isReady: () => states.shift() ?? true,
			start,
			log,
		});
		expect(start).toHaveBeenCalledTimes(1);
		expect(result).toEqual({ reachable: true, started: true });
	});

	it('returns the start failure instead of throwing', () => {
		const result = ensureDisposableDbAvailable({
			isReady: () => false,
			start: () => {
				throw new Error('docker daemon not running');
			},
			log,
		});
		expect(result).toEqual({
			reachable: false,
			started: false,
			error: 'docker daemon not running',
		});
	});

	it('points operators at the package.json start script', () => {
		expect(DISPOSABLE_START_COMMAND).toBe('pnpm db:disposable:start');
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/db/migrate-policy-disposable.ts'),
			'utf8',
		);
		expect(source).toContain('requireDisposableDbAvailable()');
	});
});

// ---------------------------------------------------------------------------
// 7. Template database caching & invalidation
// ---------------------------------------------------------------------------
describe('disposable template database caching', () => {
	const baseInput = {
		migrationSetDigest: 'a'.repeat(64),
		storageSchemaSql: 'create schema storage;\n',
		authSchemaSql: 'create schema auth;\n',
		seedDataSql: 'insert into public.events values (1);\n',
	};

	it('uses celebra_migrated_template as the template database name', () => {
		expect(MIGRATED_TEMPLATE_DB).toBe('celebra_migrated_template');
	});

	it('produces a deterministic SHA-256 digest and normalizes CRLF line endings', () => {
		const lf = computeDisposableTemplateDigest(baseInput);
		const crlf = computeDisposableTemplateDigest({
			...baseInput,
			storageSchemaSql: 'create schema storage;\r\n',
			seedDataSql: 'insert into public.events values (1);\r\n',
		});
		expect(lf).toMatch(/^[0-9a-f]{64}$/);
		expect(crlf).toBe(lf);
	});

	it('invalidates the template digest when migrations, schemas, or seeds change', () => {
		const baseline = computeDisposableTemplateDigest(baseInput);
		expect(
			computeDisposableTemplateDigest({
				...baseInput,
				migrationSetDigest: 'b'.repeat(64),
			}),
		).not.toBe(baseline);
		expect(
			computeDisposableTemplateDigest({
				...baseInput,
				storageSchemaSql: null,
			}),
		).not.toBe(baseline);
		expect(
			computeDisposableTemplateDigest({
				...baseInput,
				authSchemaSql: 'create schema auth; -- updated\n',
			}),
		).not.toBe(baseline);
		expect(
			computeDisposableTemplateDigest({
				...baseInput,
				seedDataSql: 'insert into public.events values (2);\n',
			}),
		).not.toBe(baseline);
	});

	it('round-trips valid template digest comments and rejects malformed values', () => {
		const digest = computeDisposableTemplateDigest(baseInput);
		const comment = formatTemplateComment(digest);
		expect(parseTemplateComment(comment)).toBe(digest);
		expect(parseTemplateComment(`  ${comment}\n`)).toBe(digest);
		expect(parseTemplateComment('')).toBeNull();
		expect(parseTemplateComment(null)).toBeNull();
		expect(parseTemplateComment('unrelated comment')).toBeNull();
		expect(parseTemplateComment('celebra_template_digest:not-a-sha')).toBeNull();
	});

	it('builds clone SQL that stages before swapping postgres', () => {
		const sql = buildCloneFromTemplateSql();
		expect(sql).toContain(
			'create database postgres_staging owner postgres template celebra_migrated_template;',
		);
		expect(sql).not.toContain('drop database if exists postgres with (force);');
		expect(sql.split('\n').slice(-5)).toEqual([
			'begin;',
			'alter database postgres rename to postgres_previous;',
			'alter database postgres_staging rename to postgres;',
			'commit;',
			'drop database postgres_previous with (force);',
		]);
	});

	it('builds template creation SQL that replaces stale templates and records the digest', () => {
		const digest = computeDisposableTemplateDigest(baseInput);
		const sql = buildCreateTemplateSql(digest);
		expect(sql).toContain('\\gset');
		expect(sql).toContain('alter database celebra_migrated_template with is_template = false;');
		expect(sql).toContain('create database celebra_migrated_template template postgres;');
		expect(sql).toContain('alter database celebra_migrated_template with is_template = true;');
		expect(sql).toContain(
			`comment on database celebra_migrated_template is '${formatTemplateComment(digest)}';`,
		);
	});
});

// ---------------------------------------------------------------------------
// 8. Batched pgTAP execution in a single psql session
// ---------------------------------------------------------------------------
describe('batched pgTAP runner', () => {
	it('normalizes Windows backslashes and isolates each file with RESET ROLE + DISCARD ALL', () => {
		const script = buildPgTapBatchScript([
			'D:\\repo\\supabase\\tests\\alpha.test.sql',
			'D:\\repo with spaces\\supabase\\tests\\beta.test.sql',
		]);
		expect(script).toContain('CREATE EXTENSION IF NOT EXISTS pgtap;');
		expect(script).toContain('create or replace function public.gen_random_bytes(integer)');
		expect(script).toContain(
			'\\echo __CELEBRA_PGTAP_FILE_START__:D:/repo/supabase/tests/alpha.test.sql',
		);
		expect(script).toContain('\\i D:/repo/supabase/tests/alpha.test.sql');
		expect(script).toContain("\\i 'D:/repo with spaces/supabase/tests/beta.test.sql'");
		expect(script).not.toContain('\\repo');
		expect(script.match(/RESET ROLE;\nDISCARD ALL;/g)).toHaveLength(2);
	});

	it('detects TAP assertion failures without false positives on passing output', () => {
		expect(hasTapAssertionFailure('1..2\nok 1 - passes\nok 2 - passes\n')).toBe(false);
		expect(hasTapAssertionFailure('1..2\nok 1 - passes\nnot ok 2 - fails\n')).toBe(true);
		expect(hasTapAssertionFailure('Looks like you failed 1 test of 3.')).toBe(true);
	});

	it('parses per-file batch output and pinpoints TAP failures or mid-batch aborts', () => {
		const stdout = [
			'CREATE EXTENSION',
			'__CELEBRA_PGTAP_FILE_START__:supabase/tests/a.test.sql',
			'BEGIN',
			'ok 1 - passes',
			'ROLLBACK',
			'__CELEBRA_PGTAP_FILE_END__:supabase/tests/a.test.sql',
			'__CELEBRA_PGTAP_FILE_START__:supabase/tests/b.test.sql',
			'BEGIN',
			'not ok 1 - broken invariant',
			'ROLLBACK',
			'__CELEBRA_PGTAP_FILE_END__:supabase/tests/b.test.sql',
			'__CELEBRA_PGTAP_FILE_START__:supabase/tests/c.test.sql',
			'BEGIN',
		].join('\n');

		const parsed: PgTapFileOutput[] = parsePgTapBatchOutput(stdout);
		expect(parsed).toHaveLength(3);
		expect(parsed[0]).toMatchObject({
			file: 'supabase/tests/a.test.sql',
			completed: true,
			tapFailed: false,
		});
		expect(parsed[1]).toMatchObject({
			file: 'supabase/tests/b.test.sql',
			completed: true,
			tapFailed: true,
		});
		expect(parsed[2]).toMatchObject({
			file: 'supabase/tests/c.test.sql',
			completed: false,
			tapFailed: false,
		});
	});
});

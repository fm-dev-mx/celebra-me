import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	ALLOWED_SHELL_COMMANDS,
	runCommandSequencesInParallel,
	PSQL_REQUIRED_MESSAGE,
	REFRESH_PARITY_TABLES,
	assertAppEnvIsLocal,
	assertLocalDbReachable,
	createProdBackup,
	getFirstSuperAdminEmail,
	getLocalSuperAdminPassword,
	requireLocalSuperAdminConfig,
	runCommand,
	sqlLiteral,
} from '../../scripts/db/db-workflow-lib.ts';

jest.mock('node:child_process', () => {
	const actual = jest.requireActual('node:child_process') as typeof import('node:child_process');
	return {
		...actual,
		spawnSync: jest.fn(() => ({ status: 0, stdout: '', stderr: '', error: undefined })),
	};
});

jest.mock('node:fs', () => {
	const actual = jest.requireActual('node:fs');
	return {
		...actual,
		mkdirSync: jest.fn(),
	};
});

const { spawnSync } = jest.requireMock('node:child_process') as {
	spawnSync: jest.Mock;
};

describe('sqlLiteral', () => {
	it('wraps a plain string in single quotes', () => {
		expect(sqlLiteral('hello')).toBe("'hello'");
	});

	it('returns empty quoted string for empty input', () => {
		expect(sqlLiteral('')).toBe("''");
	});

	it('escapes embedded single quotes by doubling them', () => {
		expect(sqlLiteral("it's")).toBe("'it''s'");
		expect(sqlLiteral("a''b")).toBe("'a''''b'");
	});

	it('preserves newlines inside the literal', () => {
		expect(sqlLiteral('line1\nline2')).toBe("'line1\nline2'");
	});

	it('preserves unicode characters', () => {
		expect(sqlLiteral('celebra-me \u00f1')).toBe("'celebra-me \u00f1'");
		expect(sqlLiteral('\u{1F600}')).toBe("'\u{1F600}'");
	});

	it('preserves backslashes', () => {
		expect(sqlLiteral('path\\to\\file')).toBe("'path\\to\\file'");
	});

	it('handles multiple special characters together', () => {
		expect(sqlLiteral("O'Brien\n\u00e9\\x")).toBe("'O''Brien\n\u00e9\\x'");
	});
});

describe('createProdBackup', () => {
	const fakeUrl = 'postgresql://user:pass@db.example.supabase.co:5432/postgres';

	beforeEach(() => {
		spawnSync.mockClear();
	});

	it('uses --data-only (not --schema-only, --use-copy, or --db-url) for data backup', () => {
		createProdBackup(fakeUrl, '/tmp/dump.sql', false);
		expect(spawnSync).toHaveBeenCalledTimes(1);
		const args = spawnSync.mock.calls[0][1] as string[];
		expect(args).toContain('--data-only');
		expect(args).not.toContain('--use-copy');
		expect(args).not.toContain('--schema-only');
		expect(args).not.toContain('--db-url');
	});

	it('passes --schema-only (not --db-url) for schema backup', () => {
		createProdBackup(fakeUrl, '/tmp/dump.sql', true);
		expect(spawnSync).toHaveBeenCalledTimes(1);
		const args = spawnSync.mock.calls[0][1] as string[];
		expect(args).toContain('--schema-only');
		expect(args).not.toContain('--data-only');
		expect(args).not.toContain('--use-copy');
		expect(args).not.toContain('--db-url');
	});

	it('includes --schema public, -f, and --dbname in both modes', () => {
		createProdBackup(fakeUrl, '/tmp/data.sql', false);
		let args = spawnSync.mock.calls[0][1] as string[];
		expect(args).toContain('--schema');
		expect(args).toContain('public');
		expect(args).toContain('-f');
		expect(args).toContain('/tmp/data.sql');
		expect(args).toContain('--dbname');

		spawnSync.mockClear();
		createProdBackup(fakeUrl, '/tmp/schema.sql', true);
		args = spawnSync.mock.calls[0][1] as string[];
		expect(args).toContain('--schema');
		expect(args).toContain('public');
		expect(args).toContain('-f');
		expect(args).toContain('/tmp/schema.sql');
		expect(args).toContain('--dbname');
	});

	it('passes the db-url via --dbname (not --db-url)', () => {
		createProdBackup(fakeUrl, '/tmp/dump.sql', false);
		const args = spawnSync.mock.calls[0][1] as string[];
		expect(args).toContain('--dbname');
		expect(args).toContain(fakeUrl);
		expect(args).not.toContain('--db-url');
	});

	it('fails closed when pg_dump returns non-zero', () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		jest.spyOn(process, 'exit').mockImplementation(((code?: string | number | null) => {
			throw new Error(`process.exit:${code ?? ''}`);
		}) as never);
		spawnSync.mockReturnValueOnce({
			status: 1,
			stdout: '',
			stderr: 'pg_dump: error: connection to server failed',
			error: undefined,
		});
		expect(() => createProdBackup(fakeUrl, '/tmp/dump.sql', false)).toThrow('process.exit:1');
		expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('Command failed'));
		errorSpy.mockRestore();
		jest.restoreAllMocks();
	});
});

describe('assertLocalDbReachable', () => {
	beforeEach(() => {
		spawnSync.mockClear();
	});

	it('fails with an actionable message when psql is missing from PATH', () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		jest.spyOn(process, 'exit').mockImplementation(((code?: string | number | null) => {
			throw new Error(`process.exit:${code ?? ''}`);
		}) as never);
		spawnSync.mockReturnValueOnce({
			status: null,
			stdout: '',
			stderr: 'psql not found',
			error: new Error('spawn psql ENOENT'),
		});

		expect(() => assertLocalDbReachable()).toThrow('process.exit:1');
		expect(errorSpy).toHaveBeenCalledWith(`ERROR: ${PSQL_REQUIRED_MESSAGE}`);
		expect(spawnSync).toHaveBeenCalledTimes(1);
		expect(spawnSync.mock.calls[0][0]).toBe('psql');
		expect(spawnSync.mock.calls[0][1]).toEqual(['--version']);
	});

	it('checks local DB connectivity after psql is available', () => {
		spawnSync
			.mockReturnValueOnce({ status: 0, stdout: 'psql 17.0', stderr: '', error: undefined })
			.mockReturnValueOnce({ status: 0, stdout: '1', stderr: '', error: undefined });

		expect(() => assertLocalDbReachable()).not.toThrow();
		expect(spawnSync).toHaveBeenCalledTimes(2);
		expect(spawnSync.mock.calls[0][1]).toEqual(['--version']);
		expect(spawnSync.mock.calls[1][1]).toContain('--command');
	});
});

describe('local admin bootstrap helpers', () => {
	it('reads the first SUPER_ADMIN_EMAILS entry lowercased and trimmed', () => {
		expect(
			getFirstSuperAdminEmail({
				SUPER_ADMIN_EMAILS: '  Owner@Example.com , second@example.com ',
			}),
		).toBe('owner@example.com');
	});

	it('prefers LOCAL_SUPER_ADMIN_PASSWORD over RSVP_ADMIN_PASSWORD', () => {
		expect(
			getLocalSuperAdminPassword({
				LOCAL_SUPER_ADMIN_PASSWORD: 'local-password',
				RSVP_ADMIN_PASSWORD: 'fallback-password',
			}),
		).toBe('local-password');
	});

	it('falls back to RSVP_ADMIN_PASSWORD when LOCAL_SUPER_ADMIN_PASSWORD is not set', () => {
		expect(getLocalSuperAdminPassword({ RSVP_ADMIN_PASSWORD: 'fallback-password' })).toBe(
			'fallback-password',
		);
	});

	it('fails clearly when the local admin password is missing', () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		jest.spyOn(process, 'exit').mockImplementation(((code?: string | number | null) => {
			throw new Error(`process.exit:${code ?? ''}`);
		}) as never);

		expect(() =>
			requireLocalSuperAdminConfig({ SUPER_ADMIN_EMAILS: 'owner@example.com' }),
		).toThrow('process.exit:1');
		expect(errorSpy).toHaveBeenCalledWith(
			'ERROR: Local admin bootstrap requires LOCAL_SUPER_ADMIN_PASSWORD or RSVP_ADMIN_PASSWORD to be configured.',
		);
	});

	it('rejects a non-local Supabase URL', () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		jest.spyOn(process, 'exit').mockImplementation(((code?: string | number | null) => {
			throw new Error(`process.exit:${code ?? ''}`);
		}) as never);

		expect(() =>
			assertAppEnvIsLocal({
				SUPABASE_URL: 'https://project.supabase.co',
				PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
			}),
		).toThrow('process.exit:1');
		expect(errorSpy).toHaveBeenCalledWith(
			'ERROR: Local DB workflow requires SUPABASE_URL and PUBLIC_SUPABASE_URL to be http://127.0.0.1:54321.',
		);
	});

	it('uses idempotent role upsert SQL in the bootstrap SQL template', () => {
		const sqlPath = resolve(process.cwd(), 'scripts', 'db', 'sql', 'bootstrap-admin.sql');
		const sql = readFileSync(sqlPath, 'utf8');

		expect(sql).toContain('where not exists');
		expect(sql).toContain('on conflict (user_id) do update set role =');
		expect(sql).toContain('update auth.users u');
	});
});

describe('REFRESH_PARITY_TABLES', () => {
	it('does not include invitation_assets because Storage binaries are not copied by DB refresh', () => {
		expect(REFRESH_PARITY_TABLES).not.toContain('invitation_assets');
	});

	it('includes all tables that exist in both production and local', () => {
		expect(REFRESH_PARITY_TABLES).toContain('invitations');
		expect(REFRESH_PARITY_TABLES).toContain('events');
		expect(REFRESH_PARITY_TABLES).toContain('published_invitation_content');
		expect(REFRESH_PARITY_TABLES).toContain('guest_invitations');
		expect(REFRESH_PARITY_TABLES).toContain('invitation_content_drafts');
		expect(REFRESH_PARITY_TABLES).toContain('app_user_roles');
		expect(REFRESH_PARITY_TABLES).toContain('event_memberships');
	});
});

describe('runCommand security & allowlisting', () => {
	beforeEach(() => {
		spawnSync.mockClear();
	});

	it('contains the explicit set of allowed shell commands', () => {
		expect(ALLOWED_SHELL_COMMANDS.has('npx')).toBe(true);
		expect(ALLOWED_SHELL_COMMANDS.has('supabase')).toBe(true);
		expect(ALLOWED_SHELL_COMMANDS.has('pnpm')).toBe(true);
		expect(ALLOWED_SHELL_COMMANDS.has('npm')).toBe(true);
		expect(ALLOWED_SHELL_COMMANDS.has('psql')).toBe(false);
		expect(ALLOWED_SHELL_COMMANDS.has('pg_dump')).toBe(false);
	});

	it('defaults direct binary commands (e.g. psql) to shell: false', () => {
		spawnSync.mockReturnValueOnce({ status: 0, stdout: '1', stderr: '' });
		runCommand('psql', ['--version']);
		expect(spawnSync).toHaveBeenCalledWith(
			'psql',
			['--version'],
			expect.objectContaining({ shell: false }),
		);
	});

	it('routes allowed shell commands safely on win32 via cmd.exe without shell string interpolation', () => {
		const originalPlatform = process.platform;
		Object.defineProperty(process, 'platform', { value: 'win32' });

		try {
			spawnSync.mockReturnValueOnce({ status: 0, stdout: 'ok', stderr: '' });
			runCommand('pnpm', ['test']);
			expect(spawnSync).toHaveBeenCalledWith(
				'cmd.exe',
				['/d', '/s', '/c', 'pnpm', 'test'],
				expect.objectContaining({ shell: false }),
			);
		} finally {
			Object.defineProperty(process, 'platform', { value: originalPlatform });
		}
	});

	it('redacts sensitive tokens in command failure error output', () => {
		const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
		jest.spyOn(process, 'exit').mockImplementation(((code?: string | number | null) => {
			throw new Error(`process.exit:${code ?? ''}`);
		}) as never);

		const secret = 'postgresql://user:supersecretpass@127.0.0.1:5432/db';
		spawnSync.mockReturnValueOnce({
			status: 1,
			stdout: '',
			stderr: `Connection failed to ${secret}`,
		});

		expect(() => runCommand('psql', ['--dbname', secret], { redact: [secret] })).toThrow(
			'process.exit:1',
		);

		expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('<redacted>'));
		expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('supersecretpass'));

		errorSpy.mockRestore();
		jest.restoreAllMocks();
	});
});

describe('runCommandSequencesInParallel', () => {
	it('runs independent sequences at the same time', () => {
		const started = Date.now();
		const delay = 'Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250)';
		const results = runCommandSequencesInParallel([
			[{ command: process.execPath, args: ['-e', delay] }],
			[{ command: process.execPath, args: ['-e', delay] }],
		]);
		expect(results[0]?.[0]?.status).toBe(0);
		expect(results[1]?.[0]?.status).toBe(0);
		expect(Date.now() - started).toBeLessThan(5000);
	});
});

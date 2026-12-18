import {
	QA_HOST_LOGIN_ENV_KEY,
	QA_HOST_PASSWORD_ENV_KEY,
	buildOwnerSwapSql,
	parseQaHostArgs,
	resolveQaHostLoginAlias,
	runQaHost,
	setHostPassword,
	type QaHostDeps,
} from '../../scripts/qa/prueba-celebra-preview-host.ts';

const HOST_ID = '6a1f0c2e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
const PASSWORD = 'generated-password-value';
// Literals kept in tests only: the QA marker and definition must keep them.
const QA_SLUG = 'prueba-celebra';
const QA_ALIAS = 'prueba_celebra';

function makeDeps(overrides: Partial<QaHostDeps> = {}) {
	const sqlCalls: string[] = [];
	const logs: string[] = [];
	const envWrites: Record<string, string>[] = [];
	const passwords: string[] = [];
	const deps: QaHostDeps = {
		env: {},
		isInteractive: true,
		readLine: async () => 'YES',
		log: (line) => logs.push(line),
		resolveDbUrl: () => 'postgresql://preview.example/db',
		resolveSupabaseUrl: () => 'https://preview.supabase.example',
		resolveServiceRoleKey: () => 'service-role',
		runSql: (_url, sql) => {
			sqlCalls.push(sql);
			if (sql.includes('select count(*)')) return { status: 0, stdout: '1\n', stderr: '' };
			return { status: 0, stdout: '', stderr: '' };
		},
		ensureHost: async () => ({
			action: 'OWNER_CREATE_PLANNED',
			ownerUserId: HOST_ID,
			hostEmail: `${QA_ALIAS}@clientes.celebra.invalid`,
		}),
		setPassword: async (input) => {
			passwords.push(input.password);
		},
		generatePassword: () => PASSWORD,
		writeEnvFile: (entries) => envWrites.push(entries),
		...overrides,
	};
	return { deps, sqlCalls, logs, envWrites, passwords };
}

describe('prueba-celebra Preview host', () => {
	it('reads the managed host alias from the QA definition', () => {
		expect(resolveQaHostLoginAlias()).toBe(QA_ALIAS);
	});

	it('takes exactly one mode', () => {
		expect(parseQaHostArgs(['--', '--dry-run'])).toBe('dry-run');
		expect(parseQaHostArgs(['--apply'])).toBe('apply');
		expect(() => parseQaHostArgs([])).toThrow();
		expect(() => parseQaHostArgs(['--dry-run', '--apply'])).toThrow();
		expect(() => parseQaHostArgs(['--apply', '--target', 'production'])).toThrow();
	});

	it('scopes every owner swap statement to the QA slug', () => {
		const sql = buildOwnerSwapSql(QA_SLUG, HOST_ID);
		const statements = sql.split('\n').filter((line) => /^(update|insert)/.test(line));
		expect(statements).toHaveLength(4);
		for (const statement of statements) expect(statement).toContain(`'${QA_SLUG}'`);
		expect(sql.startsWith('begin;')).toBe(true);
		expect(sql.endsWith('commit;')).toBe(true);
		expect(() => buildOwnerSwapSql(QA_SLUG, 'not-a-uuid')).toThrow();
	});

	it('writes nothing on dry-run', async () => {
		const { deps, sqlCalls, envWrites, passwords } = makeDeps();
		await runQaHost(['--dry-run'], deps);
		expect(sqlCalls).toHaveLength(1);
		expect(envWrites).toHaveLength(0);
		expect(passwords).toHaveLength(0);
	});

	it('moves the owner, sets the password and stores it without logging it', async () => {
		const { deps, sqlCalls, logs, envWrites, passwords } = makeDeps();
		await runQaHost(['--apply'], deps);
		expect(sqlCalls.some((sql) => sql.includes('update public.events set owner_user_id'))).toBe(
			true,
		);
		expect(passwords).toEqual([PASSWORD]);
		expect(envWrites).toEqual([
			{ [QA_HOST_LOGIN_ENV_KEY]: QA_ALIAS, [QA_HOST_PASSWORD_ENV_KEY]: PASSWORD },
		]);
		expect(logs.join('\n')).not.toContain(PASSWORD);
	});

	it('leaves the account usable: the new password is not a temporary one', async () => {
		const fetchMock = jest.fn<Promise<{ ok: boolean }>, [string, RequestInit]>(async () => ({
			ok: true,
		}));
		const original = globalThis.fetch;
		globalThis.fetch = fetchMock as unknown as typeof fetch;
		try {
			await setHostPassword({
				supabaseUrl: 'https://preview.supabase.example/',
				serviceRoleKey: 'service-role',
				userId: HOST_ID,
				password: PASSWORD,
			});
		} finally {
			globalThis.fetch = original;
		}
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe(`https://preview.supabase.example/auth/v1/admin/users/${HOST_ID}`);
		expect(JSON.parse(String(init.body))).toEqual({
			password: PASSWORD,
			app_metadata: { must_change_password: false, temp_password_expires_at: null },
		});
	});

	it('stops before any write when the confirmation is refused', async () => {
		const { deps, sqlCalls, envWrites } = makeDeps({ readLine: async () => 'no' });
		await expect(runQaHost(['--apply'], deps)).rejects.toThrow();
		expect(sqlCalls).toHaveLength(1);
		expect(envWrites).toHaveLength(0);
	});

	it('keeps the password out of the env file when the swap fails', async () => {
		const { deps, envWrites, passwords } = makeDeps({
			runSql: (_url, sql) =>
				sql.includes('select count(*)')
					? { status: 0, stdout: '1\n', stderr: '' }
					: { status: 1, stdout: '', stderr: 'boom' },
		});
		await expect(runQaHost(['--apply'], deps)).rejects.toThrow('QA_HOST_SWAP_FAILED');
		expect(passwords).toHaveLength(0);
		expect(envWrites).toHaveLength(0);
	});
});

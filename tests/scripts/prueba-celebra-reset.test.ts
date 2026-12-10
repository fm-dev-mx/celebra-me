import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lintProductionPatchSql } from '../../scripts/db/sql-safety.ts';
import { LOCAL_DB_URL } from '../../scripts/db/db-target-config.ts';
import {
	readLineInChild,
	runReset,
	type ResetDeps,
} from '../../scripts/qa/prueba-celebra-reset.ts';
import {
	QA_PRODUCTION_PATCHES,
	QA_SEED_GUESTS,
	buildResetPlan,
	parseResetArgs,
	planSql,
	renderProductionPatch,
	upsertEnvKeys,
} from '../../scripts/qa/prueba-celebra-reset-plan.ts';

const INVITE_ID = '3f2b8a54-1c0e-4c35-9a3b-5d7f0c1e2a10';

function makeDeps(overrides: Partial<ResetDeps> = {}) {
	const sqlCalls: string[] = [];
	const logs: string[] = [];
	const envWrites: Record<string, string>[] = [];
	const spawned: string[] = [];
	const deps: ResetDeps = {
		env: {},
		isInteractive: false,
		readLine: async () => '',
		log: (line) => logs.push(line),
		resolveDbUrl: () => LOCAL_DB_URL,
		runSql: (_url, sql) => {
			sqlCalls.push(sql);
			if (sql.includes('select count(*)')) return { status: 0, stdout: '1\n', stderr: '' };
			if (sql.includes('select g.invite_id'))
				return { status: 0, stdout: `${INVITE_ID}\n`, stderr: '' };
			return { status: 0, stdout: '', stderr: '' };
		},
		spawnProdApply: (file) => {
			spawned.push(file);
			return 0;
		},
		writeEnvFile: (entries) => envWrites.push(entries),
		...overrides,
	};
	return { deps, sqlCalls, logs, envWrites, spawned };
}

describe('prueba-celebra reset: arguments and slug scope', () => {
	it('rejects any slug other than prueba-celebra', () => {
		expect(() =>
			parseResetArgs(['--target', 'local', '--dry-run', '--slug', 'maripau-charles']),
		).toThrow('QA_RESET_USAGE');
		expect(() =>
			buildResetPlan({ slug: 'maripau-charles', target: 'local', mode: 'dry-run' }),
		).toThrow('QA_RESET_USAGE');
	});

	it('requires exactly one of --dry-run or --apply and a known target', () => {
		expect(() => parseResetArgs(['--target', 'local'])).toThrow('exactly one');
		expect(() => parseResetArgs(['--target', 'local', '--dry-run', '--apply'])).toThrow(
			'exactly one',
		);
		expect(() => parseResetArgs(['--target', 'staging', '--dry-run'])).toThrow('--target');
		expect(parseResetArgs(['--', '--target', 'preview', '--apply'])).toMatchObject({
			target: 'preview',
			mode: 'apply',
			slug: 'prueba-celebra',
		});
	});

	it('scopes every statement by the QA slug and seeds the four guests', () => {
		const plan = buildResetPlan({ slug: 'prueba-celebra', target: 'local', mode: 'dry-run' });
		expect(QA_SEED_GUESTS.map((guest) => guest.seats)).toEqual([1, 4, 2, 3]);
		for (const statement of plan.statements) {
			expect(statement.sql).toContain("'prueba-celebra'");
			if (statement.verb !== 'insert') expect(statement.sql).toMatch(/\bwhere\b/);
			if (statement.verb === 'insert') expect(statement.sql).toMatch(/not exists/);
		}
		const order = plan.statements.map((statement) => statement.verb);
		expect(order.indexOf('delete')).toBeGreaterThan(order.lastIndexOf('update'));
		expect(order.lastIndexOf('delete')).toBeLessThan(order.indexOf('insert'));
	});
});

describe('prueba-celebra reset: dry-run writes nothing', () => {
	it.each(['local', 'preview', 'production', 'disposable-test'] as const)(
		'%s dry-run touches no database, spawn or env file',
		async (target) => {
			const { deps, sqlCalls, envWrites, spawned, logs } = makeDeps();
			await runReset(['--target', target, '--dry-run'], deps);
			expect(sqlCalls).toHaveLength(0);
			expect(envWrites).toHaveLength(0);
			expect(spawned).toHaveLength(0);
			expect(logs.join('\n')).toContain('nothing was written');
		},
	);
});

describe('prueba-celebra reset: production never writes directly', () => {
	it('fails without a TTY and writes nothing', async () => {
		const { deps, sqlCalls, spawned } = makeDeps({ isInteractive: false });
		await expect(runReset(['--target', 'production', '--apply'], deps)).rejects.toThrow(
			'QA_RESET_PRODUCTION_TTY_REQUIRED',
		);
		expect(sqlCalls).toHaveLength(0);
		expect(spawned).toHaveLength(0);
	});

	it('fails when the typed confirmation does not match', async () => {
		const { deps, spawned } = makeDeps({ isInteractive: true, readLine: async () => 'yes' });
		await expect(runReset(['--target', 'production', '--apply'], deps)).rejects.toThrow(
			'QA_RESET_CANCELLED',
		);
		expect(spawned).toHaveLength(0);
	});

	it('refuses a leftover Preview task scope before anything runs', async () => {
		const { deps, spawned } = makeDeps({
			isInteractive: true,
			env: { CELEBRA_TASK_SCOPE: 'preview:prueba-celebra:qa-reset' },
			readLine: async () => 'RESET PRODUCTION prueba-celebra',
		});
		await expect(runReset(['--target', 'production', '--apply'], deps)).rejects.toThrow();
		expect(spawned).toHaveLength(0);
	});

	it('spawns the three patches in order and stops at the first failure', async () => {
		const ok = makeDeps({
			isInteractive: true,
			readLine: async () => 'RESET PRODUCTION prueba-celebra',
		});
		await runReset(['--target', 'production', '--apply'], ok.deps);
		expect(ok.spawned).toEqual(QA_PRODUCTION_PATCHES.map((patch) => patch.file));
		expect(ok.sqlCalls).toHaveLength(0);
		expect(ok.envWrites).toHaveLength(0);

		const failing = makeDeps({
			isInteractive: true,
			readLine: async () => 'RESET PRODUCTION prueba-celebra',
			spawnProdApply: (file) => {
				failing.spawned.push(file);
				return 1;
			},
		});
		await expect(runReset(['--target', 'production', '--apply'], failing.deps)).rejects.toThrow(
			'QA_RESET_PATCH_FAILED',
		);
		expect(failing.spawned).toHaveLength(1);
		await expect(
			runReset(['--target', 'production', '--apply'], {
				...failing.deps,
				spawnProdApply: () => 1,
			}),
		).rejects.toThrow('re-run the whole reset to converge');
	});
});

describe('prueba-celebra reset: seed is idempotent', () => {
	it('applying the plan twice sends the same statements and keeps the stored invite id', async () => {
		const first = makeDeps();
		const second = makeDeps();
		await runReset(['--target', 'local', '--apply'], first.deps);
		await runReset(['--target', 'local', '--apply'], second.deps);

		const strip = (calls: string[]) =>
			calls.map((sql) =>
				sql.replace(
					/door_access_token_hash = '[0-9a-f]{64}'/,
					'door_access_token_hash = <hash>',
				),
			);
		expect(strip(first.sqlCalls)).toEqual(strip(second.sqlCalls));
		// Non-preview targets never touch .env.e2e.local.
		expect(first.envWrites).toHaveLength(0);
		expect(second.envWrites).toHaveLength(0);
		const reset = first.sqlCalls.find((sql) => sql.startsWith('begin;'))!;
		expect(reset).toContain('door_access_token_hash');
		// Seed guests are updated in place (invite_id untouched) and only inserted when missing.
		expect(reset).not.toMatch(/invite_id\s*=/);
		expect(first.logs.join('\n')).toContain('untouched');
	});

	it('does nothing when the event is missing', async () => {
		const { deps, sqlCalls } = makeDeps({
			runSql: (_url, sql) => {
				sqlCalls.push(sql);
				return { status: 0, stdout: '0\n', stderr: '' };
			},
		});
		await expect(runReset(['--target', 'local', '--apply'], deps)).rejects.toThrow(
			'QA_RESET_EVENT_MISSING',
		);
		expect(sqlCalls).toHaveLength(1);
	});
});

describe('prueba-celebra reset: production patches', () => {
	it.each(QA_PRODUCTION_PATCHES)(
		'$file lints clean and matches the plan builder',
		({ verb, file }) => {
			const sql = readFileSync(join(process.cwd(), file), 'utf8');
			expect(lintProductionPatchSql(sql)).toMatchObject({ ok: true, errors: [] });
			expect(sql).toBe(renderProductionPatch(verb));
			expect(sql).not.toContain('door_access_token_hash');
			expect(sql).not.toMatch(
				/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
			);
		},
	);

	it('the Production plan never carries a door token statement', () => {
		const plan = buildResetPlan({
			slug: 'prueba-celebra',
			target: 'production',
			mode: 'apply',
			doorTokenHash: 'a'.repeat(64),
		});
		expect(planSql(plan)).not.toContain('door_access_token_hash');
		expect(plan.doorToken).toBe('untouched');
	});
});

describe('upsertEnvKeys', () => {
	it('replaces only the named keys and appends missing ones', () => {
		const next = upsertEnvKeys('A=1\nPLAYWRIGHT_QA_DOOR_TOKEN=old\nB=2\n', {
			PLAYWRIGHT_QA_DOOR_TOKEN: 'new',
			PLAYWRIGHT_QA_GUEST_INVITE_ID: 'id',
		});
		expect(next).toBe(
			'A=1\nPLAYWRIGHT_QA_DOOR_TOKEN=new\nB=2\nPLAYWRIGHT_QA_GUEST_INVITE_ID=id\n',
		);
		expect(upsertEnvKeys('', { K: 'v' })).toBe('K=v\n');
	});
});

describe('prueba-celebra reset: confirmation prompt', () => {
	it('reads the phrase in a child that inherits only stdin, so this process never reads it', () => {
		const calls: { args: readonly string[]; stdio: unknown }[] = [];
		const answer = readLineInChild('Type it: ', (_command, args, options) => {
			calls.push({ args, stdio: options.stdio });
			return { status: 0, stdout: 'RESET PRODUCTION prueba-celebra' };
		});
		expect(answer).toBe('RESET PRODUCTION prueba-celebra');
		expect(calls).toHaveLength(1);
		expect(calls[0].args[0]).toBe('-e');
		expect(calls[0].args[2]).toBe('Type it: ');
		expect(calls[0].stdio).toEqual(['inherit', 'pipe', 'inherit']);
	});

	it('cancels when the prompt child does not exit cleanly', () => {
		expect(() => readLineInChild('Type it: ', () => ({ status: null, stdout: '' }))).toThrow(
			'QA_RESET_CANCELLED',
		);
	});
});

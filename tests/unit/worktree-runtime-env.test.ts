/**
 * Unit tests for worktree lane detection and Preview/Local runtime env bootstrap.
 * Does not touch real credentials or mutate worktrees.
 */

import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	assertRuntimeSupabaseIdentity,
	bootstrapCelebraRuntimeEnv,
	classifySupabaseUrl,
	parseDeployEnvironment,
	PREVIEW_PROJECT_REF,
	PRODUCTION_PROJECT_REF,
	resolveRuntimeTarget,
} from '../../scripts/shared/celebra-runtime-env';
import {
	checkLaneWorkPolicy,
	detectWorktreeLane,
	getWorktreeDevServerPort,
	listExpectedLanePaths,
	RETIRED_LANE_SEGMENTS,
	WORKTREE_DEV_SERVER_PORTS,
	WORKTREE_LANES,
} from '../../scripts/shared/worktree-lane';

describe('worktree lane detection', () => {
	const laneSegments = ['f11-preview', 'f12-release', 'prod-release'] as const;
	const retiredSegments = [
		'f05-plataforma',
		'f06-landing',
		'f07-invitaciones',
		'f08-demos',
		'f09-docs',
		'f10-libre',
		'f13-prod-release',
		'agente-claude',
		'agente-codex',
		'agente-gemini',
	] as const;

	it('recognizes Integration and the fixed lanes', () => {
		expect(detectWorktreeLane('/mock/celebra-me').id).toBe('integration');
		for (const segment of laneSegments) {
			expect(detectWorktreeLane(`/mock/celebra-me-worktrees/${segment}`).id).toBe(segment);
		}
	});

	it('detects lanes from Unix-style checkout roots as well', () => {
		expect(detectWorktreeLane('/home/dev/celebra-me').id).toBe('integration');
		expect(detectWorktreeLane('/home/dev/celebra-me-worktrees/f12-release').id).toBe(
			'f12-release',
		);
		expect(detectWorktreeLane('/home/dev/celebra-me-worktrees/f11-preview').id).toBe(
			'f11-preview',
		);
	});

	it('does not recognize paths outside the canonical external layout', () => {
		expect(detectWorktreeLane('/mock/celebra-me/.worktrees/f11-preview').id).toBe('unknown');
		expect(detectWorktreeLane('/mock/celebra-me/.claude/worktrees/task-1a2b').id).toBe(
			'unknown',
		);
		expect(detectWorktreeLane('/mock/celebra-me-worktrees/f11-preview2').id).toBe('unknown');
		// Folders the board config does not list are not lanes.
		expect(detectWorktreeLane('/mock/celebra-me-worktrees/f13-suelto').id).toBe('unknown');
		expect(detectWorktreeLane('/mock/celebra-me-worktrees/dev-local').id).toBe('unknown');
	});

	it('treats the retired lanes as unknown but keeps them listed', () => {
		for (const segment of retiredSegments) {
			expect(detectWorktreeLane(`/mock/celebra-me-worktrees/${segment}`).id).toBe('unknown');
		}
		expect(RETIRED_LANE_SEGMENTS).toEqual(retiredSegments);
	});

	it('recognizes task lanes and review lanes under an agent folder', () => {
		const task = detectWorktreeLane('/mock/celebra-me-worktrees/claude/T1554-vista-mapa');
		expect(task.id).toBe('claude/T1554-vista-mapa');
		expect(task.key).toBeNull();
		expect(task.runtimeDefault).toBe('local');
		expect(detectWorktreeLane('/mock/celebra-me-worktrees/codex/revision-T1554').id).toBe(
			'codex/revision-T1554',
		);
		expect(
			detectWorktreeLane('/home/dev/celebra-me-worktrees/gemini/T7-x/src/components').id,
		).toBe('gemini/T7-x');
		expect(
			detectWorktreeLane(
				'D:\\code\\celebra-me-worktrees\\claude\\T12-a',
				'D:\\code\\celebra-me',
			).id,
		).toBe('claude/T12-a');
	});

	it('refuses task-lane lookalikes', () => {
		for (const path of [
			'/mock/celebra-me-worktrees/claude',
			'/mock/celebra-me-worktrees/claude/T12',
			'/mock/celebra-me-worktrees/claude/12-x',
			'/mock/celebra-me-worktrees/claude/revision-12',
			'/mock/celebra-me-worktrees/claude/revision-T12-x',
			'/mock/celebra-me-worktrees/otro/T12-x',
			'/mock/celebra-me-worktrees/claude/sueltos/T12-x',
			'/mock/celebra-me/claude/T12-x',
		]) {
			expect(detectWorktreeLane(path).id).toBe('unknown');
		}
	});

	it('does not treat a linked worktree named like the repository as Integration', () => {
		const parent = mkdtempSync(join(tmpdir(), 'linked-worktree-'));
		try {
			const checkout = join(parent, 'celebra-me');
			mkdirSync(checkout);
			expect(detectWorktreeLane(checkout).id).toBe('integration');
			writeFileSync(join(checkout, '.git'), 'gitdir: /elsewhere/.git/worktrees/x\n');
			expect(detectWorktreeLane(checkout).id).toBe('unknown');
		} finally {
			rmSync(parent, { recursive: true, force: true });
		}
	});

	it('detects lanes from subdirectories of a lane checkout', () => {
		expect(detectWorktreeLane('/mock/celebra-me-worktrees/f12-release/src').id).toBe(
			'f12-release',
		);
	});

	it('lists expected lane paths, keys and runtimes under the repository root', () => {
		const lanes = listExpectedLanePaths('/mock/celebra-me');
		expect(lanes.map((lane) => lane.id)).toEqual(['integration', ...laneSegments]);
		expect(lanes.map((lane) => lane.key)).toEqual([5, 11, 12, null]);
		expect(
			lanes.filter((lane) => lane.runtimeDefault === 'preview').map((lane) => lane.id),
		).toEqual(['f11-preview', 'f12-release', 'prod-release']);
	});

	it('takes each lane port from .agent/carriles.json', () => {
		expect(getWorktreeDevServerPort('integration')).toBe(4321);
		expect(getWorktreeDevServerPort('f11-preview')).toBe(4331);
		expect(getWorktreeDevServerPort('f12-release')).toBe(4332);
		expect(getWorktreeDevServerPort('prod-release')).toBe(4336);
		expect(getWorktreeDevServerPort('f06-landing')).toBe(4399);
		expect(getWorktreeDevServerPort('unknown')).toBe(4399);
	});

	it('derives the port of a task or review lane from the task number', () => {
		expect(getWorktreeDevServerPort('claude/T1554-vista-mapa')).toBe(4954);
		expect(getWorktreeDevServerPort('codex/T7-x')).toBe(4407);
		expect(getWorktreeDevServerPort('codex/T1000-x')).toBe(4400);
		expect(getWorktreeDevServerPort('gemini/revision-T1554')).toBe(5954);
		const ports = listExpectedLanePaths('/mock/celebra-me').map((lane) => lane.port);
		for (const port of [4954, 4407, 5954]) expect(ports).not.toContain(port);
	});

	it('never lets two fixed lanes share a port', () => {
		const ports = listExpectedLanePaths('/mock/celebra-me').map((lane) => lane.port);
		expect(ports).toHaveLength(4);
		expect(new Set(ports).size).toBe(ports.length);
		expect(ports).not.toContain(WORKTREE_DEV_SERVER_PORTS.unknown);
	});

	it('derives every non-Integration lane from .agent/carriles.json', () => {
		const config = JSON.parse(
			readFileSync(join(process.cwd(), '.agent', 'carriles.json'), 'utf8'),
		) as {
			carriles: Array<{
				id: string;
				carpeta: string;
				puerto: number;
				tecla?: number;
				nombre: string;
				entorno: string;
			}>;
			carrilesRetirados: string[];
		};
		expect(WORKTREE_LANES[0].id).toBe('integration');
		expect(
			WORKTREE_LANES.slice(1).map((lane) => [
				lane.id,
				lane.segment,
				lane.port,
				lane.key,
				lane.displayName,
				lane.runtimeDefault,
			]),
		).toEqual(
			config.carriles.map((lane) => [
				lane.id,
				lane.carpeta.split('/').pop(),
				lane.puerto,
				lane.tecla ?? null,
				lane.nombre,
				lane.entorno,
			]),
		);
		expect(RETIRED_LANE_SEGMENTS).toEqual(config.carrilesRetirados);
	});
});

describe('lane work policy', () => {
	const lane = (path: string) => detectWorktreeLane(path);

	it('refuses the unknown lane and names every keyed lane', () => {
		const message = checkLaneWorkPolicy({
			lane: lane('/mock/celebra-me/.claude/worktrees/x'),
			branch: 'feat/x',
		});
		expect(message).toContain('lane: unknown');
		expect(message).toContain('f11-preview (Win + F11)');
		expect(message).toContain('f12-release (Win + F12)');
		expect(message).toContain('prod-release');
		expect(message).toContain('<agent>/T<n>-<slug>');
		expect(message).toContain('<agent>/revision-T<n>');
		expect(message).not.toContain('f06-landing');
		expect(message).not.toContain('Win + Fnull');
	});

	it('allows Integration sessions on develop and only merge commits on develop', () => {
		const integration = lane('/mock/celebra-me');
		expect(checkLaneWorkPolicy({ lane: integration, branch: 'develop' })).toBeNull();
		expect(
			checkLaneWorkPolicy({ lane: integration, branch: 'feat/x', merging: true }),
		).toContain('only takes commits on develop');
		expect(
			checkLaneWorkPolicy({ lane: integration, branch: 'develop', operation: 'commit' }),
		).toContain('direct task commits are forbidden');
		expect(
			checkLaneWorkPolicy({
				lane: integration,
				branch: 'develop',
				operation: 'commit',
				merging: true,
			}),
		).toBeNull();
		expect(checkLaneWorkPolicy({ lane: integration, branch: 'feat/x' })).toContain(
			'only takes commits on develop (current: feat/x)',
		);
		expect(checkLaneWorkPolicy({ lane: integration, branch: null })).toContain('detached HEAD');
	});

	it('allows any branch in a fixed lane', () => {
		const docs = lane('/mock/celebra-me-worktrees/f11-preview');
		expect(checkLaneWorkPolicy({ lane: docs, branch: 'chore/x' })).toBeNull();
	});

	it('lets a task lane commit on a task branch but never on develop', () => {
		const agent = lane('/mock/celebra-me-worktrees/gemini/T618-x');
		expect(agent.id).toBe('gemini/T618-x');
		expect(agent.key).toBeNull();
		expect(
			checkLaneWorkPolicy({ lane: agent, branch: 'gemini/t618', operation: 'commit' }),
		).toBeNull();
		expect(
			checkLaneWorkPolicy({ lane: agent, branch: 'develop', operation: 'commit' }),
		).toContain('Direct task commits on develop are forbidden');
	});

	it('lets a fixed lane start on develop but never commit there, even while merging', () => {
		const docs = lane('/mock/celebra-me-worktrees/f12-release');
		expect(checkLaneWorkPolicy({ lane: docs, branch: 'develop' })).toBeNull();
		for (const merging of [false, true]) {
			expect(
				checkLaneWorkPolicy({
					lane: docs,
					branch: 'develop',
					operation: 'commit',
					merging,
				}),
			).toContain('Direct task commits on develop are forbidden');
		}
		expect(
			checkLaneWorkPolicy({ lane: docs, branch: 'chore/x', operation: 'commit' }),
		).toBeNull();
	});
});

describe('celebra runtime env bootstrap', () => {
	const originalEnv = { ...process.env };
	let tempRoot = '';

	beforeEach(() => {
		process.env = { ...originalEnv, NODE_ENV: 'development' };
		delete process.env.CELEBRA_DEPLOY_ENV;
		delete process.env.CELEBRA_RUNTIME_TARGET;
		delete process.env.SUPABASE_URL;
		delete process.env.PUBLIC_SUPABASE_URL;
		delete process.env.SUPABASE_ANON_KEY;
		delete process.env.PUBLIC_SUPABASE_ANON_KEY;
		delete process.env.SUPABASE_SERVICE_ROLE_KEY;
		tempRoot = mkdtempSync(join(tmpdir(), 'celebra-env-'));
	});

	afterEach(() => {
		process.env = { ...originalEnv };
		if (tempRoot) rmSync(tempRoot, { recursive: true, force: true });
	});

	function writeLane(segment: string | null) {
		const cwd = segment
			? join(tempRoot, 'celebra-me-worktrees', segment)
			: join(tempRoot, 'celebra-me');
		mkdirSync(cwd, { recursive: true });
		return cwd;
	}

	it('classifies Local, Preview, and Production Supabase URLs', () => {
		expect(classifySupabaseUrl('http://127.0.0.1:54321')).toBe('local');
		expect(classifySupabaseUrl(`https://${PREVIEW_PROJECT_REF}.supabase.co`)).toBe('preview');
		expect(classifySupabaseUrl(`https://${PRODUCTION_PROJECT_REF}.supabase.co`)).toBe(
			'production',
		);
	});

	it('resolves Preview runtime from the f11-preview worktree without a deploy identity', () => {
		const cwd = writeLane('f11-preview');
		expect(resolveRuntimeTarget({ cwd }).target).toBe('preview');
	});

	it('parses CELEBRA_DEPLOY_ENV exactly, like the runtime deploy identity', () => {
		expect(parseDeployEnvironment(undefined)).toBeNull();
		expect(parseDeployEnvironment('')).toBeNull();
		expect(parseDeployEnvironment('production')).toBe('production');
		expect(parseDeployEnvironment('preview')).toBe('preview');
		for (const invalid of ['Production', ' preview', 'PREVIEW', 'staging', ' ']) {
			expect(() => parseDeployEnvironment(invalid)).toThrow(/must be exactly/);
		}
		expect(() =>
			resolveRuntimeTarget({
				cwd: writeLane('claude/T12-x'),
				env: { CELEBRA_DEPLOY_ENV: 'Production' },
			}),
		).toThrow(/must be exactly/);
	});

	it('rejects mixed Local/Preview public and server URLs', () => {
		expect(() =>
			assertRuntimeSupabaseIdentity(
				{
					SUPABASE_URL: 'http://127.0.0.1:54321',
					PUBLIC_SUPABASE_URL: `https://${PREVIEW_PROJECT_REF}.supabase.co`,
				},
				'local',
			),
		).toThrow(/same project/);
	});

	it('rejects Production credentials for Preview runtime', () => {
		expect(() =>
			assertRuntimeSupabaseIdentity(
				{
					SUPABASE_URL: `https://${PRODUCTION_PROJECT_REF}.supabase.co`,
					PUBLIC_SUPABASE_URL: `https://${PRODUCTION_PROJECT_REF}.supabase.co`,
					SUPABASE_ANON_KEY: 'x',
					PUBLIC_SUPABASE_ANON_KEY: 'x',
					SUPABASE_SERVICE_ROLE_KEY: 'x',
				},
				'preview',
			),
		).toThrow(/Production/);
	});

	it.each(['f11-preview', 'f12-release', 'prod-release'])(
		'bootstraps %s from .env.preview.local',
		(segment) => {
			const cwd = writeLane(segment);
			writeFileSync(
				join(cwd, '.env.local'),
				[
					'NODE_ENV=development',
					'SUPABASE_URL=http://127.0.0.1:54321',
					'PUBLIC_SUPABASE_URL=http://127.0.0.1:54321',
				].join('\n'),
			);
			writeFileSync(
				join(cwd, '.env.preview.local'),
				[
					`SUPABASE_URL=https://${PREVIEW_PROJECT_REF}.supabase.co`,
					`PUBLIC_SUPABASE_URL=https://${PREVIEW_PROJECT_REF}.supabase.co`,
					'SUPABASE_ANON_KEY=preview-anon',
					'PUBLIC_SUPABASE_ANON_KEY=preview-anon',
					'SUPABASE_SERVICE_ROLE_KEY=preview-service',
				].join('\n'),
			);

			const result = bootstrapCelebraRuntimeEnv({ cwd, validate: true });
			expect(result.target).toBe('preview');
			expect(process.env.CELEBRA_RUNTIME_TARGET).toBe('preview');
			expect(classifySupabaseUrl(process.env.SUPABASE_URL)).toBe('preview');
			expect(classifySupabaseUrl(process.env.PUBLIC_SUPABASE_URL)).toBe('preview');
		},
	);

	it.each(['f11-preview', 'f12-release'])(
		'fails closed when %s lacks .env.preview.local',
		(segment) => {
			const cwd = writeLane(segment);
			writeFileSync(
				join(cwd, '.env.local'),
				[
					'NODE_ENV=development',
					'SUPABASE_URL=http://127.0.0.1:54321',
					'PUBLIC_SUPABASE_URL=http://127.0.0.1:54321',
				].join('\n'),
			);
			expect(() => bootstrapCelebraRuntimeEnv({ cwd, validate: true })).toThrow(
				/\.env\.preview\.local/,
			);
		},
	);
});

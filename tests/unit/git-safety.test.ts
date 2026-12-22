import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cleanupFixture, createLaneFixture, initGitRepo } from '../helpers/git-fixture';
import { runCommand, sanitizeEnv } from '../helpers/run-command';

const ROOT = process.cwd();
const SCRIPT_PATH = path.join(ROOT, 'scripts', 'agent', 'git-safety.mjs');

const DEFAULT_SESSION = 'test-session';

/** `start` and `finish` need a session id, so the default one comes from the environment. */
function runGitSafety(repoRoot: string, args: string[], session: string | null = DEFAULT_SESSION) {
	return runCommand(process.execPath, [SCRIPT_PATH, ...args], {
		cwd: ROOT,
		allowFailure: true,
		env: sanitizeEnv({
			CELEBRA_GIT_SAFETY_ROOT: repoRoot,
			...(session ? { CELEBRA_GIT_SAFETY_SESSION: session } : {}),
		}),
	});
}

const laneParents: string[] = [];

afterAll(() => {
	for (const parent of laneParents) cleanupFixture(parent);
});

function newParent(prefix: string) {
	const parent = mkdtempSync(path.join(tmpdir(), prefix));
	laneParents.push(parent);
	return parent;
}

/** Linked worktree at a canonical lane path, so the lane guard lets `start` run. */
function createRepo(segment = 'claude/T12-slug') {
	return createLaneFixture(newParent('git-safety-'), segment, 'Git Safety Tester');
}

function baselinePath(repoRoot: string) {
	return path.join(repoRoot, '.agent', 'tmp', `git-safety-baseline.${DEFAULT_SESSION}.json`);
}

describe('git-safety session requirement', () => {
	it.each(['start', 'finish'])('%s refuses to run without a session id', (command) => {
		const repoRoot = createRepo();
		try {
			const result = runGitSafety(repoRoot, [command], null);
			expect(result.status).toBe(1);
			expect(`${result.stdout}\n${result.stderr}`).toContain(
				`${command} needs a session id: pass --session=`,
			);
			expect(existsSync(path.join(repoRoot, '.agent', 'tmp'))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});
});

describe('git-safety start/finish lifecycle', () => {
	it('starts a clean session and finishes unchanged protected state', () => {
		const repoRoot = createRepo();
		try {
			const start = runGitSafety(repoRoot, ['start']);
			expect(start.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			const baseline = JSON.parse(readFileSync(baselinePath(repoRoot), 'utf8'));
			expect(baseline.version).toBe(3);
			expect(baseline.head).toMatch(/^[0-9a-f]{40}$/);
			expect(baseline.branch).toBeTruthy();
			expect(typeof baseline.indexFingerprint).toBe('string');
			expect(Array.isArray(baseline.indexEntries)).toBe(true);

			writeFileSync(path.join(repoRoot, 'work.txt'), 'edit\n', 'utf8');
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('replaces an existing baseline only when nothing drifted', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);

			writeFileSync(path.join(repoRoot, 'drift.txt'), 'd\n', 'utf8');
			runCommand('git', ['add', 'drift.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			const before = readFileSync(baselinePath(repoRoot), 'utf8');
			const drifted = runGitSafety(repoRoot, ['start']);
			expect(drifted.status).toBe(1);
			expect(`${drifted.stdout}\n${drifted.stderr}`).toContain(
				'index (staged) state changed',
			);
			expect(readFileSync(baselinePath(repoRoot), 'utf8')).toBe(before);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fails finish without a baseline', () => {
		const repoRoot = createRepo();
		try {
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(1);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('no active session baseline');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('keeps concurrent session baselines independent', () => {
		const repoRoot = createRepo();
		const sessionPath = (session: string) =>
			path.join(repoRoot, '.agent', 'tmp', `git-safety-baseline.${session}.json`);
		try {
			expect(runGitSafety(repoRoot, ['start', '--session=feat-a']).status).toBe(0);
			expect(runGitSafety(repoRoot, ['start', '--session', 'feat-b']).status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);

			const finishB = runGitSafety(repoRoot, ['finish', '--session=feat-b']);
			expect(finishB.status).toBe(0);
			expect(existsSync(sessionPath('feat-b'))).toBe(false);
			expect(existsSync(sessionPath('feat-a'))).toBe(true);

			expect(runGitSafety(repoRoot, ['finish']).status).toBe(1);
			expect(runGitSafety(repoRoot, ['check', '--session=feat-a']).status).toBe(0);
			expect(runGitSafety(repoRoot, ['finish', '--session=feat-a']).status).toBe(0);
			expect(existsSync(sessionPath('feat-a'))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts a branch name as session id and flattens its slashes', () => {
		const repoRoot = createRepo();
		const flattened = path.join(repoRoot, '.agent', 'tmp', 'git-safety-baseline.feat-x.json');
		try {
			expect(runGitSafety(repoRoot, ['start', '--session=feat/x']).status).toBe(0);
			expect(existsSync(flattened)).toBe(true);
			expect(runGitSafety(repoRoot, ['finish', '--session=feat/x']).status).toBe(0);
			expect(existsSync(flattened)).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('rejects session ids that could escape the baseline directory', () => {
		const repoRoot = createRepo();
		try {
			const start = runGitSafety(repoRoot, ['start', '--session=../escape']);
			expect(start.status).toBe(1);
			expect(`${start.stdout}\n${start.stderr}`).toContain('--session must match');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('provides a read-only check that preserves the active baseline', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			const check = runGitSafety(repoRoot, ['check']);
			expect(check.status).toBe(0);
			expect(`${check.stdout}\n${check.stderr}`).toContain('baseline preserved');
			expect(existsSync(baselinePath(repoRoot))).toBe(true);

			writeFileSync(path.join(repoRoot, 'check-drift.txt'), 'drift\n', 'utf8');
			runCommand('git', ['add', 'check-drift.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			const drift = runGitSafety(repoRoot, ['check']);
			expect(drift.status).toBe(1);
			expect(`${drift.stdout}\n${drift.stderr}`).toContain('DRIFT_DETECTED');
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fails on unauthorized index drift and preserves baseline', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'staged.txt'), 'staged\n', 'utf8');
			runCommand('git', ['add', 'staged.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('index (staged) state changed');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fails on unauthorized HEAD drift and preserves baseline', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'commit.txt'), 'c\n', 'utf8');
			runCommand('git', ['add', 'commit.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'drift'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('HEAD changed');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fails on unauthorized branch switch', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['checkout', '-b', 'other'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('branch/detached state changed');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts exact authorized stage and rejects adjacent path drift', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'a.txt'), 'a\n', 'utf8');
			writeFileSync(path.join(repoRoot, 'b.txt'), 'b\n', 'utf8');
			runCommand('git', ['add', 'a.txt', 'b.txt'], { cwd: repoRoot, env: sanitizeEnv() });

			const tooNarrow = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=stage',
				'--paths=a.txt',
			]);
			expect(tooNarrow.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${tooNarrow.stdout}\n${tooNarrow.stderr}`).toContain(
				'outside authorized scope',
			);

			const ok = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=stage',
				'--paths=a.txt,b.txt',
			]);
			expect(ok.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts authorized commit but rejects adjacent branch change', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'c.txt'), 'c\n', 'utf8');
			runCommand('git', ['add', 'c.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'authorized'], {
				cwd: repoRoot,
				env: sanitizeEnv(),
			});
			runCommand('git', ['checkout', '-b', 'side'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish', '--authorized-operation=commit']);
			expect(finish.status).toBe(1);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('branch/detached state changed');
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('rejects commit authorization when only the index changed', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'only-stage.txt'), 's\n', 'utf8');
			runCommand('git', ['add', 'only-stage.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish', '--authorized-operation=commit']);
			expect(finish.status).toBe(1);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain(
				'authorized commit requires HEAD to change',
			);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts authorized commit when HEAD moves and branch is unchanged', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			writeFileSync(path.join(repoRoot, 'ok.txt'), 'ok\n', 'utf8');
			runCommand('git', ['add', 'ok.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'ok'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, ['finish', '--authorized-operation=commit']);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts authorized branch-switch to a branch with a different tree', () => {
		const repoRoot = createRepo();
		try {
			runCommand('git', ['switch', '-c', 'feature'], { cwd: repoRoot, env: sanitizeEnv() });
			writeFileSync(path.join(repoRoot, 'feature.txt'), 'f\n', 'utf8');
			runCommand('git', ['add', 'feature.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'feature'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['switch', '-'], { cwd: repoRoot, env: sanitizeEnv() });
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['checkout', 'feature'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=branch-switch',
				'--branch=feature',
			]);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts an authorized branch-switch to a detached HEAD at the named commit', () => {
		const repoRoot = createRepo();
		try {
			const head = runCommand('git', ['rev-parse', 'HEAD'], {
				cwd: repoRoot,
				env: sanitizeEnv(),
			}).stdout.trim();
			runCommand('git', ['switch', '-c', 'task'], { cwd: repoRoot, env: sanitizeEnv() });
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['switch', '--detach', head], { cwd: repoRoot, env: sanitizeEnv() });

			const wrongSha = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=branch-switch',
				'--branch=detached@0000000',
			]);
			expect(wrongSha.status).toBe(1);
			expect(`${wrongSha.stdout}
${wrongSha.stderr}`).toContain('expected branch "detached@0000000"');
			expect(existsSync(baselinePath(repoRoot))).toBe(true);

			const finish = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=branch-switch',
				`--branch=detached@${head.slice(0, 7)}`,
			]);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('rejects detached@<sha> while a branch is checked out', () => {
		const repoRoot = createRepo();
		try {
			const head = runCommand('git', ['rev-parse', 'HEAD'], {
				cwd: repoRoot,
				env: sanitizeEnv(),
			}).stdout.trim();
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['switch', '-c', 'other'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=branch-switch',
				`--branch=detached@${head}`,
			]);
			expect(finish.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts a combined branch-switch and commit in one session', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['switch', '-c', 'feat/task'], { cwd: repoRoot, env: sanitizeEnv() });
			writeFileSync(path.join(repoRoot, 'task.txt'), 't\n', 'utf8');
			runCommand('git', ['add', 'task.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'task'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=branch-switch,commit',
				'--branch=feat/task',
			]);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('accepts history rewrites without requiring a new commit', () => {
		const repoRoot = createRepo();
		try {
			writeFileSync(path.join(repoRoot, 'extra.txt'), 'e\n', 'utf8');
			runCommand('git', ['add', 'extra.txt'], { cwd: repoRoot, env: sanitizeEnv() });
			runCommand('git', ['commit', '-m', 'extra'], { cwd: repoRoot, env: sanitizeEnv() });
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['reset', '--hard', 'HEAD~1'], { cwd: repoRoot, env: sanitizeEnv() });
			expect(runGitSafety(repoRoot, ['finish']).status).toBe(1);
			const finish = runGitSafety(repoRoot, ['finish', '--authorized-operation=history']);
			expect(finish.status).toBe(0);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('rejects unknown authorized operations', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			const finish = runGitSafety(repoRoot, ['finish', '--authorized-operation=push']);
			expect(finish.status).toBe(1);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('Unknown authorized operation');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fingerprints large staged binaries without buffer failure', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			const big = Buffer.alloc(2 * 1024 * 1024, 7);
			writeFileSync(path.join(repoRoot, 'big.bin'), big);
			runCommand('git', ['add', 'big.bin'], { cwd: repoRoot, env: sanitizeEnv() });
			const finish = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=stage',
				'--paths=big.bin',
			]);
			expect(finish.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('supports unborn HEAD and authorized first commit', () => {
		// Unborn Integration checkout on `develop`: the lane guard allows it.
		const repoRoot = path.join(newParent('git-safety-unborn-'), 'celebra-me');
		mkdirSync(repoRoot);
		try {
			initGitRepo(repoRoot, 'Git Safety Tester', 'git-safety@example.com');
			runCommand('git', ['symbolic-ref', 'HEAD', 'refs/heads/develop'], {
				cwd: repoRoot,
				env: sanitizeEnv(),
			});
			const start = runGitSafety(repoRoot, ['start']);
			expect(start.status).toBe(0);
			const baseline = JSON.parse(readFileSync(baselinePath(repoRoot), 'utf8'));
			expect(baseline.head).toBeNull();

			writeFileSync(path.join(repoRoot, 'first.txt'), '1\n', 'utf8');
			runCommand('git', ['add', 'first.txt'], { cwd: repoRoot, env: sanitizeEnv() });

			const finishUnborn = runGitSafety(repoRoot, ['finish']);
			expect(finishUnborn.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);

			const finishStageOnly = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=commit',
			]);
			expect(finishStageOnly.status).toBe(1);
			expect(`${finishStageOnly.stdout}\n${finishStageOnly.stderr}`).toContain(
				'authorized commit requires HEAD to change',
			);

			runCommand('git', ['commit', '-m', 'first'], { cwd: repoRoot, env: sanitizeEnv() });
			const finishCommit = runGitSafety(repoRoot, [
				'finish',
				'--authorized-operation=commit',
			]);
			expect(finishCommit.status).toBe(0);
			expect(existsSync(baselinePath(repoRoot))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('does not hard-fail when an unrelated local branch ref is created', () => {
		const repoRoot = createRepo();
		try {
			expect(runGitSafety(repoRoot, ['start']).status).toBe(0);
			runCommand('git', ['branch', 'unrelated-parallel'], {
				cwd: repoRoot,
				env: sanitizeEnv(),
			});
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(0);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('diagnostic global refs');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('rejects invalid baseline schemas without deleting them', () => {
		const repoRoot = createRepo();
		try {
			mkdirSync(path.join(repoRoot, '.agent', 'tmp'), { recursive: true });
			writeFileSync(
				baselinePath(repoRoot),
				`${JSON.stringify({ head: 'abc', stagedDiffHash: 'def' }, null, 2)}\n`,
				'utf8',
			);
			const finish = runGitSafety(repoRoot, ['finish']);
			expect(finish.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${finish.stdout}\n${finish.stderr}`).toContain('invalid baseline');

			const start = runGitSafety(repoRoot, ['start']);
			expect(start.status).toBe(1);
			expect(existsSync(baselinePath(repoRoot))).toBe(true);
			expect(`${start.stdout}\n${start.stderr}`).toContain('invalid baseline');
			expect(JSON.parse(readFileSync(baselinePath(repoRoot), 'utf8')).stagedDiffHash).toBe(
				'def',
			);
		} finally {
			cleanupFixture(repoRoot);
		}
	});
});

describe('git-safety start lane guard', () => {
	it('refuses a mutable session outside a canonical lane', () => {
		const repoRoot = mkdtempSync(path.join(tmpdir(), 'git-safety-unknown-'));
		try {
			const integration = createRepo();
			// A linked worktree outside <repo>-worktrees/ is the unknown lane.
			runCommand('git', ['worktree', 'add', '--detach', path.join(repoRoot, 'loose')], {
				cwd: integration,
				env: sanitizeEnv(),
			});
			const loose = path.join(repoRoot, 'loose');
			const start = runGitSafety(loose, ['start']);
			expect(start.status).toBe(1);
			expect(start.stderr).toContain('lane: unknown');
			expect(start.stderr).toContain('f11-preview (Win + F11)');
			expect(existsSync(baselinePath(loose))).toBe(false);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('allows Integration only on develop', () => {
		const repoRoot = createLaneFixture(newParent('git-safety-integration-'), null, 'Tester');

		runCommand('git', ['switch', '-c', 'feature/task'], { cwd: repoRoot, env: sanitizeEnv() });
		const onFeature = runGitSafety(repoRoot, ['start']);
		expect(onFeature.status).toBe(1);
		expect(onFeature.stderr).toContain('Integration (Win + F5) only takes commits on develop');
		expect(existsSync(baselinePath(repoRoot))).toBe(false);

		runCommand('git', ['switch', 'develop'], { cwd: repoRoot, env: sanitizeEnv() });
		const onDevelop = runGitSafety(repoRoot, ['start']);
		expect(onDevelop.status).toBe(0);
		expect(existsSync(baselinePath(repoRoot))).toBe(true);
	});

	it('allows a canonical lane on a task branch', () => {
		const repoRoot = createRepo('codex/T7-x');
		const start = runGitSafety(repoRoot, ['start']);
		expect(start.status).toBe(0);
	});
});

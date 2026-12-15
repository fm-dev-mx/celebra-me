import { cpSync, mkdtempSync, mkdirSync, unlinkSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { tmpdir } from 'os';
import { runCommand, sanitizeEnv } from '../helpers/run-command';
import { initGitRepo, cleanupFixture } from '../helpers/git-fixture';

const ROOT = process.cwd();
const CLI_PATH = join(ROOT, 'scripts/check-links.mjs');

function createRepoFixture() {
	const repoRoot = mkdtempSync(join(tmpdir(), 'check-links-'));
	['scripts/check-links.mjs', 'scripts/shared-changed-files.mjs'].forEach((file) => {
		const source = join(ROOT, file);
		const target = join(repoRoot, file);
		mkdirSync(dirname(target), { recursive: true });
		cpSync(source, target);
	});

	initGitRepo(repoRoot, 'Check Links Test', 'check-links@example.com');

	return repoRoot;
}

describe('check-links script', () => {
	it.each([
		[
			'an unchanged referrer',
			undefined,
			1,
			'README.md: missing relative link target "guide.md"',
		],
		['removed reference', '# Updated\n', 0, 'Checked 1 changed Markdown file'],
		[
			'dangling reference',
			'# Updated\n[Guide](guide.md)\n',
			1,
			'missing relative link target "guide.md"',
		],
	])('handles deleted Markdown with %s', (_scenario, readme, status, message) => {
		const repoRoot = createRepoFixture();

		try {
			writeFileSync(join(repoRoot, 'guide.md'), '# Guide\n', 'utf8');
			writeFileSync(join(repoRoot, 'README.md'), '[Guide](guide.md)\n', 'utf8');
			runCommand('git', ['add', '.'], { cwd: repoRoot });
			runCommand('git', ['commit', '--no-verify', '-m', 'docs(core): add guide'], {
				cwd: repoRoot,
			});

			unlinkSync(join(repoRoot, 'guide.md'));
			if (readme !== undefined) writeFileSync(join(repoRoot, 'README.md'), readme, 'utf8');

			const result = runCommand('node', [CLI_PATH], {
				cwd: repoRoot,
				allowFailure: true,
				env: sanitizeEnv(),
			});

			expect(result.status).toBe(status);
			expect(`${result.stdout}\n${result.stderr}`).toContain(message);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('passes when deleted Markdown has no referrers', () => {
		const repoRoot = createRepoFixture();

		try {
			writeFileSync(join(repoRoot, 'guide.md'), '# Guide\n', 'utf8');
			writeFileSync(join(repoRoot, 'README.md'), '# Readme\n', 'utf8');
			runCommand('git', ['add', '.'], { cwd: repoRoot });
			runCommand('git', ['commit', '--no-verify', '-m', 'docs(core): add guide'], {
				cwd: repoRoot,
			});

			unlinkSync(join(repoRoot, 'guide.md'));

			const result = runCommand('node', [CLI_PATH], {
				cwd: repoRoot,
				allowFailure: true,
				env: sanitizeEnv(),
			});

			expect(result.status).toBe(0);
			expect(result.stdout).toContain('No Markdown files to validate.');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('passes when changed markdown links resolve', () => {
		const repoRoot = createRepoFixture();

		try {
			mkdirSync(join(repoRoot, 'docs'), { recursive: true });
			writeFileSync(join(repoRoot, 'docs/guide.md'), '# Guide\n', 'utf8');
			writeFileSync(join(repoRoot, 'README.md'), '[Guide](docs/guide.md)\n', 'utf8');
			runCommand('git', ['add', '.'], { cwd: repoRoot });
			runCommand('git', ['commit', '--no-verify', '-m', 'docs(core): add docs guide'], {
				cwd: repoRoot,
			});

			writeFileSync(
				join(repoRoot, 'README.md'),
				'[Guide](docs/guide.md)\n[CLI](scripts/check-links.mjs)\n',
				'utf8',
			);

			const result = runCommand('node', [CLI_PATH], {
				cwd: repoRoot,
				allowFailure: true,
				env: sanitizeEnv(),
			});

			expect(result.status).toBe(0);
			expect(result.stdout).toContain('Checked 1 changed Markdown file');
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it.each([
		['inside a fenced block', '```text\n[text](url)\n```\n', 0, 'Checked 1 changed'],
		['after a fenced block', '```text\nx\n```\n[text](url)\n', 1, 'target "url"'],
	])('handles a missing link target %s', (_scenario, readme, status, message) => {
		const repoRoot = createRepoFixture();

		try {
			writeFileSync(join(repoRoot, 'README.md'), readme, 'utf8');

			const result = runCommand('node', [CLI_PATH], {
				cwd: repoRoot,
				allowFailure: true,
				env: sanitizeEnv(),
			});

			expect(result.status).toBe(status);
			expect(`${result.stdout}\n${result.stderr}`).toContain(message);
		} finally {
			cleanupFixture(repoRoot);
		}
	});

	it('fails when a changed markdown file points to a missing relative target', () => {
		const repoRoot = createRepoFixture();

		try {
			writeFileSync(join(repoRoot, 'README.md'), '[Guide](docs/guide.md)\n', 'utf8');
			runCommand('git', ['add', 'README.md'], { cwd: repoRoot });
			runCommand('git', ['commit', '--no-verify', '-m', 'docs(core): add readme link'], {
				cwd: repoRoot,
			});

			writeFileSync(join(repoRoot, 'README.md'), '[Missing](docs/missing.md)\n', 'utf8');

			const result = runCommand('node', [CLI_PATH], {
				cwd: repoRoot,
				allowFailure: true,
				env: sanitizeEnv(),
			});

			expect(result.status).not.toBe(0);
			expect(`${result.stdout}\n${result.stderr}`).toContain('docs/missing.md');
		} finally {
			cleanupFixture(repoRoot);
		}
	});
});

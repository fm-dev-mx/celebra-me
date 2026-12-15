import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { EVIDENCE_WORKFLOW_FILE } from '../../scripts/ops/ci-evidence-reuse.ts';
import { CERTIFIED_BROWSER_COMMAND } from '../../scripts/ops/visual-prepush-certification.ts';

/** Each result check on its own line, in order, so `set -e` stops the step at the first failure. */
const resultChecks = (results: Record<string, 'success' | 'skipped'>): RegExp =>
	new RegExp(
		Object.entries(results)
			.map(([tier, result]) => `test "\\$${tier}_RESULT" = ${result}`)
			.join(String.raw`\r?\n\s+`),
	);

type PackageManifest = {
	scripts?: Record<string, string>;
	'lint-staged'?: Record<string, string[]>;
};

function readPackageManifest(): PackageManifest {
	const packagePath = path.resolve(process.cwd(), 'package.json');
	return JSON.parse(fs.readFileSync(packagePath, 'utf8')) as PackageManifest;
}

describe('canonical validation contract', () => {
	it('keeps full Stylelint and the production build in the canonical CI command', () => {
		const manifest = readPackageManifest();
		const scripts = manifest.scripts ?? {};
		expect(scripts['ci']).toBe('pnpm ci:static && pnpm test && pnpm test:e2e:ci');
		const ci = scripts['ci:static'] ?? '';

		expect(ci).toContain('pnpm lint:styles');
		expect(ci).toContain('pnpm build:app');
		expect(ci).toContain('pnpm validate:structure');
		expect(ci).not.toContain('agent:git-safety');
		expect(scripts['agent:git-safety:start']).toBe('node scripts/agent/git-safety.mjs start');
		expect(scripts['agent:git-safety:finish']).toBe('node scripts/agent/git-safety.mjs finish');
		expect(scripts['agent:git-safety:check']).toBe('node scripts/agent/git-safety.mjs check');
		expect(scripts['agent:git-safety:end']).toBeUndefined();
		expect(scripts['validate:markdown-tables']).toBe(
			'node scripts/validate-markdown-tables.mjs',
		);
		expect(scripts['format:markdown-tables']).toBe(
			'node scripts/validate-markdown-tables.mjs --fix',
		);
		expect(manifest['lint-staged']?.['*.md']).toEqual([
			'node scripts/validate-markdown-tables.mjs --fix --files',
			'prettier --write',
			'node scripts/validate-markdown-tables.mjs --files',
		]);

		const markdownlintConfig = JSON.parse(
			fs.readFileSync(path.resolve(process.cwd(), '.markdownlint.json'), 'utf8'),
		) as Record<string, unknown>;
		expect(markdownlintConfig.default).toBe(false);
		expect(markdownlintConfig['celebra-table-narrative']).toEqual(
			expect.objectContaining({ severity: 'warning', maxCharacters: 120 }),
		);
		expect(markdownlintConfig['celebra-table-hard-limit']).toEqual(
			expect.objectContaining({ severity: 'error', maxCharacters: 240 }),
		);

		const markdownlintCliConfig = fs.readFileSync(
			path.resolve(process.cwd(), '.markdownlint-cli2.jsonc'),
			'utf8',
		);
		expect(markdownlintCliConfig).toContain('./scripts/markdownlint/table-readability.mjs');

		const vscodeSettings = JSON.parse(
			fs.readFileSync(path.resolve(process.cwd(), '.vscode/settings.json'), 'utf8'),
		) as { '[markdown]'?: { 'editor.codeActionsOnSave'?: Record<string, unknown> } };
		expect(vscodeSettings['[markdown]']?.['editor.codeActionsOnSave']).toEqual(
			expect.objectContaining({ 'source.fixAll.markdownlint': 'explicit' }),
		);

		const extensions = JSON.parse(
			fs.readFileSync(path.resolve(process.cwd(), '.vscode/extensions.json'), 'utf8'),
		) as { recommendations?: string[] };
		expect(extensions.recommendations).toEqual(
			expect.arrayContaining(['DavidAnson.vscode-markdownlint', 'esbenp.prettier-vscode']),
		);
	});

	it('keeps coverage opt-in and replaces placeholder E2E tiers', () => {
		const scripts = readPackageManifest().scripts ?? {};

		expect(scripts.test).toBe('jest');
		expect(scripts['test:coverage']).toBeUndefined();
		expect(scripts['test:e2e:extended']).toBe('node scripts/run-e2e-tier.mjs extended');
		expect(scripts['test:e2e:infra']).toBeUndefined();
		expect(scripts['test:e2e:visual']).toBeUndefined();
		expect(scripts['screenshot:page']).toBeUndefined();
	});

	it('fails E2E tiers with an actionable message when Supabase env is absent', () => {
		const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-tier-preflight-'));
		const env = { ...process.env };
		delete env.SUPABASE_URL;
		delete env.SUPABASE_ANON_KEY;
		delete env.SUPABASE_SERVICE_ROLE_KEY;

		try {
			const result = fs.realpathSync(path.resolve(process.cwd(), 'scripts/run-e2e-tier.mjs'));
			const execution = spawnSync(process.execPath, [result, 'extended'], {
				cwd: fixtureRoot,
				encoding: 'utf8',
				env,
			});

			expect(execution.status).toBe(1);
			expect(execution.stderr).toContain('missing required environment variables');
			expect(execution.stderr).toContain('docs/env-workflow.md');
		} finally {
			fs.rmSync(fixtureRoot, { recursive: true, force: true });
		}
	});

	it('runs staged autofixes before corrected related tests in pre-commit', () => {
		const hook = fs.readFileSync(path.resolve(process.cwd(), '.husky/pre-commit'), 'utf8');

		expect(hook).toContain('pnpm lint-staged');
		expect(hook).toContain('pnpm test:changed');
		expect(hook.indexOf('pnpm lint-staged')).toBeLessThan(hook.indexOf('pnpm test:changed'));
		expect(hook).not.toContain('pnpm type-check');
		expect(hook).not.toContain('pnpm test\n');
	});

	it('keeps event parity on the package command only', () => {
		const scripts = readPackageManifest().scripts ?? {};

		expect(scripts['validate:event-parity']).toContain('scripts/validate-event-parity.ts');
		expect(scripts.ops).toBeUndefined();
	});

	it.each(['\n', '\r\n'])(
		'keeps GitHub Actions on the complete canonical CI tiers with %j line endings',
		(lineEnding) => {
			const workflowPath = path.resolve(
				process.cwd(),
				'.github/workflows/commit-validation.yml',
			);
			expect(() => fs.readFileSync(workflowPath, 'utf8')).not.toThrow();
			const workflow = fs.readFileSync(workflowPath, 'utf8').replace(/\r?\n/g, lineEnding);
			const workflowLines = workflow.split(/\r?\n/).map((line) => line.trim());

			expect(workflow).toContain('name: Repository CI');
			expect(workflow).toContain('workflow_dispatch:');
			expect(workflow).toContain('pull_request:');
			expect(workflow).toMatch(/^\s{4}push:\s*$/m);
			expect(workflow).toMatch(/push:\s*\n\s+branches:\s*\n\s+- develop/);
			// Pull requests into develop (Dependabot) and into main (release) are both validated.
			expect(workflow).toMatch(
				/pull_request:[\s\S]*?branches:\s*\n\s+- develop\s*\n\s+- main/,
			);
			expect(workflow).toContain('            - main');
			expect(workflow).toContain('policy-validation:');
			expect(workflow).toContain('name: Repository Policy');
			expect(workflow).toContain('application-validation:');
			expect(workflow).toContain('name: Application Suite');
			expect(workflow).toContain('node scripts/validate-commits.mjs');
			expect(workflow).toContain('node scripts/check-links.mjs');
			expect(workflow).toContain('pnpm validate:markdown-tables');
			for (const command of [
				// Every `ci:static` command, in parallel lanes (scripts/ops/ci-static-parallel.ts).
				'pnpm ci:static:parallel',
				'pnpm test',
				'pnpm test:e2e:ci --max-failures=5 --workers=4',
				// Guest memories specs run on every device project of playwright.memories.config.ts.
				'pnpm test:e2e:memories --max-failures=5 --workers=2',
				// Analytics specs need their own server: the Pixel only loads in a production runtime.
				'pnpm test:e2e:ga4',
			]) {
				expect(workflowLines).toContain(`run: ${command}`);
			}
			// Prettier wraps this list; the aggregate must still wait for every tier and the scope job.
			expect(workflow).toMatch(
				/application-validation:[\s\S]*?needs:\s*\[\s*evidence-reuse,\s*policy-validation,\s*application-checks,\s*browser-validation,\s*browser-visual-coverage,\s*browser-memories,\s*browser-scope,?\s*\]/,
			);
			// Sharded browser parts skip the teardown matrix proof; CI proves it per shard and joined.
			expect(workflow).toContain('VISUAL_PARITY_RUN_ID: ${{ github.run_id }}');
			expect(workflowLines).toContain('run: pnpm visual:parity:shard');
			expect(workflowLines).toContain(
				'run: node scripts/ops/visual-shard-merge.ts .tmp/visual-records',
			);
			expect(workflow).toContain('name: Application / browser (visual coverage)');
			expect(workflow).toContain('test "$COVERAGE_RESULT" = success');
			expect(workflow).toContain('tier: [static, unit, database, workerd]');
			expect(workflowLines).toContain(
				'run: pnpm test:workerd --url http://127.0.0.1:8799 --log .tmp/workerd/wrangler.log --sha "$GITHUB_SHA" --supabase-url http://127.0.0.1:54321',
			);
			expect(workflow).toContain('cancel-in-progress: true');
			expect(workflow).toContain("PLAYWRIGHT_USE_CANONICAL_FIXTURES: 'true'");
			expect(workflow).toContain("PLAYWRIGHT_REQUIRE_VISUAL_PREFLIGHT: 'true'");
			const imageDigest = workflow.match(/image: .*@(sha256:[a-f0-9]{64})/)?.[1];
			expect(imageDigest).toBeDefined();
			expect(workflow).toContain(`VISUAL_PARITY_OS_IMAGE_DIGEST: ${imageDigest}`);
			expect(workflow).toMatch(
				resultChecks({
					APPLICATION: 'success',
					BROWSER: 'success',
					MEMORIES: 'success',
					COVERAGE: 'success',
				}),
			);
			expect(workflow).toContain('uses: actions/checkout@v7');
			expect(workflow).toContain('uses: pnpm/action-setup@v6');
			expect(workflow).toContain('uses: actions/setup-node@v7');
			expect(workflow).not.toContain('uses: actions/checkout@v4');
			expect(workflow).not.toContain('uses: pnpm/action-setup@v4');
			expect(workflow).not.toContain('uses: actions/setup-node@v4');
			expect(workflow).not.toMatch(/needs:\s*policy-validation/);
			expect(workflow).not.toContain('name: Validate PR Commits');
		},
	);

	it('defers complete visual parity only on non-visual pull requests into develop and runs it nightly', () => {
		const workflow = fs.readFileSync(
			path.resolve(process.cwd(), '.github/workflows/commit-validation.yml'),
			'utf8',
		);
		expect(workflow).toContain(
			"VISUAL_PARITY_DEFERRED: ${{ needs.browser-scope.outputs.visual == 'deferred' }}",
		);
		expect(workflow).toContain(
			'part: ${{ fromJSON(needs.browser-scope.outputs.browser-parts || \'["all"]\') }}',
		);
		expect(workflow).toContain('PLAYWRIGHT_BROWSER_PART: ${{ matrix.part }}');
		expect(workflow).toContain('-${{ github.event_name }}');
		for (const spec of [
			'tests/e2e/canonical-invitation-page-parity.spec.ts',
			'tests/e2e/structural-variant-portability.spec.ts',
		]) {
			expect(fs.readFileSync(path.resolve(process.cwd(), spec), 'utf8')).toContain(
				'test.skip(isVisualParityDeferred(), VISUAL_PARITY_DEFERRED_REASON);',
			);
		}
		const nightly = fs
			.readFileSync(
				path.resolve(process.cwd(), '.github/workflows/nightly-visual-parity.yml'),
				'utf8',
			)
			.replace(/\r\n/g, '\n');
		expect(nightly).toMatch(/- cron: '30 8 \* \* \*'/);
		expect(nightly).toContain(
			'gh workflow run commit-validation.yml --repo "$GITHUB_REPOSITORY" --ref develop',
		);
		expect(nightly).toContain('--exit-status');
		expect(nightly).toContain('-f visual_mode=compare');
	});

	it('runs the guest import flow in the CI browser list under the visual parity gate', () => {
		const pkg = JSON.parse(
			fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
		) as { scripts: Record<string, string> };
		expect(pkg.scripts['test:e2e:ci']).toContain('tests/e2e/guest-import-flow.spec.ts');
		expect(
			fs.readFileSync(
				path.resolve(process.cwd(), 'tests/e2e/guest-import-flow.spec.ts'),
				'utf8',
			),
		).toContain('isVisualParityDeferred(),');
	});

	it('runs the mobile modal Cancel button check on every pull request', () => {
		const pkg = JSON.parse(
			fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
		) as { scripts: Record<string, string> };
		const specPath = 'tests/e2e/guest-dashboard-mobile-walkthrough.spec.ts';
		expect(pkg.scripts['test:e2e:ci']).toContain(specPath);

		const spec = fs.readFileSync(path.resolve(process.cwd(), specPath), 'utf8');
		const cancelSuite = spec.slice(
			spec.indexOf("test.describe('Mobile modal cancel buttons at 390px'"),
			spec.indexOf("test.describe('Mobile guest dashboard walkthrough at 390px'"),
		);
		expect(cancelSuite).toContain('expectMobileFooterCancel(');
		expect(cancelSuite).not.toContain('isVisualParityDeferred');
		expect(cancelSuite).not.toContain('@extended');
		expect(spec).toContain("element.matches(':focus-visible')");
		expect(spec).toContain("probe.style.color = 'var(--dashboard-focus-ring)'");
	});

	it('keeps the default browser run identical to the locally certified command', () => {
		const workflow = fs.readFileSync(
			path.resolve(process.cwd(), '.github/workflows/commit-validation.yml'),
			'utf8',
		);
		const workflowCommand = workflow.match(/run: (pnpm test:e2e:ci .*)/)?.[1];

		expect(workflow).not.toContain('VISUAL_PARITY_PARALLEL');
		expect(workflowCommand).toBe(CERTIFIED_BROWSER_COMMAND);
	});

	it('skips application tiers only for confirmed integration evidence', () => {
		const workflow = fs
			.readFileSync(
				path.resolve(process.cwd(), '.github/workflows/commit-validation.yml'),
				'utf8',
			)
			.replace(/\r\n/g, '\n');
		const job = (name: string): string =>
			workflow.match(
				new RegExp(`\\n    ${name}:\\n[\\s\\S]*?(?=\\n    [a-z-]+:\\n|$)`),
			)?.[0] ?? '';

		const evidence = job('evidence-reuse');
		expect(evidence).toContain("github.event_name == 'pull_request'");
		expect(evidence).toContain("github.head_ref == 'develop'");
		expect(evidence).toContain("startsWith(github.head_ref, 'candidate/')");
		expect(evidence).toContain(
			'github.event.pull_request.head.repo.full_name == github.repository',
		);
		expect(evidence).toContain('run: node scripts/ops/ci-evidence-reuse.ts');
		expect(fs.existsSync(path.resolve('.github/workflows', EVIDENCE_WORKFLOW_FILE))).toBe(true);

		expect(job('application-checks')).toContain('needs: evidence-reuse');
		expect(job('browser-validation')).toContain('needs: [evidence-reuse, browser-scope]');
		expect(job('browser-memories')).toContain('needs: [evidence-reuse, browser-scope]');
		for (const name of ['application-checks', 'browser-validation', 'browser-memories']) {
			expect(job(name)).toContain('!cancelled()');
			expect(job(name)).toContain("needs.evidence-reuse.outputs.reuse != 'true'");
		}
		// Browser scope may skip only the browser tier, and only for develop pushes and pull
		// requests into develop; promotion pull requests into main never reach it.
		expect(job('browser-scope')).toContain('run: node scripts/ops/ci-browser-scope.ts');
		expect(job('browser-scope')).toContain("github.event_name == 'push' ||");
		expect(job('browser-scope')).toContain(
			"(github.event_name == 'pull_request' && github.base_ref == 'develop')",
		);
		for (const name of ['browser-validation', 'browser-memories']) {
			expect(job(name)).toContain("needs.browser-scope.outputs.browser != 'skip'");
		}
		expect(job('application-checks')).not.toContain('browser-scope');
		// Policy always validates the promotion range itself.
		expect(job('policy-validation')).not.toContain('evidence-reuse');

		const suite = job('application-validation');
		expect(suite).toContain('test "$POLICY_RESULT" = success');
		expect(suite).toContain('if [ "$EVIDENCE_REUSE" = true ]; then');
		expect(suite).toMatch(
			resultChecks({
				APPLICATION: 'skipped',
				BROWSER: 'skipped',
				MEMORIES: 'skipped',
				COVERAGE: 'skipped',
			}),
		);
		expect(suite).toContain('elif [ "$BROWSER_SCOPE" = skip ]; then');
		expect(suite).toMatch(
			resultChecks({
				APPLICATION: 'success',
				BROWSER: 'skipped',
				MEMORIES: 'skipped',
				COVERAGE: 'skipped',
			}),
		);
		// Under `set -e` a failure inside an `&&` chain that is not the last command would not fail the step.
		expect(suite).not.toContain('&& test');
	});
});

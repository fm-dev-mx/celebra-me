import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runCommand } from '../helpers/run-command';

const ROOT = process.cwd();
const RELATED_TEST_MODULE = pathToFileURL(
	path.join(ROOT, 'scripts', 'related-test-files.mjs'),
).href;
const VALIDATION_RUNNER_MODULE = pathToFileURL(
	path.join(ROOT, 'scripts', 'validation-runner.mjs'),
).href;

function evaluateModuleScript<T>(script: string): T {
	const result = runCommand(process.execPath, ['--input-type=module', '--eval', script], {
		cwd: ROOT,
	});
	return JSON.parse(result.stdout) as T;
}

describe('related Jest source selection', () => {
	it('selects board kind contracts for changed or deleted YAML without widening to all tests', () => {
		const result = evaluateModuleScript<string[]>(`
			import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
			process.stdout.write(JSON.stringify(buildRelatedTestArgs(
				['.agent\\\\kinds\\\\codigo.yaml', '.agent/kinds/deleted.yaml'],
				(file) => file.startsWith('tests/'),
			)));
		`);
		expect(result).toEqual([
			'exec',
			'jest',
			'--findRelatedTests',
			'--passWithNoTests',
			'tests/unit/board-prompt.test.ts',
			'tests/unit/board-return-contract.test.ts',
			'tests/unit/board-task-kinds.test.ts',
			'tests/unit/validate-structure-script.test.ts',
		]);
	});
	it('passes changed source and directly changed test files to Jest', () => {
		const selected = evaluateModuleScript<string[]>(`
			import { getRelatedTestSourceFiles } from ${JSON.stringify(RELATED_TEST_MODULE)};
			const existing = new Set([
				'src/lib/example.ts',
				'tests/unit/example.test.ts',
				'src/components/Card.astro',
			]);
			const result = getRelatedTestSourceFiles([
				'src/lib/example.ts',
				'tests/unit/example.test.ts',
				'src/components/Card.astro',
				'README.md',
				'src/lib/missing.ts',
				'src/lib/example.ts',
			], (file) => existing.has(file));
			process.stdout.write(JSON.stringify(result));
		`);

		expect(selected).toEqual([
			'src/lib/example.ts',
			'tests/unit/example.test.ts',
			'src/components/Card.astro',
		]);
	});

	it('builds the validation plan from changed sources instead of co-located test guesses', () => {
		const relatedTestSources = evaluateModuleScript<string[]>(`
			import { buildValidationPlan } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			const plan = buildValidationPlan(
				['src/lib/example.ts', 'tests/unit/direct.test.ts'],
				() => true,
			);
			process.stdout.write(JSON.stringify(plan.relatedTestSources));
		`);

		expect(relatedTestSources).toEqual(['src/lib/example.ts', 'tests/unit/direct.test.ts']);
		expect(relatedTestSources).not.toContain('src/lib/example.test.ts');
	});

	it('uses the shared classifier to mark visual certification as outstanding', () => {
		const visualImpactFiles = evaluateModuleScript<string[]>(`
			import { buildValidationPlan } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			const plan = buildValidationPlan(
				['src/styles/app.scss', 'scripts/ops/release-status.ts'],
				() => true,
			);
			process.stdout.write(JSON.stringify(plan.visualImpactFiles));
		`);
		expect(visualImpactFiles).toEqual(['src/styles/app.scss']);
	});

	it('routes shared invitation rendering changes to the Local Render Corpus sweep only', () => {
		const result = evaluateModuleScript<{
			rendering: boolean;
			corpus: boolean;
			backend: boolean;
			docs: boolean;
		}>(`
			import { requiresManagedInvitationRegression } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			process.stdout.write(JSON.stringify({
				rendering: requiresManagedInvitationRegression([
					'src/components/invitation/Hero.astro',
					'src/styles/invitation-profiles/abril-michelle-becerra-rea.scss',
				]),
				corpus: requiresManagedInvitationRegression([
					'scripts/provision/local-render-corpus/registry.ts',
					'src/styles/invitation-profiles/valentina-hernandez.scss',
				]),
				backend: requiresManagedInvitationRegression(['src/pages/api/health.ts']),
				docs: requiresManagedInvitationRegression(['docs/domains/database/overview.md']),
			}));
		`);

		expect(result).toEqual({ rendering: true, corpus: true, backend: false, docs: false });
	});

	it('keeps Prettier advisory while related Jest failures remain blocking', () => {
		const result = evaluateModuleScript<{ status: number; calls: string[][] }>(`
			import { runValidation } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			const calls = [];
			console.log = () => {};
			console.warn = () => {};
			console.error = () => {};
			const status = runValidation({
				files: ['src/lib/example.ts'],
				scope: 'changed',
				scopeDescription: 'working-tree',
				pathExists: () => true,
				runStep: (_name, _command, args) => {
					calls.push(args);
					if (args.includes('prettier')) return 1;
					if (args.includes('jest')) return 2;
					return 0;
				},
			});
			process.stdout.write(JSON.stringify({ status, calls }));
		`);

		expect(result.status).toBe(2);
		expect(result.calls.find((args) => args.includes('jest'))).toEqual([
			'exec',
			'jest',
			'--findRelatedTests',
			'--passWithNoTests',
			'src/lib/example.ts',
		]);
	});

	it('runs the Markdown table readability gate for changed Markdown files', () => {
		const result = evaluateModuleScript<{ status: number; calls: string[][] }>(`
			import { runValidation } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			const calls = [];
			console.log = () => {};
			console.warn = () => {};
			console.error = () => {};
			const status = runValidation({
				files: ['docs/core/example.md'],
				scope: 'changed',
				scopeDescription: 'working-tree',
				pathExists: () => true,
				runStep: (_name, _command, args) => {
					calls.push(args);
					return 0;
				},
			});
			process.stdout.write(JSON.stringify({ status, calls }));
		`);

		expect(result.status).toBe(0);
		expect(result.calls).toContainEqual([
			'validate:markdown-tables',
			'--',
			'--files',
			'docs/core/example.md',
		]);
	});

	it('blocks visual-impact changes whose references no longer cover the matrix', () => {
		const result = evaluateModuleScript<{ status: number; calls: string[][] }>(`
			import { runValidation } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			const calls = [];
			console.log = () => {};
			console.warn = () => {};
			console.error = () => {};
			const status = runValidation({
				files: ['src/styles/app.scss'],
				scope: 'changed',
				scopeDescription: 'working-tree',
				pathExists: () => true,
				runStep: (_name, _command, args) => {
					calls.push(args);
					return args.includes('visual:matrix:check') ? 3 : 0;
				},
			});
			process.stdout.write(JSON.stringify({ status, calls }));
		`);

		expect(result.status).toBe(3);
		expect(result.calls).toContainEqual(['visual:matrix:check']);
	});
});

describe('branch-level pins under the commit hook', () => {
	it('lets the commit hook skip the visual matrix pin that validate:changed and CI enforce', () => {
		const hookRunner = readFileSync(path.resolve('scripts', 'run-related-tests.mjs'), 'utf8');
		expect(hookRunner).toContain("cleanEnv.CELEBRA_TEST_SCOPE = 'commit'");
		const matrixPin = readFileSync(
			path.resolve('tests', 'unit', 'visual-coverage-lifecycle.test.ts'),
			'utf8',
		);
		expect(matrixPin).toContain("process.env.CELEBRA_TEST_SCOPE === 'commit' ? it.skip : it");
		// validate:changed never sets the commit scope, so the pin stays a branch gate there.
		const runner = readFileSync(path.resolve('scripts', 'validation-runner.mjs'), 'utf8');
		expect(runner).not.toContain('CELEBRA_TEST_SCOPE');
	});
});

describe('validation without a reliable import graph', () => {
	it('runs the stylesheet contract tests for SCSS that no test imports', () => {
		const plan = evaluateModuleScript<{ stylesheetFiles: string[]; jestArgs: string[] }>(`
			import { buildValidationPlan } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			process.stdout.write(JSON.stringify(buildValidationPlan(['tests/e2e/visual-baselines/manifest.json', 'src/styles/invitation-profiles/example.scss'], () => true)));
		`);
		expect(plan.stylesheetFiles).toEqual(['src/styles/invitation-profiles/example.scss']);
		expect(plan.jestArgs.slice(0, 4)).toEqual([
			'exec',
			'jest',
			'--findRelatedTests',
			'--passWithNoTests',
		]);
		// The profile token rule reads the SCSS from disk; the import graph alone never ran it.
		expect(plan.jestArgs).toContain('tests/unit/invitation-profile-boundary.test.ts');
		expect(plan.jestArgs).toContain('tests/unit/style-boundaries.test.ts');
	});

	it.each([
		['supabase/migrations/20260101000000_example.sql', 'tests/unit/migration-safety.test.ts'],
		['src/components/invitation/Example.astro', 'tests/unit/style-boundaries.test.ts'],
	])('selects the contract tests that read %s from disk', (file, expectedTest) => {
		const args = evaluateModuleScript<string[]>(`
			import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
			process.stdout.write(JSON.stringify(buildRelatedTestArgs([${JSON.stringify(file)}], () => true)));
		`);
		expect(args).toContain(expectedTest);
		// Tests that are not on disk are never passed to Jest.
		const none = evaluateModuleScript<string[]>(`
			import { getContractTestsForInputs } from ${JSON.stringify(RELATED_TEST_MODULE)};
			process.stdout.write(JSON.stringify(getContractTestsForInputs([${JSON.stringify(file)}], () => false)));
		`);
		expect(none).toEqual([]);
	});
	it.each([
		[
			['tests/e2e/visual-baselines/manifest.json', 'tests/e2e/visual-baselines/example.png'],
			[],
		],
		[['tests\\e2e\\visual-baselines\\manifest.json', 'README.md'], []],
		[['tests/e2e/visual-baselines/other.json'], ['exec', 'jest']],
		[
			['tests/e2e/visual-baselines/manifest.json', 'package.json'],
			['exec', 'jest'],
		],
		[
			['tests/e2e/visual-baselines/manifest.json', 'src/lib/deleted.ts'],
			['exec', 'jest'],
		],
		[
			['tests/e2e/visual-baselines/manifest.json', 'tests/unit/direct.test.ts'],
			[
				'exec',
				'jest',
				'--findRelatedTests',
				'--passWithNoTests',
				'tests/unit/direct.test.ts',
			],
		],
		[['docs/guide.md', 'src/lib/example.md'], []],
	])('preserves the required Jest union for %j', (files, expected) => {
		const args = evaluateModuleScript<string[]>(`
			import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
			process.stdout.write(JSON.stringify(buildRelatedTestArgs(${JSON.stringify(files)}, file => !file.endsWith('deleted.ts'))));
		`);
		expect(args).toEqual(expected);
	});
	it.each([
		'src/lib/deleted.ts',
		'src/content/event.json',
		'package.json',
		'.github/workflows/ci.yml',
	])('uses the full Jest suite for %s', (file) => {
		const args = evaluateModuleScript<string[]>(`
    import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
    process.stdout.write(JSON.stringify(buildRelatedTestArgs([${JSON.stringify(file)}], () => false)));
   `);
		expect(args).toEqual(['exec', 'jest']);
	});
	it.each([
		[['package.json'], true, []],
		[['package.json'], false, ['exec', 'jest']],
		[['package.json', 'pnpm-lock.yaml'], true, ['exec', 'jest']],
	])('treats %j as version-only=%s -> %j', (files, versionOnly, expected) => {
		const args = evaluateModuleScript<string[]>(`
			import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
			process.stdout.write(JSON.stringify(buildRelatedTestArgs(${JSON.stringify(files)}, () => true, () => ${versionOnly})));
		`);
		expect(args).toEqual(expected);
	});
	it('does not pass deleted files to linters or pretend Playwright files are Jest tests', () => {
		const result = evaluateModuleScript<{ lintableFiles: string[]; jestArgs: string[] }>(`
   import { buildValidationPlan } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
   process.stdout.write(JSON.stringify(buildValidationPlan(['src/lib/deleted.ts'], () => false)));
  `);
		expect(result.lintableFiles).toEqual([]);
		expect(result.jestArgs).toEqual(['exec', 'jest']);
		const args = evaluateModuleScript<string[]>(`
   import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
   process.stdout.write(JSON.stringify(buildRelatedTestArgs(['tests/e2e/example.spec.ts'], () => true)));
  `);
		expect(args).toEqual([]);
		const deletedE2eArgs = evaluateModuleScript<string[]>(`
   import { buildRelatedTestArgs } from ${JSON.stringify(RELATED_TEST_MODULE)};
   process.stdout.write(JSON.stringify(buildRelatedTestArgs(['tests/e2e/example.spec.ts'], () => false)));
  `);
		expect(deletedE2eArgs).toEqual([]);
		const e2ePlan = evaluateModuleScript<{ relatedTestSources: string[] }>(`
   import { buildValidationPlan } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
   process.stdout.write(JSON.stringify(buildValidationPlan(['tests/e2e/example.spec.ts'], () => true)));
  `);
		expect(e2ePlan.relatedTestSources).toEqual([]);
	});
});

describe('Preview approval hash guard trigger', () => {
	it('runs the advisory guard for provisioning changes and passes only owned files', () => {
		const args = evaluateModuleScript<Array<string[] | null>>(`
			import { releaseHashGuardArgs } from ${JSON.stringify(VALIDATION_RUNNER_MODULE)};
			process.stdout.write(JSON.stringify([
				releaseHashGuardArgs(['src/components/Card.astro', 'README.md']),
				releaseHashGuardArgs(['scripts/provision/invitation-package.ts']),
				releaseHashGuardArgs([
					'scripts/provision/invitations/renata.ts',
					'src/assets/invitations/renata/hero.webp',
					'src/lib/intake/schemas/draft.ts',
				]),
			]));
		`);

		expect(args).toEqual([
			null,
			['invitation:hash-baseline'],
			[
				'invitation:hash-baseline',
				'--files',
				'scripts/provision/invitations/renata.ts,src/assets/invitations/renata/hero.webp',
			],
		]);
	});
});

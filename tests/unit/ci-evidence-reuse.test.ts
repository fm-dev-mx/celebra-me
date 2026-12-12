import {
	isVersionOnlyBump,
	isVersionOnlyPackageChange,
} from '../../scripts/ops/version-bump-scope.ts';
import {
	assessBumpEvidence,
	assessEvidenceReuse,
	type BumpEvidenceRequest,
	ineligibilityReason,
	isPromotionHeadRef,
	REQUIRED_SOURCE_JOBS,
	type EvidenceRequest,
	type SourceRun,
} from '../../scripts/ops/ci-evidence-reuse.ts';

const HEAD_SHA = 'a'.repeat(40);
const TREE_SHA = 'b'.repeat(40);

const request: EvidenceRequest = {
	eventName: 'pull_request',
	repository: 'owner/repository',
	headRef: 'develop',
	headRepository: 'owner/repository',
	headSha: HEAD_SHA,
	headTreeSha: TREE_SHA,
	mergeTreeSha: TREE_SHA,
};

function sourceRun(overrides: Partial<SourceRun> = {}): SourceRun {
	return {
		id: 100,
		event: 'push',
		headBranch: 'develop',
		headSha: HEAD_SHA,
		headRepository: 'owner/repository',
		conclusion: 'success',
		jobs: REQUIRED_SOURCE_JOBS.map((name) => ({ name, conclusion: 'success' })),
		...overrides,
	};
}

describe('CI evidence reuse', () => {
	it('reuses a complete integration run when the merge candidate holds the same tree', () => {
		expect(assessEvidenceReuse(request, [sourceRun()])).toEqual({
			reuse: true,
			reason: `Tree ${TREE_SHA} was validated by integration run 100.`,
			sourceRunId: 100,
		});
	});

	it('prefers the newest qualifying run', () => {
		const decision = assessEvidenceReuse(request, [
			sourceRun({ id: 100 }),
			sourceRun({ id: 300, conclusion: 'failure' }),
			sourceRun({ id: 200 }),
		]);
		expect(decision.sourceRunId).toBe(200);
	});

	it.each([
		['another event', { eventName: 'push' }],
		['a head outside the integration branch', { headRef: 'dependabot/npm_and_yarn/example' }],
		['a head from another repository', { headRepository: 'fork/repository' }],
		['an abbreviated head SHA', { headSha: 'aaaaaaa' }],
		['a missing tree identity', { mergeTreeSha: '' }],
		['a merge candidate with a different tree', { mergeTreeSha: 'c'.repeat(40) }],
	])('declines %s', (_label, overrides) => {
		const decision = assessEvidenceReuse({ ...request, ...overrides }, [sourceRun()]);
		expect(decision.reuse).toBe(false);
		expect(decision.sourceRunId).toBeNull();
	});

	it.each([
		['no run', []],
		['a failed run', [sourceRun({ conclusion: 'failure' })]],
		['an unfinished run', [sourceRun({ conclusion: null })]],
		['a run for another commit', [sourceRun({ headSha: 'd'.repeat(40) })]],
		['a pull request run', [sourceRun({ event: 'pull_request' })]],
		['a run on another branch', [sourceRun({ headBranch: 'main' })]],
		['a run from another repository', [sourceRun({ headRepository: 'fork/repository' })]],
		[
			'a run that skipped a tier',
			[
				sourceRun({
					jobs: REQUIRED_SOURCE_JOBS.map((name) => ({
						name,
						conclusion: name === 'Application / browser' ? 'skipped' : 'success',
					})),
				}),
			],
		],
		[
			'a run missing a tier',
			[
				sourceRun({
					jobs: REQUIRED_SOURCE_JOBS.filter((name) => name !== 'Application / unit').map(
						(name) => ({ name, conclusion: 'success' }),
					),
				}),
			],
		],
	])('declines %s as integration evidence', (_label, runs) => {
		expect(assessEvidenceReuse(request, runs).reuse).toBe(false);
	});

	it('reports why a pull request is not a reuse candidate', () => {
		expect(ineligibilityReason(request)).toBeNull();
		expect(ineligibilityReason({ ...request, headRef: 'fix/example' })).toBe(
			'Pull request head is not develop or a candidate/* branch.',
		);
		expect(ineligibilityReason({ ...request, repository: '', headRepository: '' })).toBe(
			'Pull request head is outside this repository.',
		);
	});

	it('reuses the develop push run for a candidate branch fixed on that develop SHA', () => {
		const candidate = { ...request, headRef: 'candidate/v0.52.0' };
		expect(ineligibilityReason(candidate)).toBeNull();
		expect(assessEvidenceReuse(candidate, [sourceRun()])).toEqual(
			expect.objectContaining({ reuse: true, sourceRunId: 100 }),
		);
	});

	it('declines a candidate whose head has no complete develop push run', () => {
		const candidate = { ...request, headRef: 'candidate/v0.52.0' };
		expect(
			assessEvidenceReuse(candidate, [sourceRun({ headBranch: 'candidate/v0.52.0' })]).reuse,
		).toBe(false);
		expect(assessEvidenceReuse(candidate, [sourceRun({ headSha: 'c'.repeat(40) })]).reuse).toBe(
			false,
		);
	});

	it.each([
		['develop', true],
		['candidate/v0.52.0', true],
		['candidate/', false],
		['feat/candidate/v0.52.0', false],
		['main', false],
	])('treats %s as a promotion head: %s', (headRef, expected) => {
		expect(isPromotionHeadRef(headRef)).toBe(expected);
	});
});

describe('CI evidence reuse for a release bump', () => {
	const pkg = (version: string, extra: Record<string, unknown> = {}): string =>
		JSON.stringify({ name: 'app', version, scripts: { build: 'astro build' }, ...extra });
	const reader =
		(base: string, head: string) =>
		(ref: string): string | null =>
			ref === 'base' ? base : ref === 'head' ? head : null;
	const bumpPaths = [
		'package.json',
		'CHANGELOG.md',
		'scripts/provision/release-hash-baseline.json',
	];
	const bump: BumpEvidenceRequest = {
		eventName: 'pull_request',
		repository: 'owner/repository',
		refName: 'develop',
		headRepository: 'owner/repository',
		parentSha: HEAD_SHA,
		versionOnly: true,
	};

	it('classifies a version, changelog and baseline diff as reusable', () => {
		expect(
			isVersionOnlyBump(bumpPaths, reader(pkg('1.0.0'), pkg('1.1.0')), 'base', 'head'),
		).toBe(true);
		expect(isVersionOnlyBump(['CHANGELOG.md'], () => null, 'base', 'head')).toBe(true);
	});

	it('rejects a dependency or script change in package.json', () => {
		const withDependency = pkg('1.1.0', { dependencies: { left: '1.0.0' } });
		expect(
			isVersionOnlyBump(bumpPaths, reader(pkg('1.0.0'), withDependency), 'base', 'head'),
		).toBe(false);
		expect(isVersionOnlyPackageChange(pkg('1.0.0'), pkg('1.0.0', { scripts: {} }))).toBe(false);
	});

	it.each([
		['a source file', ['package.json', 'src/pages/index.astro']],
		['a workflow', ['CHANGELOG.md', '.github/workflows/commit-validation.yml']],
		['the lockfile', ['package.json', 'pnpm-lock.yaml']],
		['an empty diff', []],
		['an unavailable diff', null],
	])('rejects a diff with %s', (_label, paths) => {
		expect(isVersionOnlyBump(paths, reader(pkg('1.0.0'), pkg('1.1.0')), 'base', 'head')).toBe(
			false,
		);
	});

	it('rejects unreadable or invalid package.json', () => {
		expect(isVersionOnlyBump(bumpPaths, () => null, 'base', 'head')).toBe(false);
		expect(isVersionOnlyPackageChange('{', pkg('1.0.0'))).toBe(false);
	});

	it('reuses the develop push run of the parent for a pull request and a push', () => {
		expect(assessBumpEvidence(bump, [sourceRun()])).toEqual(
			expect.objectContaining({ reuse: true, sourceRunId: 100 }),
		);
		expect(assessBumpEvidence({ ...bump, eventName: 'push' }, [sourceRun()]).reuse).toBe(true);
	});

	it.each([
		['a diff that is not only a bump', { versionOnly: false }],
		['a base other than develop', { refName: 'main' }],
		['a fork head', { headRepository: 'fork/repository' }],
		['an abbreviated parent', { parentSha: 'aaaaaaa' }],
		['another event', { eventName: 'workflow_dispatch' }],
	])('declines %s', (_label, overrides) => {
		expect(assessBumpEvidence({ ...bump, ...overrides }, [sourceRun()]).reuse).toBe(false);
	});

	it('declines when the parent has no complete successful run', () => {
		expect(assessBumpEvidence(bump, []).reuse).toBe(false);
		expect(assessBumpEvidence(bump, [sourceRun({ conclusion: 'failure' })]).reuse).toBe(false);
		expect(assessBumpEvidence(bump, [sourceRun({ headSha: 'd'.repeat(40) })]).reuse).toBe(
			false,
		);
	});
});

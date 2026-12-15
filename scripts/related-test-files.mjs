#!/usr/bin/env node
/**
 * related-test-files.mjs
 *
 * Single source of truth for the changed files passed to Jest
 * `--findRelatedTests`.
 *
 * Public API:
 *   getRelatedTestSourceFiles(changedFiles: string[]): string[]
 *     - Returns changed JavaScript, TypeScript, and Astro source files.
 *     - Directly changed test files remain in the list so Jest runs them.
 *     - Missing paths are excluded (for example, deleted working-tree files).
 */

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const SOURCE_PATTERN = /\.(?:ts|tsx|js|jsx|mjs|cjs|astro)$/u;

/**
 * Contract tests that read these inputs from disk instead of importing them. The import graph can
 * never select them, so the input kind does; each entry runs in seconds.
 */
const CONTRACT_TESTS_BY_INPUT = [
	{
		pattern: /^\.agent\/kinds\/.*\.yaml$/u,
		tests: [
			'tests/unit/board-task-kinds.test.ts',
			'tests/unit/board-prompt.test.ts',
			'tests/unit/board-return-contract.test.ts',
			'tests/unit/validate-structure-script.test.ts',
		],
	},
	{
		pattern:
			/^(?:src\/components\/common\/ConsentBanner\.astro|src\/styles\/components\/_consent-banner\.scss)$/u,
		tests: ['tests/unit/consent-banner-styles.test.ts'],
	},
	{
		pattern: /^src\/styles\/.*\.scss$/u,
		tests: [
			'tests/unit/editorial-cover-reveal-contract.test.ts',
			'tests/unit/envelope-tier-selection.test.ts',
			'tests/unit/gallery-microinteractions.test.ts',
			'tests/unit/gallery-single-style-contract.test.ts',
			'tests/unit/header-navigation.test.ts',
			'tests/unit/invitation-profile-boundary.test.ts',
			'tests/unit/landing-promo-literals.test.ts',
			'tests/unit/presentation-option-portability.test.ts',
			'tests/unit/style-boundaries.test.ts',
		],
	},
	{
		// Client compositions live beside their profile, outside src/styles, and are measured
		// (600-line cap, token-only declarations) by these tests rather than imported by them.
		pattern: /^src\/invitations\/clients\/.*\.scss$/u,
		tests: [
			'tests/unit/composition-contract.test.ts',
			'tests/unit/invitation-profile-boundary.test.ts',
			'tests/unit/presentation-option-portability.test.ts',
			'tests/unit/style-boundaries.test.ts',
		],
	},
	{
		pattern: /^supabase\/migrations\/.*\.sql$/u,
		tests: [
			'tests/unit/commercial-capi-readiness-migration.test.ts',
			'tests/unit/db-permissions.test.ts',
			'tests/unit/invitations-domain-migration.test.ts',
			'tests/unit/migration-safety.test.ts',
			'tests/unit/mutation-receipt-lock-serialization-migration.test.ts',
			'tests/unit/resumable-mutations-migration.test.ts',
			'tests/unit/public-guest-rsvp-boundary-migration.test.ts',
			'tests/unit/rsvp-attendee-limit-migration.test.ts',
		],
	},
	{
		pattern: /\.astro$/u,
		tests: [
			'tests/unit/celestial-conversion-content.test.ts',
			'tests/unit/editorial-cover-reveal-contract.test.ts',
			'tests/unit/env-contract.test.ts',
			'tests/unit/gallery-commercial-slot.test.ts',
			'tests/unit/gallery-microinteractions.test.ts',
			'tests/unit/gallery-presentation.test.ts',
			'tests/unit/header-navigation.test.ts',
			'tests/unit/invitation-architecture-boundaries.test.ts',
			'tests/unit/landing-copy-register.test.ts',
			'tests/unit/landing-promo-literals.test.ts',
			'tests/unit/presentation-option-portability.test.ts',
			'tests/unit/private-cache-contract.test.ts',
			'tests/unit/reveal-gate-automation-contract.test.ts',
			'tests/unit/routing-security-rejection.test.ts',
			'tests/unit/style-boundaries.test.ts',
			'tests/unit/variant-governance.test.ts',
			'tests/unit/venue-map-illustration.test.ts',
		],
	},
];

/** Contract tests selected by the kind of changed input (missing test files are skipped). */
/** @public Imported by tests through a child process. */
export function getContractTestsForInputs(changedFiles, pathExists = existsSync) {
	const selected = new Set();
	for (const file of changedFiles) {
		for (const { pattern, tests } of CONTRACT_TESTS_BY_INPUT) {
			if (!pattern.test(file)) continue;
			for (const test of tests) if (pathExists(test)) selected.add(test);
		}
	}
	return [...selected].sort();
}

export function getRelatedTestSourceFiles(changedFiles, pathExists = existsSync) {
	return [
		...new Set(changedFiles.filter((file) => SOURCE_PATTERN.test(file) && pathExists(file))),
	];
}

function withoutVersionKey(jsonText) {
	const parsed = JSON.parse(jsonText);
	delete parsed.version;
	return JSON.stringify(parsed);
}

/**
 * True when the staged package.json differs from HEAD only by its "version" key (a release bump).
 * Any read or parse failure answers false, so the full suite still runs.
 */
export function isStagedVersionOnlyPackageChange() {
	try {
		const git = (ref) =>
			execFileSync('git', ['show', ref], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore'],
			});
		return (
			withoutVersionKey(git(':package.json')) === withoutVersionKey(git('HEAD:package.json'))
		);
	} catch {
		return false;
	}
}

/**
 * Deleted sources and data/config inputs have no reliable import graph.
 * `isVersionOnlyPackageChange` is opt-in (the commit hook passes the staged check): working-tree
 * callers cannot compare the index, so by default package.json always needs the full suite.
 */
export function buildRelatedTestArgs(
	changedFiles,
	pathExists = existsSync,
	isVersionOnlyPackageChange = () => false,
) {
	const files = [...new Set(changedFiles.map((file) => file.replaceAll('\\', '/')))];
	const versionOnlyPackage = files.includes('package.json') && isVersionOnlyPackageChange();
	const needsFullSuite = files.some(
		(file) =>
			(/\.(?:json|ya?ml)$/u.test(file) &&
				!(versionOnlyPackage && file === 'package.json') &&
				!/^\.agent\/kinds\/.*\.yaml$/u.test(file) &&
				!file.startsWith('docs/') &&
				file !== 'tests/e2e/visual-baselines/manifest.json' &&
				!/^tests\/e2e\/visual-baselines\/demos\/[^/]+\.json$/u.test(file)) ||
			(SOURCE_PATTERN.test(file) && !file.startsWith('tests/e2e/') && !pathExists(file)),
	);
	if (needsFullSuite) return ['exec', 'jest'];
	const sources = getRelatedTestSourceFiles(files, pathExists).filter(
		(file) => !file.startsWith('tests/e2e/'),
	);
	// A test path is related to itself, so contract tests ride along as plain inputs.
	const inputs = [...new Set([...sources, ...getContractTestsForInputs(files, pathExists)])];
	return inputs.length
		? ['exec', 'jest', '--findRelatedTests', '--passWithNoTests', ...inputs]
		: [];
}

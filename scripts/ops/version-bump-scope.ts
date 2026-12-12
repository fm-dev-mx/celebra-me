import { execFileSync } from 'node:child_process';
import { normalizeVisualPath } from './visual-impact.ts';

/**
 * The «version only» rule: a release bump changes nothing but the package version, its changelog
 * entry and the release hash baseline. CI treats such a diff as reusable evidence instead of
 * running the application tiers again, so the rule is deliberately narrow.
 */
export const VERSION_BUMP_PATHS = [
	'package.json',
	'CHANGELOG.md',
	'scripts/provision/release-hash-baseline.json',
] as const;

const PACKAGE_PATH = 'package.json';

export type PackageReader = (ref: string) => string | null;

/** True when both package.json texts are equal once the top-level `version` key is removed. */
export function isVersionOnlyPackageChange(baseText: string, headText: string): boolean {
	try {
		const base = JSON.parse(baseText) as Record<string, unknown>;
		const head = JSON.parse(headText) as Record<string, unknown>;
		if (!base || !head || Array.isArray(base) || Array.isArray(head)) return false;
		if (typeof base.version !== 'string' || typeof head.version !== 'string') return false;
		delete base.version;
		delete head.version;
		return JSON.stringify(base) === JSON.stringify(head);
	} catch {
		return false;
	}
}

/**
 * True when every changed path is a version bump path and package.json, if changed, differs only
 * in its `version`. An empty diff is not a bump.
 */
export function isVersionOnlyBump(
	changedPaths: string[] | null,
	readPackage: PackageReader,
	baseRef: string,
	headRef: string,
): boolean {
	if (!Array.isArray(changedPaths) || changedPaths.length === 0) return false;
	const paths = [...new Set(changedPaths.map(normalizeVisualPath))];
	if (!paths.every((path) => (VERSION_BUMP_PATHS as readonly string[]).includes(path)))
		return false;
	if (!paths.includes(PACKAGE_PATH)) return true;
	const base = readPackage(baseRef);
	const head = readPackage(headRef);
	return base !== null && head !== null && isVersionOnlyPackageChange(base, head);
}

/**
 * Drops package.json from a diff when it changed only its `version`; every other path, and a
 * package.json whose dependencies or scripts changed, stays.
 */
export function withoutVersionOnlyPackage(
	changedPaths: string[],
	readPackage: PackageReader,
	baseRef: string,
	headRef: string,
): string[] {
	if (!changedPaths.map(normalizeVisualPath).includes(PACKAGE_PATH)) return changedPaths;
	const base = readPackage(baseRef);
	const head = readPackage(headRef);
	if (base === null || head === null || !isVersionOnlyPackageChange(base, head))
		return changedPaths;
	return changedPaths.filter((path) => normalizeVisualPath(path) !== PACKAGE_PATH);
}

/** Reads package.json at a git ref; null when unreadable. */
export function readPackageAtRef(ref: string): string | null {
	try {
		return execFileSync('git', ['show', `${ref}:${PACKAGE_PATH}`], { encoding: 'utf8' });
	} catch {
		return null;
	}
}

/** Paths changed between two commits; null when the diff is unavailable. */
export function diffPaths(baseRef: string, headRef: string): string[] | null {
	try {
		return execFileSync(
			'git',
			['diff', '--name-only', '--diff-filter=ACMRD', baseRef, headRef],
			{ encoding: 'utf8' },
		)
			.trim()
			.split(/\r?\n/u)
			.filter(Boolean);
	} catch {
		return null;
	}
}

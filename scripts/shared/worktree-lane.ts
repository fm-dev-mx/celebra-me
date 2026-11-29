/**
 * Persistent worktree lane detection for Celebra-me.
 * Path/lane identity is never authorization for mutations.
 *
 * Canonical layout (parent directory is machine-local; tooling derives paths):
 *   <parent>/
 *   ├── <repo>/                   (repo root / Integration lane, Win + F5)
 *   └── <repo>-worktrees/         (external worktree root)
 *       ├── f11-preview/          (fixed lane, Win + F11)
 *       ├── f12-release/          (fixed lane, Win + F12)
 *       ├── prod-release/         (production worktree, no key)
 *       └── <agent>/              (claude | codex | gemini)
 *           ├── T<n>-<slug>/      (task lane, one per task)
 *           └── revision-T<n>/    (review lane of task T<n>)
 *
 * `.agent/carriles.json` lists the fixed lanes: `carriles` gives each lane's id,
 * folder, port, key (`tecla`, only for `fNN-*` ids), name and runtime (`entorno`).
 * `carrilesRetirados` lists folders that stay on disk but take no tasks (detected
 * as `unknown`, so the guards refuse sessions there). Task and review lanes are
 * not listed: the folder pattern above is the rule, and the board creates them at
 * claim and removes them when the task closes. Their dev-server port comes from
 * the task number (see `getWorktreeDevServerPort`). Integration is not a board
 * lane and stays here. Win + F4 opens the separate board project (`tablero`), not
 * a lane. Any other folder under `<repo>-worktrees/` is not a lane: change
 * `.agent/carriles.json` in a pull request instead.
 */

import { execSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import laneFile from '../../.agent/carriles.json' with { type: 'json' };

export type WorktreeRuntimeDefault = 'local' | 'preview';

interface WorktreeLaneEntry {
	readonly id: string;
	/** Function key that opens the lane (Win + F<key>); null for lanes without one. */
	readonly key: number | null;
	/** Stable Astro/Vite dev server port. */
	readonly port: number;
	/** Segment name under the external worktree root (null for Integration). */
	readonly segment: string | null;
	readonly displayName: string;
	readonly runtimeDefault: WorktreeRuntimeDefault;
}

interface BoardLaneConfig {
	id?: unknown;
	carpeta?: unknown;
	puerto?: unknown;
	tecla?: unknown;
	nombre?: unknown;
	entorno?: unknown;
}

const INTEGRATION_LANE: WorktreeLaneEntry = Object.freeze({
	id: 'integration',
	key: 5,
	port: 4321,
	segment: null,
	displayName: 'Integration',
	runtimeDefault: 'local',
});

/** Only `fNN-*` lanes have a function key; `prod-release` has none. */
const KEYED_LANE_PATTERN = /^f\d{2}-[a-z0-9-]+$/;
const LANE_ID_PATTERN = /^(?:f\d{2}-[a-z0-9-]+|prod-release)$/;

/** Agents that own a folder of task and review lanes under `<repo>-worktrees/`. */
export const TASK_LANE_AGENTS = ['claude', 'codex', 'gemini'] as const;
const TASK_LANE_PATH = new RegExp(
	`^(${TASK_LANE_AGENTS.join('|')})/(t(\\d+)-[a-z0-9][a-z0-9-]*|revision-t(\\d+))(?:/|$)`,
);
const TASK_LANE_ID =
	/^(?:claude|codex|gemini)\/(?:T(\d+)-[A-Za-z0-9][A-Za-z0-9-]*|revision-T(\d+))$/;
/** Task lanes use ports 4400-5399 and review lanes 5400-6399, by task number modulo 1000. */
const TASK_PORT_BASE = 4400;
const REVIEW_PORT_BASE = 5400;

function laneConfigError(detail: string): Error {
	return new Error(`Invalid lane config in .agent/carriles.json: ${detail}`);
}

function parseBoardLane(raw: BoardLaneConfig, index: number): WorktreeLaneEntry {
	const { id, carpeta, puerto, tecla, nombre, entorno } = raw;
	if (typeof id !== 'string' || !LANE_ID_PATTERN.test(id)) {
		throw laneConfigError(
			`carriles[${index}].id must look like "f11-preview" or "prod-release"`,
		);
	}
	if (typeof carpeta !== 'string' || basename(carpeta.replaceAll('\\', '/')) !== id) {
		throw laneConfigError(`carriles[${index}].carpeta must end in "${id}"`);
	}
	const keyed = KEYED_LANE_PATTERN.test(id);
	if (!Number.isInteger(puerto)) {
		throw laneConfigError(`carriles[${index}] needs an integer "puerto"`);
	}
	if (keyed ? !Number.isInteger(tecla) : tecla !== undefined) {
		throw laneConfigError(
			keyed
				? `carriles[${index}] needs an integer "tecla"`
				: `carriles[${index}] takes no "tecla" (only fNN lanes have a key)`,
		);
	}
	if (typeof nombre !== 'string' || !nombre.trim()) {
		throw laneConfigError(`carriles[${index}].nombre is required`);
	}
	if (entorno !== 'local' && entorno !== 'preview') {
		throw laneConfigError(`carriles[${index}].entorno must be "local" or "preview"`);
	}
	return Object.freeze({
		id,
		key: keyed ? (tecla as number) : null,
		port: puerto as number,
		segment: id,
		displayName: nombre,
		runtimeDefault: entorno,
	});
}

function assertUnique(lanes: readonly WorktreeLaneEntry[], field: 'key' | 'port'): void {
	const seen = new Set<number>();
	for (const lane of lanes) {
		const value = lane[field];
		if (value === null) continue;
		if (seen.has(value)) throw laneConfigError(`duplicate ${field} ${value}`);
		seen.add(value);
	}
}

function loadLaneConfig(config: { carriles?: unknown; carrilesRetirados?: unknown }): {
	lanes: readonly WorktreeLaneEntry[];
	retired: readonly string[];
} {
	if (!Array.isArray(config.carriles)) throw laneConfigError('"carriles" must be an array');
	const lanes = [
		INTEGRATION_LANE,
		...config.carriles.map((raw: BoardLaneConfig, index) => parseBoardLane(raw, index)),
	];
	assertUnique(lanes, 'key');
	assertUnique(lanes, 'port');
	const retired = config.carrilesRetirados ?? [];
	if (!Array.isArray(retired) || retired.some((segment) => typeof segment !== 'string')) {
		throw laneConfigError('"carrilesRetirados" must be an array of folder names');
	}
	const live = retired.find((segment) => lanes.some((lane) => lane.segment === segment));
	if (live) throw laneConfigError(`"${live}" is both a lane and retired`);
	return { lanes: Object.freeze(lanes), retired: Object.freeze([...retired]) };
}

const LANE_CONFIG = loadLaneConfig(laneFile);

/** Integration first, then the board lanes in `.agent/carriles.json` order. */
export const WORKTREE_LANES: readonly WorktreeLaneEntry[] = LANE_CONFIG.lanes;

/** Folders kept under `<repo>-worktrees/` that take no tasks (`carrilesRetirados`). */
export const RETIRED_LANE_SEGMENTS: readonly string[] = LANE_CONFIG.retired;

export type KnownWorktreeLaneId = string;
export type WorktreeLaneId = KnownWorktreeLaneId | 'unknown';

export interface WorktreeLaneDefinition {
	id: WorktreeLaneId;
	/** Function key (Win + F<key>); null for agent lanes and the unknown lane. */
	key: number | null;
	displayName: string;
	runtimeDefault: WorktreeRuntimeDefault;
	/** Segment name under the external worktree root (null for Integration). */
	segment: string | null;
}

// 4399: never collides with a fixed lane (4321, 4331, 4332, 4336), the task-lane
// range (4400-6399) or the typical 4324 fallback; surface the non-canonical cwd via detectWorktreeLane callers.
const UNKNOWN_LANE_PORT = 4399;

/**
 * Stable Astro/Vite ports per lane, derived from WORKTREE_LANES, so parallel
 * worktrees do not share :4321 and then 403 `/@fs/` asset requests that encode
 * another worktree's absolute path. Integration keeps 4321; each board lane uses its `puerto`.
 *
 * Override with PORT or ASTRO_PORT when needed (tests, one-off binds).
 */
export const WORKTREE_DEV_SERVER_PORTS: Readonly<Record<WorktreeLaneId, number>> = Object.freeze({
	...Object.fromEntries(WORKTREE_LANES.map((lane) => [lane.id, lane.port])),
	unknown: UNKNOWN_LANE_PORT,
});

/**
 * Port of a task or review lane from its id (`claude/T12-slug`, `codex/revision-T12`):
 * 4400 + n % 1000 for a task lane, 5400 + n % 1000 for a review lane. Two tasks whose
 * numbers differ by a multiple of 1000 would share a port; override with PORT.
 */
function taskLanePort(laneId: string): number | null {
	const match = TASK_LANE_ID.exec(laneId);
	if (!match) return null;
	if (match[1] !== undefined) return TASK_PORT_BASE + (Number(match[1]) % 1000);
	return REVIEW_PORT_BASE + (Number(match[2]) % 1000);
}

/** True for a task or review lane id such as `claude/T12-slug` or `codex/revision-T12`. */
export function isTaskLaneId(laneId: string): boolean {
	return TASK_LANE_ID.test(laneId);
}

export function getWorktreeDevServerPort(laneId: WorktreeLaneId): number {
	return WORKTREE_DEV_SERVER_PORTS[laneId] ?? taskLanePort(laneId) ?? UNKNOWN_LANE_PORT;
}

/**
 * Returns the canonical external worktree root path based on the repo root.
 * Convention: sibling directory named `<repo-dir-name>-worktrees`.
 * Example: `<parent>/<repo>` → `<parent>/<repo>-worktrees`
 */
export function getExternalWorktreeRoot(repoRoot: string): string {
	const resolved = resolve(repoRoot).replaceAll('\\', '/');
	const parent = dirname(resolved);
	const dirName = basename(resolved);
	return resolve(parent, `${dirName}-worktrees`);
}

/**
 * Returns the canonical lane path for a lane entry.
 * Integration returns the repo root; the other lanes return paths under
 * the external worktree root.
 */
function getExpectedLanePath(lane: WorktreeLaneEntry, repoRoot: string): string {
	if (!lane.segment) return resolve(repoRoot);
	const externalRoot = getExternalWorktreeRoot(repoRoot);
	return resolve(externalRoot, lane.segment);
}

/**
 * Resolve the true repository root regardless of which worktree we run from.
 * Uses `git rev-parse --git-common-dir` which returns the main repo's `.git`
 * directory even when running from a linked worktree.
 */
export function findRepoRoot(cwd?: string): string {
	try {
		const commonDir = execSync('git rev-parse --git-common-dir', {
			cwd: cwd ?? process.cwd(),
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'ignore'],
			env: gitInspectionEnv(),
		}).trim();
		return resolve(cwd ?? process.cwd(), commonDir, '..');
	} catch {
		return resolve(cwd ?? process.cwd());
	}
}

/** Inspect the named cwd, even when invoked from a hook with inherited Git location variables. */
export function gitInspectionEnv(): NodeJS.ProcessEnv {
	const env = { ...process.env };
	for (const key of [
		'GIT_DIR',
		'GIT_WORK_TREE',
		'GIT_COMMON_DIR',
		'GIT_INDEX_FILE',
		'GIT_OBJECT_DIRECTORY',
		'GIT_ALTERNATE_OBJECT_DIRECTORIES',
	])
		delete env[key];
	return env;
}

// ─── Detection helpers (extracted for complexity limits) ───────────────────────

function toDefinition(lane: WorktreeLaneEntry): WorktreeLaneDefinition {
	return {
		id: lane.id as KnownWorktreeLaneId,
		key: lane.key,
		displayName: lane.displayName,
		runtimeDefault: lane.runtimeDefault,
		segment: lane.segment,
	};
}

function unknownLane(): WorktreeLaneDefinition {
	return {
		id: 'unknown',
		key: null,
		displayName: 'Unknown worktree',
		runtimeDefault: 'local',
		segment: null,
	};
}

/** Task lane `<agent>/T<n>-<slug>` or review lane `<agent>/revision-T<n>`, read from the path under the external root. */
function taskLaneFromRest(rest: string): WorktreeLaneEntry | null {
	const match = TASK_LANE_PATH.exec(rest);
	if (!match) return null;
	const [, agent, folder, taskNumber] = match;
	const id = `${agent}/${folder.replace(/^t/, 'T').replace(/^revision-t/, 'revision-T')}`;
	return Object.freeze({
		id,
		key: null,
		port: taskLanePort(id) ?? UNKNOWN_LANE_PORT,
		segment: id,
		displayName: taskNumber ? `Task lane T${taskNumber}` : `Review lane ${id}`,
		runtimeDefault: 'local',
	});
}

function detectTaskLane(lower: string, externalRoots: string[]): WorktreeLaneEntry | null {
	const marker = '/celebra-me-worktrees/';
	const at = lower.lastIndexOf(marker);
	if (at >= 0) {
		const found = taskLaneFromRest(lower.slice(at + marker.length));
		if (found) return found;
	}
	for (const ext of externalRoots) {
		if (!lower.startsWith(`${ext}/`)) continue;
		const found = taskLaneFromRest(lower.slice(ext.length + 1));
		if (found) return found;
	}
	return null;
}

function detectExternalPath(lower: string, externalRoots: string[]): WorktreeLaneEntry | null {
	const taskLane = detectTaskLane(lower, externalRoots);
	if (taskLane) return taskLane;
	// Without a repo root hint, match the canonical sibling directory by exact segment.
	for (const lane of WORKTREE_LANES) {
		if (!lane.segment) continue;
		const laneDir = `/celebra-me-worktrees/${lane.segment.toLowerCase()}`;
		if (lower.endsWith(laneDir) || lower.includes(`${laneDir}/`)) {
			return lane;
		}
	}
	// Specific external root match
	for (const ext of externalRoots) {
		for (const lane of WORKTREE_LANES) {
			if (!lane.segment) continue;
			const expected = `${ext}/${lane.segment}`.toLowerCase();
			if (lower === expected || lower.startsWith(expected + '/')) {
				return lane;
			}
		}
	}
	return null;
}

export function detectWorktreeLane(
	cwd = process.cwd(),
	repoRootHint?: string,
): WorktreeLaneDefinition {
	const normalized = resolve(cwd).replaceAll('\\', '/');
	const lower = normalized.toLowerCase();

	// Check if exactly the repo root (Integration lane)
	const root = repoRootHint ? resolve(repoRootHint).replaceAll('\\', '/') : null;
	if (root && lower === root.toLowerCase()) {
		return toDefinition(WORKTREE_LANES[0]);
	}

	// Build external root candidates
	const externalRoots: string[] = [];
	if (root) {
		externalRoots.push(getExternalWorktreeRoot(root).replaceAll('\\', '/').toLowerCase());
	}

	// Check canonical external paths
	const externalMatch = detectExternalPath(lower, externalRoots);
	if (externalMatch) return toDefinition(externalMatch);

	// Fallback: Integration lane guess by basename. A `.git` file marks a linked
	// worktree (for example a tool-managed checkout), which is never Integration.
	const linkedWorktree = statSync(resolve(normalized, '.git'), {
		throwIfNoEntry: false,
	})?.isFile();
	if (basename(normalized).toLowerCase() === 'celebra-me' && !linkedWorktree) {
		return toDefinition(WORKTREE_LANES[0]);
	}

	return unknownLane();
}

export function listExpectedLanePaths(repoRoot: string): Array<{
	id: KnownWorktreeLaneId;
	key: number | null;
	displayName: string;
	runtimeDefault: WorktreeRuntimeDefault;
	port: number;
	path: string;
}> {
	return WORKTREE_LANES.map((lane) => ({
		id: lane.id,
		key: lane.key,
		displayName: lane.displayName,
		runtimeDefault: lane.runtimeDefault,
		port: lane.port,
		path: getExpectedLanePath(lane, repoRoot),
	}));
}

/**
 * Lane guard shared by the pre-commit hook and `git-safety start`: mutable work
 * runs only in a canonical lane, and Integration only on `develop`. Commits on
 * develop are refused everywhere except a merge completed in Integration; session
 * start on develop allows the authorized integration to begin. There is no
 * bypass: change .agent/carriles.json in a pull request when a task needs another lane.
 *
 * Returns null when allowed, otherwise the refusal message.
 */
export function checkLaneWorkPolicy(input: {
	lane: WorktreeLaneDefinition;
	branch: string | null;
	merging?: boolean;
	operation?: 'session' | 'commit';
}): string | null {
	const freeLanes = WORKTREE_LANES.filter((lane) => lane.segment)
		.map((lane) => (lane.key === null ? lane.segment : `${lane.segment} (Win + F${lane.key})`))
		.join(', ');
	const hint = `Request an explicit task assignment to a lane under <repo>-worktrees/: ${freeLanes}, or a task lane <agent>/T<n>-<slug> or review lane <agent>/revision-T<n> (agent: ${TASK_LANE_AGENTS.join(', ')}). Do not switch checkouts automatically.`;
	if (input.lane.id === 'unknown') {
		return `This checkout is not a canonical lane (lane: unknown). ${hint} Folders such as .claude/worktrees/* are for read-only subagents only.`;
	}
	if (input.lane.id === 'integration' && input.branch !== 'develop') {
		const branch = input.branch ?? 'detached HEAD';
		return `Integration (Win + F5) only takes commits on develop (current: ${branch}). ${hint}`;
	}
	if (input.lane.id === 'integration' && input.operation === 'commit' && !input.merging) {
		return `Integration only completes merges on develop; direct task commits are forbidden. ${hint}`;
	}
	if (
		input.lane.id !== 'integration' &&
		input.operation === 'commit' &&
		input.branch === 'develop'
	) {
		return 'Direct task commits on develop are forbidden. Create a task branch from develop in this lane.';
	}
	return null;
}

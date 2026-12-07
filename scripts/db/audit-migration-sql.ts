import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PROJECT_ROOT } from './db-workflow-lib.ts';

const MIGRATIONS_DIR = resolve(PROJECT_ROOT, 'supabase', 'migrations');

/** Sorted local migration file names and their version prefixes. */
export function listLocalMigrations(): { files: string[]; versions: string[] } {
	const files = readdirSync(MIGRATIONS_DIR)
		.filter((f) => f.endsWith('.sql'))
		.sort();
	return { files, versions: files.map((f) => f.split('_')[0]!) };
}

function stripSqlComments(sql: string): string {
	return sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
}

function unquotePublicName(name: string): string {
	return name
		.trim()
		.replace(/^(?:"?public"?)\./i, '')
		.replace(/^"([^"]+)"$/, '$1');
}

export function extractDroppedPoliciesFromSql(sql: string): Set<string> {
	const dropped = new Set<string>();
	const sanitizedSql = stripSqlComments(sql);
	const regex =
		/drop\s+policy\s+(?:if\s+exists\s+)?(?:"([^"]+)"|'([^']+)'|([^\s]+))\s+on\s+(?:(?:"?public"?)\.)?(?:"([^"]+)"|'([^']+)'|([^\s;]+))/gi;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(sanitizedSql)) !== null) {
		const policyName = match[1] ?? match[2] ?? match[3];
		const tableName = match[4] ?? match[5] ?? match[6];
		if (policyName && tableName) {
			dropped.add(`${tableName}:${policyName}`);
		}
	}
	return dropped;
}

/**
 * Relations (tables and views, public schema) that a migration drops. A pending contract
 * migration explains why the target still has them while the disposable reference does not.
 */
export function extractDroppedRelationsFromSql(sql: string): Set<string> {
	const dropped = new Set<string>();
	const sanitizedSql = stripSqlComments(sql);
	const regex =
		/drop\s+(?:table|view|materialized\s+view)\s+(?:if\s+exists\s+)?([^;]+?)\s*(?:cascade|restrict)?\s*;/gi;
	let match: RegExpExecArray | null;
	while ((match = regex.exec(sanitizedSql)) !== null) {
		for (const item of match[1]!.split(',')) {
			const name = unquotePublicName(item);
			if (name) dropped.add(name);
		}
	}
	return dropped;
}

/**
 * Columns (`table.column`, public schema) that a migration drops with `alter table ... drop
 * column`. Only explicit drops count: a pending contract migration explains why the target still
 * has them while the disposable reference does not.
 */
export function extractDroppedColumnsFromSql(sql: string): Set<string> {
	const dropped = new Set<string>();
	const sanitizedSql = stripSqlComments(sql);
	const alterRegex =
		/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?((?:"[^"]+"|[\w$]+)(?:\.(?:"[^"]+"|[\w$]+))?)\s+([^;]+);/gi;
	let alter: RegExpExecArray | null;
	while ((alter = alterRegex.exec(sanitizedSql)) !== null) {
		const tableName = unquotePublicName(alter[1]!);
		if (tableName.includes('.')) continue;
		const dropRegex =
			/(?:^|,)\s*drop\s+column\s+(?:if\s+exists\s+)?("[^"]+"|[\w$]+)\s*(?:cascade|restrict)?\s*(?=,|$)/gi;
		let drop: RegExpExecArray | null;
		while ((drop = dropRegex.exec(alter[2]!)) !== null) {
			dropped.add(`${tableName}.${unquotePublicName(drop[1]!)}`);
		}
	}
	return dropped;
}

export interface PendingDroppedObjects {
	policies: Set<string>;
	relations: Set<string>;
	columns: Set<string>;
}

export function loadPendingDroppedObjects(
	pendingVersions: readonly string[],
): PendingDroppedObjects {
	const dropped: PendingDroppedObjects = {
		policies: new Set(),
		relations: new Set(),
		columns: new Set(),
	};
	if (pendingVersions.length === 0) return dropped;
	const pendingSet = new Set(pendingVersions);
	const files = readdirSync(MIGRATIONS_DIR).filter((f) => {
		const version = f.split('_')[0];
		return version && pendingSet.has(version) && f.endsWith('.sql');
	});
	for (const file of files) {
		try {
			const content = readFileSync(resolve(MIGRATIONS_DIR, file), 'utf8');
			for (const key of extractDroppedPoliciesFromSql(content)) dropped.policies.add(key);
			for (const name of extractDroppedRelationsFromSql(content)) dropped.relations.add(name);
			for (const key of extractDroppedColumnsFromSql(content)) dropped.columns.add(key);
		} catch {
			// ignore read errors
		}
	}
	return dropped;
}

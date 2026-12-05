import { fetchRemoteMigrationVersions } from '../status-core/migration-history-reader.ts';
import { listLocalMigrations } from './audit-migration-sql.ts';

export interface MigrationParityResult {
	isAligned: boolean;
	pendingLocal: string[];
	extraRemote: string[];
	isReordered: boolean;
	hasDivergentHistory: boolean;
	errors: string[];
}

export function evaluateMigrationHistoryParity(
	expectedVersions: string[],
	remoteVersions: string[],
): MigrationParityResult {
	const expectedSet = new Set(expectedVersions);
	const remoteSet = new Set(remoteVersions);

	const pendingLocal = expectedVersions.filter((v) => !remoteSet.has(v));
	const extraRemote = remoteVersions.filter((v) => !expectedSet.has(v));

	let isReordered = false;
	for (let i = 1; i < remoteVersions.length; i++) {
		if (remoteVersions[i]! < remoteVersions[i - 1]!) {
			isReordered = true;
			break;
		}
	}

	const latestExpected = expectedVersions[expectedVersions.length - 1];
	const latestRemote = remoteVersions[remoteVersions.length - 1];
	const sameLatest = latestExpected !== undefined && latestExpected === latestRemote;
	const setsMatch = pendingLocal.length === 0 && extraRemote.length === 0;
	const hasDivergentHistory = (sameLatest && !setsMatch) || isReordered;

	const errors: string[] = [];

	if (pendingLocal.length > 0) {
		errors.push(
			`Pending local migrations not applied to remote (${pendingLocal.length}): ${pendingLocal.join(', ')}`,
		);
	}
	if (extraRemote.length > 0) {
		errors.push(
			`Remote database has extra migrations not found in local workspace (${extraRemote.length}): ${extraRemote.join(', ')}`,
		);
	}
	if (isReordered) {
		errors.push(`Remote migration history execution order is out of sequence / reordered.`);
	}
	if (hasDivergentHistory && pendingLocal.length === 0 && extraRemote.length === 0) {
		errors.push(`Remote migration history sequence diverges from local expected history.`);
	}

	const isAligned =
		pendingLocal.length === 0 &&
		extraRemote.length === 0 &&
		!isReordered &&
		!hasDivergentHistory;

	return {
		isAligned,
		pendingLocal,
		extraRemote,
		isReordered,
		hasDivergentHistory,
		errors,
	};
}

export function runMigrationsAudit(
	target: string,
	dbUrl: string,
): {
	remoteVersions: string[];
	extraRemoteCount: number;
	pendingLocal: string[];
	extraRemote: string[];
	isReordered: boolean;
	hasDivergentHistory: boolean;
	parityErrors: string[];
} {
	const { files: localMigrationFiles, versions: localVersions } = listLocalMigrations();

	const { remoteVersions, isUninitialized } = fetchRemoteMigrationVersions(dbUrl);

	const parity = evaluateMigrationHistoryParity(localVersions, remoteVersions);

	console.log(`Local migrations:  ${localVersions.length}`);
	console.log(`Remote migrations: ${remoteVersions.length}`);

	if (isUninitialized) {
		console.log(
			`ℹ️  Target database ${target.toUpperCase()} is uninitialized (0 remote migrations). All ${localVersions.length} local migrations are pending.`,
		);
	}

	if (parity.pendingLocal.length > 0) {
		console.log(
			`⚠️  Pending local migrations not applied to remote (${parity.pendingLocal.length}):`,
		);
		for (const v of parity.pendingLocal) {
			const filename = localMigrationFiles.find((f) => f.startsWith(v));
			console.log(`   - ${filename || v}`);
		}
	} else {
		console.log(`✅ No pending local migrations.`);
	}

	if (parity.extraRemote.length > 0) {
		console.error(
			`❌ ERROR: Remote database has migrations not found in local workspace (${parity.extraRemote.length}):`,
		);
		for (const v of parity.extraRemote) {
			console.error(`   - Version ${v}`);
		}
	}

	if (parity.isReordered) {
		console.error(
			`❌ ERROR: Remote migration execution order is reordered or out of sequence.`,
		);
	}

	if (parity.hasDivergentHistory) {
		console.error(
			`❌ ERROR: Remote migration history sequence diverges from expected local sequence.`,
		);
	}

	const latestLocal = localVersions[localVersions.length - 1];
	const latestRemote = remoteVersions[remoteVersions.length - 1];

	console.log(`Target database migration state: ${target.toUpperCase()}`);
	console.log(`Expected latest version: ${latestLocal || '(none)'}`);
	console.log(`Target latest version:   ${latestRemote || '(none)'}`);

	if (parity.isAligned) {
		console.log(
			`✅ ${target.toUpperCase()} database migration history is 100% aligned with local workspace.`,
		);
	}

	return {
		remoteVersions,
		extraRemoteCount: parity.extraRemote.length,
		pendingLocal: parity.pendingLocal,
		extraRemote: parity.extraRemote,
		isReordered: parity.isReordered,
		hasDivergentHistory: parity.hasDivergentHistory,
		parityErrors: parity.errors,
	};
}

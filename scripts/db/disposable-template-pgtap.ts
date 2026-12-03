/**
 * disposable-template-pgtap.ts — Template database caching & single-session pgTAP batch helpers
 *
 * Keeps `disposable-test-env.ts` concise while providing deterministic template
 * digest calculation, template clone/snapshot SQL builders, and batched pgTAP
 * execution with per-file reporting.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fail, runCommand } from './db-workflow-lib.ts';
import {
	assertCurrentDisposableMigrationProof,
	computeCurrentMigrationSetDigest,
	resetDisposableLiveStateCache,
	writeDisposableMigrationProof,
} from './disposable-migration-proof.ts';
import { DISPOSABLE_DB_URL, DISPOSABLE_TEST } from './db-target-config.ts';

export const MIGRATED_TEMPLATE_DB = 'celebra_migrated_template';
const TEMPLATE_CACHE_VERSION = 1;
const TEMPLATE_DIGEST_PREFIX = 'celebra_template_digest:';
const DISPOSABLE_MAINTENANCE_DB_URL =
	`postgresql://${DISPOSABLE_TEST.dbUser}:${DISPOSABLE_TEST.dbPassword}` +
	`@127.0.0.1:${DISPOSABLE_TEST.dbPort}/template1`;
const PGTAP_FILE_START_MARKER = '__CELEBRA_PGTAP_FILE_START__:';
const PGTAP_FILE_END_MARKER = '__CELEBRA_PGTAP_FILE_END__:';

export interface DisposableTemplateState {
	templateDigest: string;
	migrationVersions: string[];
}

export interface PgTapFileOutput {
	file: string;
	output: string;
	completed: boolean;
	tapFailed: boolean;
}

export function computeDisposableTemplateDigest(input: {
	migrationSetDigest: string;
	storageSchemaSql: string | null;
	authSchemaSql: string | null;
	seedDataSql: string | null;
}): string {
	const hash = createHash('sha256');
	hash.update(`template-v${TEMPLATE_CACHE_VERSION}\n`);
	hash.update(`migrations:${input.migrationSetDigest}\n`);
	for (const [label, content] of [
		['storage-schema', input.storageSchemaSql],
		['auth-schema', input.authSchemaSql],
		['seed-data', input.seedDataSql],
	] as const) {
		hash.update(`${label}:`);
		if (content === null) {
			hash.update('<missing>\n');
		} else {
			const normalized = content.replace(/\r\n/g, '\n');
			hash.update(`${normalized.length}\n${normalized}\n`);
		}
	}
	return hash.digest('hex');
}

export function formatTemplateComment(digest: string): string {
	return `${TEMPLATE_DIGEST_PREFIX}${digest}`;
}

export function parseTemplateComment(comment: string | null | undefined): string | null {
	const trimmed = comment?.trim() ?? '';
	if (!trimmed.startsWith(TEMPLATE_DIGEST_PREFIX)) return null;
	const digest = trimmed.slice(TEMPLATE_DIGEST_PREFIX.length).trim();
	return /^[0-9a-f]{64}$/i.test(digest) ? digest : null;
}

export function buildCloneFromTemplateSql(templateDb = MIGRATED_TEMPLATE_DB): string {
	const stagingDb = 'postgres_staging';
	const previousDb = 'postgres_previous';
	return [
		`drop database if exists ${stagingDb} with (force);`,
		`create database ${stagingDb} owner postgres template ${templateDb};`,
		`select pg_terminate_backend(pid) from pg_stat_activity where datname = 'postgres' and pid <> pg_backend_pid();`,
		`drop database if exists ${previousDb} with (force);`,
		// One transaction: a failed rename leaves the current database in place.
		'begin;',
		`alter database postgres rename to ${previousDb};`,
		`alter database ${stagingDb} rename to postgres;`,
		'commit;',
		`drop database ${previousDb} with (force);`,
	].join('\n');
}

export function buildCreateTemplateSql(digest: string, templateDb = MIGRATED_TEMPLATE_DB): string {
	const comment = formatTemplateComment(digest);
	return [
		`select pg_terminate_backend(pid) from pg_stat_activity where datname in ('postgres', '${templateDb}') and pid <> pg_backend_pid();`,
		`select exists (select 1 from pg_database where datname = '${templateDb}') as template_exists \\gset`,
		'\\if :template_exists',
		`alter database ${templateDb} with is_template = false;`,
		`drop database ${templateDb} with (force);`,
		'\\endif',
		`create database ${templateDb} template postgres;`,
		`alter database ${templateDb} with is_template = true;`,
		`comment on database ${templateDb} is '${comment}';`,
	].join('\n');
}

function readOptionalFile(filePath: string): string | null {
	return existsSync(filePath) ? readFileSync(filePath, 'utf8') : null;
}

export function getCurrentTemplateState(
	disposableDir: string,
	syntheticDataSqlPath: string,
): DisposableTemplateState {
	const migrationSet = computeCurrentMigrationSetDigest();
	const templateDigest = computeDisposableTemplateDigest({
		migrationSetDigest: migrationSet.digest,
		storageSchemaSql: readOptionalFile(resolve(disposableDir, 'storage-schema.sql')),
		authSchemaSql: readOptionalFile(resolve(disposableDir, 'auth-schema.sql')),
		seedDataSql: readOptionalFile(syntheticDataSqlPath),
	});
	return { templateDigest, migrationVersions: migrationSet.versions };
}

function probeMigratedTemplate(): { digest: string | null; backgroundWorkersUsePostgres: boolean } {
	const result = runCommand(
		'psql',
		[
			'--set',
			'ON_ERROR_STOP=1',
			'--tuples-only',
			'--no-align',
			'--field-separator',
			'|',
			'--dbname',
			DISPOSABLE_MAINTENANCE_DB_URL,
			'--command',
			`select coalesce(current_setting('pg_net.database_name', true), ''), coalesce(current_setting('cron.database_name', true), ''), coalesce((select shobj_description(oid, 'pg_database') from pg_database where datname = '${MIGRATED_TEMPLATE_DB}' and datistemplate = true), '');`,
		],
		{ throwOnError: false },
	);
	if (result.status !== 0) {
		return { digest: null, backgroundWorkersUsePostgres: false };
	}
	const [pgNetDb = '', cronDb = '', comment = ''] = result.stdout.trim().split('|');
	return {
		digest: parseTemplateComment(comment),
		backgroundWorkersUsePostgres: pgNetDb === 'postgres' || cronDb === 'postgres',
	};
}

function ensureBackgroundWorkersOffTargetDb(waitForReady: () => boolean): void {
	console.info(
		'Reconfiguring disposable pg_net/pg_cron background workers off postgres onto template1...',
	);
	const alterResult = runCommand(
		'psql',
		['--set', 'ON_ERROR_STOP=1', '--dbname', DISPOSABLE_MAINTENANCE_DB_URL],
		{
			input: [
				"alter system set pg_net.database_name = 'template1';",
				"alter system set cron.database_name = 'template1';",
			].join('\n'),
			throwOnError: false,
		},
	);
	if (alterResult.status !== 0) {
		console.error(alterResult.stderr);
		fail(`Failed to reconfigure disposable background workers (exit ${alterResult.status}).`);
	}
	const restartResult = runCommand('docker', ['restart', DISPOSABLE_TEST.containerName], {
		throwOnError: false,
	});
	if (restartResult.status !== 0) {
		console.error(restartResult.stderr);
		fail(`Failed to restart disposable container (exit ${restartResult.status}).`);
	}
	if (!waitForReady()) {
		fail('Database did not become ready in time after reconfiguring background workers.');
	}
}

function stopPostgrestIfRunning(postgrestContainer: string): void {
	const running = runCommand(
		'docker',
		['ps', '--filter', `name=${postgrestContainer}`, '--format', '{{.Names}}'],
		{ throwOnError: false },
	);
	if (running.stdout.trim() === postgrestContainer) {
		runCommand('docker', ['rm', '-f', postgrestContainer], { throwOnError: false });
	}
}

export function tryCloneFromMigratedTemplate(options: {
	state: DisposableTemplateState;
	postgrestContainer: string;
	waitForContainerReady: () => boolean;
	isDisposableDbReady: () => boolean;
	sleep: (ms: number) => void;
}): boolean {
	const { state, postgrestContainer, waitForContainerReady, isDisposableDbReady, sleep } =
		options;
	const probe = probeMigratedTemplate();
	if (probe.digest !== state.templateDigest) {
		if (probe.digest) {
			console.info(
				`Template ${MIGRATED_TEMPLATE_DB} is stale (stored=${probe.digest.slice(0, 12)}…, current=${state.templateDigest.slice(0, 12)}…); rebuilding from migrations…`,
			);
		} else {
			console.info(
				`Template ${MIGRATED_TEMPLATE_DB} not found; applying migrations and creating template…`,
			);
		}
		return false;
	}

	if (probe.backgroundWorkersUsePostgres) {
		ensureBackgroundWorkersOffTargetDb(waitForContainerReady);
	}
	console.info(
		`Cloning disposable database from template ${MIGRATED_TEMPLATE_DB} (digest=${state.templateDigest.slice(0, 12)}…)…`,
	);
	stopPostgrestIfRunning(postgrestContainer);
	const cloneResult = runCommand(
		'psql',
		['--set', 'ON_ERROR_STOP=1', '--dbname', DISPOSABLE_MAINTENANCE_DB_URL],
		{ input: buildCloneFromTemplateSql(), throwOnError: false },
	);
	if (cloneResult.status !== 0) {
		console.error(cloneResult.stderr);
		fail(`Cloning disposable database from template failed (exit ${cloneResult.status}).`);
	}
	const deadline = Date.now() + 15_000;
	while (Date.now() < deadline && !isDisposableDbReady()) {
		sleep(250);
	}
	if (!isDisposableDbReady()) {
		fail('Disposable database did not become ready after cloning from template.');
	}
	resetDisposableLiveStateCache();
	if (!assertCurrentDisposableMigrationProof().ok) {
		writeDisposableMigrationProof({
			appliedVersions: state.migrationVersions,
			maxVersion: null,
		});
	}
	console.info('Disposable database cloned from template.');
	return true;
}

export function createMigratedTemplateSnapshot(
	state: DisposableTemplateState,
	postgrestContainer: string,
	waitForContainerReady: () => boolean,
): void {
	// Workers connected to postgres on an older container would block the snapshot.
	if (probeMigratedTemplate().backgroundWorkersUsePostgres) {
		ensureBackgroundWorkersOffTargetDb(waitForContainerReady);
	}
	console.info(
		`Creating template database ${MIGRATED_TEMPLATE_DB} (digest=${state.templateDigest.slice(0, 12)}…)…`,
	);
	stopPostgrestIfRunning(postgrestContainer);
	const templateResult = runCommand(
		'psql',
		['--set', 'ON_ERROR_STOP=1', '--dbname', DISPOSABLE_MAINTENANCE_DB_URL],
		{ input: buildCreateTemplateSql(state.templateDigest), throwOnError: false },
	);
	if (templateResult.status !== 0) {
		console.error(templateResult.stderr);
		fail(`Creating template database failed (exit ${templateResult.status}).`);
	}
	console.info(`Template database ${MIGRATED_TEMPLATE_DB} ready.`);
}

export function buildPgTapBatchScript(testPaths: readonly string[]): string {
	const lines: string[] = [
		'CREATE EXTENSION IF NOT EXISTS pgtap;',
		'create extension if not exists pgcrypto with schema extensions;',
		'create or replace function public.gen_random_bytes(integer)',
		'returns bytea',
		'language sql',
		'stable',
		'as $fn$ select extensions.gen_random_bytes($1) $fn$;',
	];
	for (const testPath of testPaths) {
		const normalizedPath = testPath.replaceAll('\\', '/');
		const includeTarget = /\s/.test(normalizedPath) ? `'${normalizedPath}'` : normalizedPath;
		lines.push(`\\echo ${PGTAP_FILE_START_MARKER}${normalizedPath}`);
		lines.push(`\\i ${includeTarget}`);
		lines.push('RESET ROLE;');
		lines.push('DISCARD ALL;');
		lines.push(`\\echo ${PGTAP_FILE_END_MARKER}${normalizedPath}`);
	}
	return `${lines.join('\n')}\n`;
}

export function hasTapAssertionFailure(output: string): boolean {
	return /(^|\n)not ok\b/m.test(output) || /Looks like you/i.test(output);
}

export function parsePgTapBatchOutput(stdout: string): PgTapFileOutput[] {
	const sections: PgTapFileOutput[] = [];
	let currentFile: string | null = null;
	let currentLines: string[] = [];

	const pushSection = (completed: boolean): void => {
		if (currentFile === null) return;
		const output = currentLines.join('\n');
		sections.push({
			file: currentFile,
			output,
			completed,
			tapFailed: hasTapAssertionFailure(output),
		});
		currentFile = null;
		currentLines = [];
	};

	for (const rawLine of stdout.split(/\r?\n/)) {
		if (rawLine.startsWith(PGTAP_FILE_START_MARKER)) {
			pushSection(false);
			currentFile = rawLine.slice(PGTAP_FILE_START_MARKER.length);
		} else if (rawLine.startsWith(PGTAP_FILE_END_MARKER)) {
			pushSection(true);
		} else if (currentFile !== null) {
			currentLines.push(rawLine);
		}
	}
	pushSection(false);
	return sections;
}

export function runPgTapFilesInSingleSession(projectRoot: string, testFiles: string[]): void {
	const existingPaths = testFiles
		.map((file) => resolve(projectRoot, 'supabase', 'tests', file))
		.filter((testPath) => existsSync(testPath));
	if (existingPaths.length === 0) {
		console.info('No pgTAP test files found.');
		return;
	}

	console.info(`Running ${existingPaths.length} pgTAP test files in a single psql session...`);
	const result = runCommand('psql', ['--set', 'ON_ERROR_STOP=1', '--dbname', DISPOSABLE_DB_URL], {
		input: buildPgTapBatchScript(existingPaths),
		throwOnError: false,
	});

	const sections = parsePgTapBatchOutput(result.stdout || '');
	const failedTapFiles: string[] = [];
	for (const section of sections) {
		console.info(`  file: ${section.file}`);
		console.info(section.output);
		if (section.tapFailed) failedTapFiles.push(section.file);
	}

	if (result.status !== 0) {
		const failedSection =
			sections.find((section) => !section.completed) ?? sections[sections.length - 1];
		const context = failedSection ? ` (${failedSection.file})` : '';
		if (sections.length === 0 && result.stdout) console.info(result.stdout);
		console.error(`    Harness failure${context}: ${result.stderr || 'see TAP output above'}`);
		process.exit(1);
	}
	if (failedTapFiles.length > 0) {
		console.error(
			`    Failed TAP assertion (${failedTapFiles.join(', ')}): ${result.stderr || 'see TAP output above'}`,
		);
		process.exit(1);
	}
	if (sections.length !== existingPaths.length || sections.some((s) => !s.completed)) {
		console.error(
			`    Harness failure: expected ${existingPaths.length} completed pgTAP files, observed ${sections.length}.`,
		);
		process.exit(1);
	}
	console.info('Disposable tests completed.');
}

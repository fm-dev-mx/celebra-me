import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import {
	assertMutationEnvironmentIdentity,
	decodeJwtProjectRef,
	extractApiProjectRef,
	SUPABASE_PROJECT_REFS,
} from '../../src/lib/intake/mutations/environment-identity.ts';
import { generateAuthDump, type AuthIdentity, type AuthUser } from './export-auth-users.ts';
import {
	createArtifactManifest,
	validateCriticalBackupManifest,
	type CriticalBackupManifest,
	type CriticalBackupPurpose,
} from './backup-manifest.ts';
import {
	extractSupabaseProjectRef,
	getSecretFromEnvOrFiles,
	PROD_SECRET_FILES,
	redactDbUrl,
} from './db-target-config.ts';
import {
	captureRecoveryIntegrity,
	compareRecoveryIntegrity,
	computeRecoveryStateDigest,
	parsePsqlJsonPayload,
	wrapRecoveryIntegrityPsqlInput,
	type RecoveryIntegritySnapshot,
} from './recovery-integrity.ts';
import { writeStorageObjectArchive } from './storage-object-archive.ts';
import { BACKUP_PHASE_LABELS, writeBackupPhase } from './critical-backup-progress.ts';
import { isTransientBackupError } from './backup-capture-errors.ts';
import {
	downloadStorageInventory,
	emptyStorageArchive,
	STORAGE_INVENTORY_SQL,
	type StorageInventoryRow,
} from './critical-backup-storage.ts';
import {
	assertWindowsEfsEncrypted,
	prepareEncryptedLocalDirectory,
	removeIncompleteCriticalBackups,
} from './local-backup-operations.ts';
import {
	assertProductionDbUrl,
	getProdDbUrl,
	runCommandAsync,
	timestamp,
} from './db-workflow-lib.ts';

async function runBackupCommand(
	command: string,
	args: string[],
	options: { redact?: string[] } = {},
): Promise<void> {
	const result = await runCommandAsync(command, args, { ...options, throwOnError: false });
	if (result.status !== 0) {
		throw new Error(`Critical backup subprocess failed with status ${String(result.status)}.`, {
			cause: new Error(result.stderr),
		});
	}
}

let incompleteOutputDir: string | null = null;

async function queryJson<T>(dbUrl: string, sql: string): Promise<T> {
	const result = await runCommandAsync(
		'psql',
		[
			'--set',
			'ON_ERROR_STOP=1',
			'--no-psqlrc',
			'--quiet',
			'--tuples-only',
			'--no-align',
			'--dbname',
			dbUrl,
		],
		{ input: wrapRecoveryIntegrityPsqlInput(sql), redact: [dbUrl], throwOnError: false },
	);
	if (result.status !== 0) {
		const detail = [result.stderr, result.stdout]
			.map((part) => part.trim())
			.filter(Boolean)
			.join('\n');
		throw new Error(
			`Critical backup subprocess failed with status ${String(result.status)}.${
				detail ? ` ${detail}` : ''
			}`,
		);
	}
	return parsePsqlJsonPayload<T>(result.stdout, 'Production backup query result');
}

function verifyProductionSecrets(prodDbUrl: string): {
	prodSupabaseUrl: string;
	prodServiceRole: string;
} {
	const prodSupabaseUrl = getSecretFromEnvOrFiles('PROD_SUPABASE_URL', PROD_SECRET_FILES);
	const prodServiceRole = getSecretFromEnvOrFiles(
		'PROD_SUPABASE_SERVICE_ROLE_KEY',
		PROD_SECRET_FILES,
	);
	if (!prodSupabaseUrl || !prodServiceRole) {
		throw new Error(
			'Complete critical backup requires PROD_SUPABASE_URL and PROD_SUPABASE_SERVICE_ROLE_KEY in an approved ignored source.',
		);
	}
	const apiRef = extractApiProjectRef(prodSupabaseUrl);
	const credentialRef = decodeJwtProjectRef(prodServiceRole);
	if (!credentialRef) {
		throw new Error('Production service credential does not expose a verifiable project ref.');
	}
	const dbRef = extractSupabaseProjectRef(prodDbUrl);
	assertMutationEnvironmentIdentity({
		environment: 'production',
		projectRef: SUPABASE_PROJECT_REFS.production,
		apiUrl: prodSupabaseUrl,
		storageUrl: `${prodSupabaseUrl.replace(/\/$/, '')}/storage/v1/`,
		credentialProjectRef: credentialRef,
		dbProjectRef: dbRef,
	});
	if (apiRef !== SUPABASE_PROJECT_REFS.production) {
		throw new Error('Production API URL does not match the allowlisted project.');
	}
	return { prodSupabaseUrl, prodServiceRole };
}

async function backupAuthData(
	prodDbUrl: string,
	authPath: string,
): Promise<{ usersLength: number; identitiesLength: number }> {
	const [users, identities] = await Promise.all([
		queryJson<AuthUser[]>(
			prodDbUrl,
			`select coalesce(json_agg(sub order by created_at), '[]'::json)::text from (
		  select id, aud, role, email, email_confirmed_at, raw_app_meta_data,
		         raw_user_meta_data, is_super_admin, phone, phone_confirmed_at,
		         banned_until, deleted_at, is_sso_user, is_anonymous, created_at, updated_at
		  from auth.users
		) sub;`,
		),
		queryJson<AuthIdentity[]>(
			prodDbUrl,
			`select coalesce(json_agg(sub order by created_at), '[]'::json)::text from (
		  select id, user_id, identity_data, provider, provider_id,
		         last_sign_in_at, created_at, updated_at
		  from auth.identities
		) sub;`,
		),
	]);
	writeFileSync(authPath, generateAuthDump(users, identities, 'random-per-account'), {
		mode: 0o600,
	});
	return { usersLength: users.length, identitiesLength: identities.length };
}

async function backupStorageData(
	prodDbUrl: string,
	prodSupabaseUrl: string,
	prodServiceRole: string,
	storageMetadataPath: string,
	storageObjectsPath: string,
): Promise<number> {
	const [, inventory] = await Promise.all([
		runBackupCommand(
			'pg_dump',
			[
				'--data-only',
				'--table',
				'storage.buckets',
				'--table',
				'storage.objects',
				'--no-owner',
				'--no-privileges',
				'--file',
				storageMetadataPath,
				'--dbname',
				prodDbUrl,
			],
			{ redact: [prodDbUrl] },
		),
		queryJson<StorageInventoryRow[]>(prodDbUrl, STORAGE_INVENTORY_SQL),
	]);
	writeBackupPhase(BACKUP_PHASE_LABELS.storageObjects, `0/${inventory.length}`);
	const archive = emptyStorageArchive();
	archive.objects = await downloadStorageInventory({
		inventory,
		prodSupabaseUrl,
		prodServiceRole,
		onProgress: (index, total) => {
			writeBackupPhase(BACKUP_PHASE_LABELS.storageObjects, `${index}/${total}`);
		},
	});
	writeStorageObjectArchive(storageObjectsPath, archive);
	return archive.objects.length;
}

function writeBackupManifest(
	databasePath: string,
	authPath: string,
	storageMetadataPath: string,
	storageObjectsPath: string,
	manifestPath: string,
	after: RecoveryIntegritySnapshot,
): void {
	const purposeRaw = process.env.CELEBRA_CRITICAL_BACKUP_PURPOSE?.trim();
	const purpose: CriticalBackupPurpose =
		purposeRaw === 'migrate-pre' ||
		purposeRaw === 'migrate-post' ||
		purposeRaw === 'promote-pre' ||
		purposeRaw === 'standalone'
			? purposeRaw
			: 'standalone';
	const planId = process.env.CELEBRA_CRITICAL_BACKUP_PLAN_ID?.trim() || undefined;
	const pendingRaw = process.env.CELEBRA_CRITICAL_BACKUP_PENDING?.trim();
	const pendingVersions = pendingRaw
		? pendingRaw
				.split(',')
				.map((value) => value.trim())
				.filter(Boolean)
		: undefined;

	const manifest: CriticalBackupManifest = {
		version: 1,
		createdAt: new Date().toISOString(),
		environment: 'production',
		projectRef: SUPABASE_PROJECT_REFS.production,
		sourceEnvironment: 'production',
		artifacts: [
			createArtifactManifest('database', databasePath),
			createArtifactManifest('auth', authPath),
			createArtifactManifest('storage-metadata', storageMetadataPath),
			createArtifactManifest('storage-objects', storageObjectsPath),
		],
		integrity: after,
		purpose,
		planId,
		pendingVersions,
		stateDigest: computeRecoveryStateDigest(after),
	};
	validateCriticalBackupManifest(manifest);
	writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 });
	assertWindowsEfsEncrypted([
		manifestPath,
		...manifest.artifacts.map((artifact) => artifact.path),
	]);
}

async function main(): Promise<void> {
	const { url: prodDbUrl, source } = getProdDbUrl();
	assertProductionDbUrl(prodDbUrl);
	const { prodSupabaseUrl, prodServiceRole } = verifyProductionSecrets(prodDbUrl);

	const backupRoot = resolve('.backups', 'prod');
	mkdirSync(backupRoot, { recursive: true });
	removeIncompleteCriticalBackups(backupRoot);

	const outputDir = resolve(backupRoot, `critical-${timestamp()}`);
	incompleteOutputDir = outputDir;
	mkdirSync(outputDir, { recursive: true });
	prepareEncryptedLocalDirectory(outputDir);
	const databasePath = resolve(outputDir, 'database.sql');
	const authPath = resolve(outputDir, 'auth.sql');
	const storageMetadataPath = resolve(outputDir, 'storage-metadata.sql');
	const storageObjectsPath = resolve(outputDir, 'storage-objects.json');
	const manifestPath = resolve(outputDir, 'manifest.json');

	console.info('Critical Production backup (read-only)');
	console.info(`- PROD_DB_URL source: ${source}`);
	console.info(`- Target: ${redactDbUrl(prodDbUrl)}`);
	console.info('- Environment identity: verified Production project');
	console.info('- Output: ignored, access-restricted local backup directory');

	writeBackupPhase(BACKUP_PHASE_LABELS.integrityBefore);
	const before = captureRecoveryIntegrity(prodDbUrl);

	writeBackupPhase(
		`${BACKUP_PHASE_LABELS.dumpPublic} · ${BACKUP_PHASE_LABELS.auth} · ${BACKUP_PHASE_LABELS.storageMetadata}`,
	);
	const [, { usersLength, identitiesLength }, storageObjectsCount] = await Promise.all([
		runBackupCommand(
			'pg_dump',
			[
				'--data-only',
				'--schema',
				'public',
				'--no-owner',
				'--no-privileges',
				'--file',
				databasePath,
				'--dbname',
				prodDbUrl,
			],
			{ redact: [prodDbUrl] },
		),
		backupAuthData(prodDbUrl, authPath),
		backupStorageData(
			prodDbUrl,
			prodSupabaseUrl,
			prodServiceRole,
			storageMetadataPath,
			storageObjectsPath,
		),
	]);

	writeBackupPhase(BACKUP_PHASE_LABELS.integrityAfter);
	const after = captureRecoveryIntegrity(prodDbUrl);
	const coherence = compareRecoveryIntegrity(before, after, { requireValidInvariants: false });
	if (!coherence.ok) {
		throw new Error(
			`Production changed while the critical backup set was being captured; no manifest was created.\n${coherence.failures.join('\n')}`,
		);
	}

	writeBackupPhase(BACKUP_PHASE_LABELS.manifest);
	writeBackupManifest(
		databasePath,
		authPath,
		storageMetadataPath,
		storageObjectsPath,
		manifestPath,
		after,
	);

	console.info('Critical Production backup completed and verified.');
	console.info(`- Manifest: ${manifestPath}`);
	console.info(`- Auth users: ${usersLength}`);
	console.info(`- Auth identities: ${identitiesLength}`);
	console.info(`- Storage objects: ${storageObjectsCount}`);
	console.info(`- Critical tables: ${Object.keys(after.tables).length}`);
	console.info(`- Integrity profile: ${after.profile}`);
	console.info(`CRITICAL_BACKUP_MANIFEST=${manifestPath}`);
	incompleteOutputDir = null;
}

main().catch((error: unknown) => {
	if (incompleteOutputDir) {
		const backupRoot = resolve('.backups', 'prod');
		const safeChild =
			dirname(incompleteOutputDir) === backupRoot &&
			basename(incompleteOutputDir).startsWith('critical-');
		if (safeChild) rmSync(incompleteOutputDir, { recursive: true, force: true });
	}
	console.error(error instanceof Error ? error.message : String(error));
	// stderr remains live for progress; only a fixed classification crosses stdout to the caller.
	if (isTransientBackupError(error)) console.info('CRITICAL_BACKUP_FAILURE=TRANSIENT');
	if (
		error instanceof Error &&
		/Production changed while the critical backup set was being captured/i.test(error.message)
	) {
		console.info('CRITICAL_BACKUP_FAILURE=UNSTABLE');
	}
	process.exit(1);
});

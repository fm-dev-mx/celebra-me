import { resolve } from 'node:path';
import { runCommand } from './db-command-runner.ts';
import { PROJECT_ROOT, ensureDir, fail, timestamp } from './db-workflow-core.ts';

export function createProdBackup(
	prodUrl: string,
	backupPath?: string,
	schemaOnly?: boolean,
): string {
	const defaultDir = resolve(PROJECT_ROOT, '.backups', 'prod');
	ensureDir(defaultDir);
	const outputFile = backupPath || resolve(defaultDir, `prod-backup-${timestamp()}.sql`);
	const dumpArgs = ['--schema', 'public', '-f', outputFile];
	if (schemaOnly) {
		dumpArgs.push('--schema-only');
	} else {
		dumpArgs.push('--data-only');
	}
	dumpArgs.push('--dbname', prodUrl);

	const res = runCommand('pg_dump', dumpArgs, { redact: [prodUrl] });
	if (res.status !== 0) {
		fail('Production pre-migration backup failed.');
	}
	return outputFile;
}

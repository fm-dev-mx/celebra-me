import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

/**
 * Receipt of a Production backup, written outside `.backups/` so the release agent can verify the
 * backup gate without reading the backup itself. It holds no path, credential or row data: only
 * the file name, size, date and SHA-256 of the dump.
 */
export interface BackupReceipt {
	version: 1;
	file: string;
	sizeBytes: number;
	createdAt: string;
	sha256: string;
}

/** Gitignored folder for receipts, relative to the checkout that ran the backup. */
export const BACKUP_RECEIPT_DIR = join('.agent', 'tmp', 'backup-receipts');

export function createBackupReceipt(backupPath: string, now: Date = new Date()): BackupReceipt {
	const { size } = statSync(backupPath);
	if (size === 0) throw new Error(`Backup ${basename(backupPath)} is empty; no receipt written.`);
	return {
		version: 1,
		file: basename(backupPath),
		sizeBytes: size,
		createdAt: now.toISOString(),
		sha256: createHash('sha256').update(readFileSync(backupPath)).digest('hex'),
	};
}

/** Writes `<file>.json` (and `latest.json`) under `<root>/.agent/tmp/backup-receipts/`. */
export function writeBackupReceipt(
	backupPath: string,
	root: string = process.cwd(),
	now: Date = new Date(),
): { receipt: BackupReceipt; receiptPath: string } {
	const receipt = createBackupReceipt(backupPath, now);
	const dir = resolve(root, BACKUP_RECEIPT_DIR);
	mkdirSync(dir, { recursive: true });
	const body = `${JSON.stringify(receipt, null, '\t')}\n`;
	const receiptPath = join(dir, `${receipt.file}.json`);
	writeFileSync(receiptPath, body);
	writeFileSync(join(dir, 'latest.json'), body);
	return { receipt, receiptPath };
}

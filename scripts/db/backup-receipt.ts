import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readSync, statSync, writeFileSync } from 'node:fs';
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

/** Hashes in 1 MiB chunks: a Production dump can be larger than one Buffer. */
function sha256OfFile(path: string): string {
	const hash = createHash('sha256');
	const chunk = Buffer.alloc(1024 * 1024);
	const fd = openSync(path, 'r');
	try {
		for (let read = readSync(fd, chunk); read > 0; read = readSync(fd, chunk)) {
			hash.update(chunk.subarray(0, read));
		}
	} finally {
		closeSync(fd);
	}
	return hash.digest('hex');
}

export function createBackupReceipt(backupPath: string, now: Date = new Date()): BackupReceipt {
	const { size } = statSync(backupPath);
	if (size === 0) throw new Error(`Backup ${basename(backupPath)} is empty; no receipt written.`);
	return {
		version: 1,
		file: basename(backupPath),
		sizeBytes: size,
		createdAt: now.toISOString(),
		sha256: sha256OfFile(backupPath),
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

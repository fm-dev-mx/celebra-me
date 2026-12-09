import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
	BACKUP_RECEIPT_DIR,
	createBackupReceipt,
	writeBackupReceipt,
} from '../../scripts/db/backup-receipt';

const dirs: string[] = [];
function tempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'celebra-receipt-'));
	dirs.push(dir);
	return dir;
}

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('backup receipt', () => {
	it('records name, size, date and hash, never the path or content', () => {
		const dir = tempDir();
		const dump = join(dir, 'prod-public-data-20261209.sql');
		writeFileSync(dump, 'select 1;\n');
		const now = new Date('2026-12-09T20:00:00.000Z');
		const receipt = createBackupReceipt(dump, now);
		expect(receipt).toEqual({
			version: 1,
			file: 'prod-public-data-20261209.sql',
			sizeBytes: 10,
			createdAt: '2026-12-09T20:00:00.000Z',
			sha256: createHash('sha256').update('select 1;\n').digest('hex'),
		});
		expect(JSON.stringify(receipt)).not.toContain(dir);
	});

	it('refuses an empty backup', () => {
		const dump = join(tempDir(), 'empty.sql');
		writeFileSync(dump, '');
		expect(() => createBackupReceipt(dump)).toThrow(/empty/u);
	});

	it('writes the receipt and latest.json under the gitignored receipts folder', () => {
		const root = tempDir();
		const dump = join(tempDir(), 'prod.sql');
		writeFileSync(dump, 'data');
		const { receipt, receiptPath } = writeBackupReceipt(dump, root);
		expect(receiptPath).toBe(join(root, BACKUP_RECEIPT_DIR, 'prod.sql.json'));
		expect(receiptPath).not.toContain('.backups');
		expect(JSON.parse(readFileSync(receiptPath, 'utf8'))).toEqual(receipt);
		const latest = join(root, BACKUP_RECEIPT_DIR, 'latest.json');
		expect(existsSync(latest)).toBe(true);
		expect(JSON.parse(readFileSync(latest, 'utf8'))).toEqual(receipt);
	});
});

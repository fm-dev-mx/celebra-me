import { resolve } from 'node:path';
import {
	assertProductionDbUrl,
	createProdBackup,
	getProdDbUrl,
	timestamp,
} from './db-workflow-lib.ts';
import { writeBackupReceipt } from './backup-receipt.ts';
import { redactDbUrl } from './db-target-config.ts';

const schemaOnly = process.argv.includes('--schema-only');
const { url: prodDbUrl, source } = getProdDbUrl();
assertProductionDbUrl(prodDbUrl);
const stamp = timestamp();
const backupPath = resolve(
	process.cwd(),
	'.backups',
	'prod',
	`prod-public-${schemaOnly ? 'schema' : 'data'}-${stamp}.sql`,
);

console.info('Production backup');
console.info(`- PROD_DB_URL source: ${source}`);
console.info(`- Target: ${redactDbUrl(prodDbUrl)}`);
console.info('- Mode: read-only dump; production will not be mutated');
console.info('- Warning: backups contain real customer data and must never be committed');

createProdBackup(prodDbUrl, backupPath, schemaOnly);

const { receipt, receiptPath } = writeBackupReceipt(backupPath);

console.info('Backup complete');
console.info(`- File: ${backupPath}`);
console.info(`- Size: ${receipt.sizeBytes} bytes, SHA-256 ${receipt.sha256}`);
console.info(`- Receipt: ${receiptPath}`);
console.info('- Keep this file in gitignored storage only');

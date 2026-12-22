import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { evaluateMigrationSqlRisk } from '../../scripts/db/migration-sql-risk';
import type { MigrationRolloutRegistry } from '../../scripts/db/migration-deployment-compatibility';

const version = '20261222120000';
const sqlPath = resolve(`supabase/migrations/${version}_lead_conversations.sql`);
const migration = readFileSync(sqlPath, 'utf8');
const registry = JSON.parse(
	readFileSync(resolve('supabase/migration-rollout-registry.json'), 'utf8'),
) as MigrationRolloutRegistry;

describe('lead conversations migration', () => {
	it('is an additive expand migration', () => {
		expect(evaluateMigrationSqlRisk({ version, registry, sqlPath })).toMatchObject({
			blocked: false,
		});
		expect(registry.migrations[version]).toMatchObject({
			phase: 'expand',
			provides: ['lead_conversations'],
		});
	});

	it('is service-only', () => {
		expect(migration).toContain('force row level security');
		expect(migration).not.toMatch(/grant [^;]* to (anon|authenticated)/);
	});
});

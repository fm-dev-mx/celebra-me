/**
 * invitation:release Production dispatch wiring (source + package script contracts).
 * Heavy CLI import chains are avoided; behavioral promote gates live in invitation-promote.test.ts.
 */
import { describe, expect, it } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { toPublicPromotionReport } from '../../scripts/provision/invitation-promotion-format.ts';
import {
	parseMutationTargets,
	parseReleaseMutationTargets,
} from '../../scripts/provision/invitation-update-options.ts';

describe('invitation:release Production dispatch', () => {
	it('allows Production alone via parseReleaseMutationTargets and rejects mixes', () => {
		expect(parseReleaseMutationTargets('production')).toEqual(['production']);
		expect(() => parseReleaseMutationTargets('local,production')).toThrow(
			/PRODUCTION_TARGET_EXCLUSIVE/,
		);
		expect(() => parseMutationTargets('production')).toThrow(/prod:apply/);
	});

	it('dispatches Production dry-run through runPromotionPreflight and hands apply to prod:apply', () => {
		const source = ['invitation-release-cli.ts', 'invitation-release-production.ts']
			.map((file) => readFileSync(resolve(process.cwd(), 'scripts/provision', file), 'utf8'))
			.join('\n');
		expect(source).toContain('runPromotionPreflight');
		expect(source).toContain("targets[0] === 'production'");
		expect(source).toContain('runProductionReleaseDispatch');
		expect(source).toContain('USE_PROD_APPLY');
		expect(source).toContain('pnpm prod:apply');
		expect(source).not.toContain('orchestrateInvitationPromotion');
		expect(source).not.toContain('requireOwnerProductionApply');
		expect(source).not.toMatch(/runPromotionApply\s*\(/);
	});

	it('forwards explicit unpublished-draft discard acknowledgement to Production preflight', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-release-production.ts'),
			'utf8',
		);
		const start = source.indexOf('async function runProductionPreflightDispatch');
		const end = source.indexOf('async function runProductionReleaseDispatch');
		const dispatch = source.slice(start, end);

		expect(dispatch).toContain('acknowledgeDiscardUnpublishedDraft: boolean');
		expect(dispatch).toContain(
			'acknowledgeDiscardUnpublishedDraft: input.acknowledgeDiscardUnpublishedDraft',
		);
	});

	it('points schema incompatibility at pnpm db:migrate', () => {
		const source = ['invitation-release-help.ts', 'invitation-release-production.ts']
			.map((file) => readFileSync(resolve(process.cwd(), 'scripts/provision', file), 'utf8'))
			.join('\n');
		expect(source).toContain('pnpm db:migrate');
		expect(source).toMatch(/nunca migra/i);
	});

	it('does not tell operators to apply Production with invitation:release', () => {
		// Usage text lives in invitation-release-help.ts; check it together with the CLI.
		const cli = ['invitation-release-cli.ts', 'invitation-release-help.ts']
			.map((file) => readFileSync(resolve(process.cwd(), 'scripts/provision', file), 'utf8'))
			.join('\n');
		const promote = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-promote.ts'),
			'utf8',
		);
		const options = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-update-options.ts'),
			'utf8',
		);
		expect(cli).not.toMatch(/invitation:release[^\n]*--targets production --apply/);
		expect(promote).toContain('pnpm prod:apply -- --schema');
		expect(promote).not.toContain('rerun invitation:release --targets production');
		expect(options).toContain('pnpm prod:apply -- --slug');
		expect(options).not.toMatch(
			/Use pnpm invitation:release -- --slug <slug> --targets production for owner-only/,
		);
	});

	it('without a mode flag points the operator at pnpm dbs instead of a second menu', () => {
		const cli = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-release-cli.ts'),
			'utf8',
		);
		// The release CLI executes explicit modes; dbs is the single interactive entry point.
		expect(cli).not.toContain('runDestinationReleaseWizard');
		expect(cli).not.toContain('invitation-release-wizard');
		expect(cli).toContain('El menú interactivo es pnpm dbs');
		expect(cli).not.toContain('deriveInvitationReleaseNextAction');
	});

	it('strips targetDbUrl from public JSON reports', () => {
		const publicReport = toPublicPromotionReport({
			status: 'PROMOTED',
			slug: 'demo',
			targetDbUrl: 'postgresql://secret@db.example/postgres',
		} as never);
		expect(publicReport).not.toHaveProperty('targetDbUrl');
		expect(JSON.stringify(publicReport)).not.toContain('secret');
	});

	it('inherits definition deliveryScope instead of defaulting Local/Preview to content-only', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-release-cli.ts'),
			'utf8',
		);
		expect(source).toContain('parseCliUpdateScope');
		expect(source).toContain('requireResolvedUpdateScope');
		expect(source).toContain('defaultAssetPolicy');
		expect(source).not.toContain(
			"rawScope === 'content-and-assets' || rawScope === 'assets-only' ? rawScope : 'content-only'",
		);
		expect(source).not.toMatch(
			/raw === 'content-and-assets' \|\|[\s\S]*raw === 'content-only'[\s\S]*\? raw[\s\S]*: undefined/,
		);
	});

	it('re-resolves pruneAssets after deliveryScope resolves updateScope', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-release-cli.ts'),
			'utf8',
		);
		const early = source.indexOf('let pruneAssets = resolveCliPruneAssets(args, parsedScope)');
		const resolved = source.indexOf('const updateScope = requireResolvedUpdateScope({');
		const reResolve = source.indexOf(
			'pruneAssets = resolveCliPruneAssets(args, updateScope)',
			resolved,
		);
		expect(early).toBeGreaterThan(-1);
		expect(resolved).toBeGreaterThan(early);
		expect(reResolve).toBeGreaterThan(resolved);
	});

	it('applies the confirmed Preview package and does not export after YES', () => {
		const source = readFileSync(
			resolve(process.cwd(), 'scripts/provision/invitation-release-cli.ts'),
			'utf8',
		);
		const start = source.indexOf('async function executePreviewTargetPlan');
		const end = source.indexOf('export async function main(');
		expect(start).toBeGreaterThan(-1);
		expect(end).toBeGreaterThan(start);
		const applyFn = source.slice(start, end);
		expect(applyFn).toContain('requireConfirmedPreviewPackage');
		expect(applyFn).toContain('authorizePreviewWriteApply');
		expect(applyFn).not.toContain('exportInvitationPackage');
	});

	it('registers invitation:release as the public package script', () => {
		const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
			scripts: Record<string, string>;
		};
		expect(pkg.scripts['invitation:release']).toContain('invitation-release-cli.ts');
		expect(pkg.scripts['invitation:update']).toBeUndefined();
		expect(pkg.scripts['invitation:promote']).toBeUndefined();
		expect(pkg.scripts['invitation:approvals:migrate']).toBeUndefined();
		expect(pkg.scripts['db:sync']).toBeUndefined();
	});
});

/** Production dry-run/apply dispatch for the managed invitation release CLI. */
import { getProdDbUrl } from '../db/db-workflow-lib.ts';
import {
	OperatorError,
	operatorSymbol,
	renderOperatorError,
	writeHuman,
} from '../db/operator-cli-ux.ts';
import { parseAssetPolicy } from './asset-reconciliation.ts';
import { loadConflictResolutionsFile } from './conflict-resolutions.ts';
import { getInvitationDefinition } from './invitations/registry.ts';
import { PackageInputError, resolveInvitationPackageInput } from './invitation-package-input.ts';
import { runPromotionPreflight } from './invitation-promote.ts';
import {
	formatPromotionPlanCompact,
	toPublicPromotionReport,
} from './invitation-promotion-format.ts';
import { resolvePromotionUpdateScope } from './invitation-update-options.ts';
import type { UpdateScope } from './semantic-delta.ts';

async function runProductionPreflightDispatch(input: {
	slug: string;
	definition: ReturnType<typeof getInvitationDefinition>;
	ownerUserId?: string;
	pruneAssets: boolean;
	json: boolean;
	verbose: boolean;
	packageInput: Awaited<ReturnType<typeof resolveInvitationPackageInput>>;
	assetPolicy: ReturnType<typeof parseAssetPolicy> | undefined;
	conflictResolutions: ReturnType<typeof loadConflictResolutionsFile> | undefined;
	updateScope?: UpdateScope;
	acknowledgeDiscardUnpublishedDraft: boolean;
}): Promise<void> {
	const preflight = await runPromotionPreflight({
		packageData: input.packageInput.packageData,
		ownerUserId: input.ownerUserId,
		assetPolicy: input.assetPolicy,
		pruneAssets: input.pruneAssets,
		updateScope: input.updateScope,
		conflictResolutions: input.conflictResolutions,
		acknowledgeDiscardUnpublishedDraft: input.acknowledgeDiscardUnpublishedDraft,
		requireBackup: false,
		getProductionDbUrl: getProdDbUrl,
	});
	if (input.json) {
		console.log(JSON.stringify(toPublicPromotionReport(preflight), null, 2));
	} else if (input.verbose) {
		writeHuman(`\n=== invitation:release (Production) ===`);
		writeHuman(`Status: ${preflight.status}`);
		if (preflight.reason) writeHuman(`Reason: ${preflight.reason}`);
		writeHuman(`Schema: ${preflight.schema.state}`);
	} else {
		writeHuman(
			formatPromotionPlanCompact(preflight, {
				title: input.definition.title,
				route: `/${input.definition.eventType}/${input.definition.slug}`,
				deliveryScope: input.definition.deliveryScope,
			}),
		);
		if (preflight.status === 'PROMOTABLE') {
			writeHuman(
				`${operatorSymbol('info')} Para aplicar: pnpm prod:apply -- --slug ${input.slug} --apply`,
			);
		}
		if (preflight.status === 'BLOCKED' && preflight.blockCode === 'SCHEMA_INCOMPATIBLE') {
			writeHuman(
				`${operatorSymbol('warn')} Schema incompatible. Incluya schema en pnpm prod:apply -- --schema --slug ${input.slug} (invitation:release nunca migra).`,
			);
		}
	}
	if (preflight.status === 'BLOCKED') process.exitCode = 1;
}

export async function runProductionReleaseDispatch(input: {
	slug: string;
	definition: ReturnType<typeof getInvitationDefinition>;
	sourceDir?: string;
	packagePath?: string;
	allowStalePackage: boolean;
	ownerUserId?: string;
	assetPolicyRaw?: string;
	pruneAssets: boolean;
	updateScope?: UpdateScope;
	conflictResolutionsPath?: string;
	acknowledgeDiscardUnpublishedDraft: boolean;
	apply: boolean;
	json: boolean;
	verbose: boolean;
}): Promise<void> {
	let packageInput;
	try {
		packageInput = await resolveInvitationPackageInput({
			slug: input.slug,
			sourceDir: input.sourceDir,
			packagePath: input.packagePath,
			allowStalePackage: input.allowStalePackage,
		});
	} catch (error) {
		const message =
			error instanceof PackageInputError
				? error.safeReason
				: error instanceof Error
					? error.message
					: String(error);
		if (input.json) {
			console.log(
				JSON.stringify(
					{
						status: 'BLOCKED',
						blockCode: 'PRODUCTION_PLAN_BLOCKED',
						reason: message,
						slug: input.slug,
					},
					null,
					2,
				),
			);
		} else {
			writeHuman(`${operatorSymbol('fail')} ${message}`);
		}
		process.exitCode = 1;
		return;
	}

	const assetPolicy = input.assetPolicyRaw ? parseAssetPolicy(input.assetPolicyRaw) : undefined;
	const conflictResolutions = input.conflictResolutionsPath
		? loadConflictResolutionsFile(input.conflictResolutionsPath)
		: undefined;
	const updateScope = resolvePromotionUpdateScope({
		updateScope: input.updateScope,
		deliveryScope: input.definition.deliveryScope,
	});

	if (!input.apply) {
		await runProductionPreflightDispatch({
			...input,
			packageInput,
			assetPolicy,
			conflictResolutions,
			updateScope,
		});
		return;
	}

	const command = `pnpm prod:apply -- --slug ${input.slug} --apply`;
	const message = `Production apply se hace con pnpm prod:apply. Use: ${command}`;
	if (input.json) {
		console.log(
			JSON.stringify({
				status: 'BLOCKED',
				blockCode: 'USE_PROD_APPLY',
				reason: message,
				slug: input.slug,
			}),
		);
	} else {
		renderOperatorError(
			new OperatorError({
				title: 'Apply de Production no disponible aquí',
				cause: message,
				code: 'USE_PROD_APPLY',
				remediation: [
					`Ejecute ${command} en una TTY del propietario.`,
					'El dry-run de dominio sigue siendo pnpm invitation:release -- --targets production --dry-run.',
				],
				retryCommand: command,
			}),
		);
	}
	process.exitCode = 1;
}

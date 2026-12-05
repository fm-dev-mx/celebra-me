/** Package integrity validation for the invitation import engine. */
import { existsSync, readFileSync } from 'node:fs';
import type { InvitationPackageData } from './invitation-package.ts';
import { computePackageHash, PACKAGE_SCHEMA_VERSION } from './invitation-package.ts';

export function validatePackageData(pkg: InvitationPackageData): InvitationPackageData {
	if (!pkg || typeof pkg !== 'object') throw new Error('Package data is required.');
	if (pkg.schemaVersion !== PACKAGE_SCHEMA_VERSION) {
		throw new Error(
			`Package schema version mismatch: expected "${PACKAGE_SCHEMA_VERSION}", got "${pkg.schemaVersion}".`,
		);
	}
	for (const [name, value] of Object.entries({
		sourceHash: pkg.sourceHash,
		metadataHash: pkg.metadataHash,
		assetManifestHash: pkg.assetManifestHash,
		packageHash: pkg.packageHash,
	})) {
		if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) {
			throw new Error(`Package is missing a valid SHA-256 ${name}.`);
		}
	}
	if (typeof pkg.projectionHash !== 'string' || !/^[a-f0-9]{32}$/.test(pkg.projectionHash)) {
		throw new Error('Package is missing a valid MD5 projectionHash.');
	}
	if (!pkg.definitionCreatedAt || !pkg.sourceSlug || !pkg.publishedContent || !pkg.event) {
		throw new Error(
			'Package is missing required release metadata, published content, or event data.',
		);
	}
	const computedHash = computePackageHash(pkg);
	if (computedHash !== pkg.packageHash) {
		throw new Error(
			`Package hash integrity verification failed! Computed ${computedHash}, package claims ${pkg.packageHash}.`,
		);
	}
	if (pkg.assets.some((asset) => asset.providerPublicId || asset.secureUrl)) {
		throw new Error('Package contains hosted image identity; regenerate a portable package.');
	}
	return pkg;
}

export function validatePackage(packagePath: string): InvitationPackageData {
	if (!existsSync(packagePath))
		throw new Error(`Package file does not exist at path: "${packagePath}"`);
	let pkg: InvitationPackageData;
	try {
		pkg = JSON.parse(readFileSync(packagePath, 'utf8')) as InvitationPackageData;
	} catch (err) {
		throw new Error(`Package file at "${packagePath}" is not valid JSON.`, { cause: err });
	}

	return validatePackageData(pkg);
}

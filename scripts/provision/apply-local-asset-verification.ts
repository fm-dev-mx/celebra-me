/** Local asset observation, row matching and final verification for the Local apply engine. */
import { classifyStorageDownloadFailure } from '../db/storage-object-archive.ts';
import { sha256Hex } from '../shared/hash.ts';
import { buildR2ObjectKey } from '../../src/lib/intake/services/r2-invitation-media.ts';
import type { ObservedStorageState } from './asset-reconciliation.ts';
import { isAcceptableLocalFinalAssetRow } from './local-final-asset-verification.ts';
import type { NormalizedInvitationAsset } from './normalized-invitation-release.ts';

export async function observeVersionedLocalAsset(
	url: string,
	expectedSha256: string,
	fetcher: typeof fetch = fetch,
): Promise<ObservedStorageState> {
	const response = await fetcher(url);
	if (!response.ok) {
		if (
			response.status === 404 ||
			(response.status === 400 &&
				classifyStorageDownloadFailure(await response.text()) === 'not_found')
		) {
			return { present: false, sha256: null, httpStatus: response.status };
		}
		throw new Error(`Unable to verify versioned Local asset: HTTP ${response.status}`);
	}
	const sha256 = sha256Hex(new Uint8Array(await response.arrayBuffer()));
	if (sha256 !== expectedSha256)
		throw new Error('Versioned Local asset checksum collision; refusing overwrite.');
	return { present: true, sha256, httpStatus: response.status };
}

type VerificationAsset = NormalizedInvitationAsset & { imageHash: string };

export interface LocalAssetIndexes {
	byIdentity: Map<string, Record<string, unknown>>;
	byManagedKey: Map<string, Record<string, unknown>>;
	byDisplayName: Map<string, Record<string, unknown>>;
}

interface FinalAssetVerificationContext {
	asset: VerificationAsset;
	eventType: string;
	slug: string;
	indexes: LocalAssetIndexes;
}

export function indexLocalAssetRows(rows: Array<Record<string, unknown>>): LocalAssetIndexes {
	const byIdentity = new Map<string, Record<string, unknown>>();
	const byManagedKey = new Map<string, Record<string, unknown>>();
	const byDisplayName = new Map<string, Record<string, unknown>>();
	for (const row of rows) {
		const identity = (row.provider_public_id as string) || (row.storage_path as string);
		if (identity) byIdentity.set(identity, row);
		const managedKey = row.managed_source_key;
		if (typeof managedKey === 'string' && managedKey) byManagedKey.set(managedKey, row);
		byDisplayName.set(row.display_name as string, row);
	}
	return { byIdentity, byManagedKey, byDisplayName };
}

export function resolveLocalAssetRow(
	indexes: LocalAssetIndexes,
	input: { key: string; displayName: string; sha256: string },
	identity: { eventType: string; slug: string },
): Record<string, unknown> | undefined {
	// Rows restored from a hosted database keep their R2 key; managed images are always WebP.
	const publicId = buildR2ObjectKey({
		eventType: identity.eventType,
		slug: identity.slug,
		key: input.key,
		sha256: input.sha256,
		mimeType: 'image/webp',
	});
	const managedPath = `managed/${identity.slug}/${input.key}.webp`;
	return (
		indexes.byManagedKey.get(input.key) ||
		indexes.byIdentity.get(publicId) ||
		indexes.byIdentity.get(managedPath) ||
		indexes.byDisplayName.get(input.displayName)
	);
}

function hasMatchingAssetMetadata(row: Record<string, unknown>, asset: VerificationAsset): boolean {
	return (
		row.display_name === asset.displayName &&
		row.default_alt_text === asset.alt &&
		row.mime_type === asset.mimeType &&
		Number(row.file_size) === asset.fileSize &&
		Number(row.width) === asset.width &&
		Number(row.height) === asset.height &&
		Number(row.validation_version) === asset.validationVersion &&
		row.original_mime_type === asset.originalMimeType &&
		Number(row.original_file_size) === asset.originalFileSize
	);
}

export async function isReachable(url: string): Promise<boolean> {
	try {
		const response = await fetch(url);
		return response.ok;
	} catch {
		return false;
	}
}

export async function verifyFinalAsset({
	asset,
	eventType,
	slug,
	indexes,
}: FinalAssetVerificationContext): Promise<boolean> {
	const row = resolveLocalAssetRow(
		indexes,
		{ key: asset.key, displayName: asset.displayName, sha256: asset.sha256 },
		{ eventType, slug },
	);
	if (!row || !hasMatchingAssetMetadata(row, asset)) return false;

	const secureUrl = typeof row.secure_url === 'string' ? row.secure_url : null;
	const rowSha = typeof row.sha256 === 'string' ? row.sha256 : null;
	const provider = typeof row.provider === 'string' ? row.provider : null;
	if (
		!isAcceptableLocalFinalAssetRow({
			provider,
			secureUrl,
			sha256: rowSha,
			expectedSha256: asset.imageHash,
			mimeType: asset.mimeType,
			slug,
			key: asset.key,
		})
	) {
		return false;
	}
	return isReachable(secureUrl as string);
}

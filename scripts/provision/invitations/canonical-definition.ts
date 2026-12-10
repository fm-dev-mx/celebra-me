/** Shared constructor for managed invitations with canonical semantic assets. */
import type { CanonicalEventContentInput } from '../../../src/lib/schemas/content/base-event.schema.ts';
import {
	defineInvitation,
	type InvitationAssetSpec,
	type InvitationDefinition,
	type UploadedAssetMap,
} from './invitation-definition.ts';

export interface CanonicalInvitationOptions {
	slug: string;
	/** Retired slugs of the same managed identity; drives the guarded rekey. */
	previousSlugs?: readonly string[];
	eventType: string;
	title: string;
	themeId: string;
	visualProfileId: string;
	eventTiming: { localDateTime: string; timeZone: string; startsAtUtc: string };
	content: CanonicalEventContentInput;
	managedIdentityId: string;
	managedIdentityProvenance: 'persisted' | 'owner-approved';
	hostLoginAlias: string;
	clientName?: string;
	assetDir: string;
	assetFiles: Readonly<Record<string, string>>;
	assetPresentation?: Readonly<
		Record<string, Pick<InvitationAssetSpec, 'delivery' | 'sourcePolicy'>>
	>;
	/** Explicit: hosted targets only receive `published` definitions, so no default is implied. */
	lifecycle: InvitationDefinition['lifecycle'];
	deliveryScope?: InvitationDefinition['deliveryScope'];
	/** Guest-facing register; omitted means «usted». */
	voice?: InvitationDefinition['voice'];
}

function toAssetSpecs(
	title: string,
	assetFiles: Readonly<Record<string, string>>,
): readonly InvitationAssetSpec[] {
	return Object.entries(assetFiles).map(([key, relativePath]) => ({
		key,
		relativePath,
		displayName: `${title} — ${key}`,
		alt: `${title} — ${key}`,
	}));
}

function canonicalizeAssetReferences(
	value: unknown,
	assets: UploadedAssetMap,
	assetKeys: ReadonlySet<string>,
	allowSemanticReference = false,
): unknown {
	if (typeof value === 'string') {
		return allowSemanticReference && assetKeys.has(value) ? assets[value] : value;
	}
	if (Array.isArray(value)) {
		return value.map((item) => canonicalizeAssetReferences(item, assets, assetKeys));
	}
	if (!value || typeof value !== 'object') return value;

	const record = value as Record<string, unknown>;
	if (record.type === 'internal') {
		if (typeof record.key !== 'string' || !assetKeys.has(record.key)) {
			throw new Error(`Canonical asset key is undeclared: ${String(record.key)}`);
		}
		return { ...assets[record.key], ...(record.delivery ? { delivery: record.delivery } : {}) };
	}
	if (record.type === 'uploaded') {
		throw new Error(
			'Canonical invitation content must not contain uploaded asset IDs or URLs. Use a semantic asset key.',
		);
	}
	return Object.fromEntries(
		Object.entries(record).map(([key, child]) => [
			key,
			canonicalizeAssetReferences(child, assets, assetKeys, ASSET_REFERENCE_FIELDS.has(key)),
		]),
	);
}

const ASSET_REFERENCE_FIELDS = new Set([
	'backgroundImage',
	'backgroundImageMobile',
	'backgroundImageDesktop',
	'featuredImage',
	'ornament',
	'image',
	'ogImage',
	'portrait',
]);

/**
 * In-progress definitions that predate the modern reveal rule and still open with the base envelope.
 * The list only shrinks: an entry leaves when its invitation gets a revealVariant or is retired.
 */
export const LEGACY_REVEAL_EXEMPT_SLUGS: ReadonlySet<string> = new Set(['naydelin-paredes']);

/**
 * New invitations must open with a modern reveal: an enabled envelope needs an explicit
 * `revealVariant`, otherwise the page draws the legacy base envelope of its theme preset. Published
 * definitions are frozen and keep their stored look, so only `in_progress` ones are checked.
 */
export function findLegacyRevealViolation(
	options: Pick<CanonicalInvitationOptions, 'slug' | 'lifecycle' | 'content'>,
): string | null {
	if (options.lifecycle !== 'in_progress') return null;
	if (LEGACY_REVEAL_EXEMPT_SLUGS.has(options.slug)) return null;
	const envelope = (options.content as { envelope?: Record<string, unknown> }).envelope;
	if (!envelope || envelope.disabled === true) return null;
	if (typeof envelope.revealVariant === 'string' && envelope.revealVariant.length > 0)
		return null;
	return `Invitation "${options.slug}" has an enabled envelope without envelope.revealVariant; new invitations must use a modern reveal, never the legacy base envelope (e.g. storybook-blush).`;
}

export function defineCanonicalInvitation(
	options: CanonicalInvitationOptions,
): InvitationDefinition {
	const revealViolation = findLegacyRevealViolation(options);
	if (revealViolation) throw new Error(revealViolation);
	const assetKeys = new Set(Object.keys(options.assetFiles));
	return defineInvitation({
		slug: options.slug,
		...(options.previousSlugs ? { previousSlugs: options.previousSlugs } : {}),
		managedIdentityId: options.managedIdentityId,
		managedIdentityProvenance: options.managedIdentityProvenance,
		createdAt: '2026-08-29T00:00:00.000Z',
		lifecycle: options.lifecycle,
		deliveryScope: options.deliveryScope ?? 'content-only',
		...(options.voice ? { voice: options.voice } : {}),
		eventType: options.eventType,
		title: options.title,
		clientName: options.clientName ?? options.title,
		hostLoginAlias: options.hostLoginAlias,
		clientWhatsapp: '',
		photosReceived: true,
		themeId: options.themeId,
		visualProfileId: options.visualProfileId,
		eventTiming: options.eventTiming,
		assetDir: options.assetDir,
		assets: toAssetSpecs(options.title, options.assetFiles).map((asset) => ({
			...asset,
			...options.assetPresentation?.[asset.key],
		})),
		buildPublishedContent(assetMap) {
			const published = canonicalizeAssetReferences(
				options.content,
				assetMap,
				assetKeys,
			) as Record<string, unknown>;
			if (options.visualProfileId && !published.visualProfileId) {
				published.visualProfileId = options.visualProfileId;
			}
			return published;
		},
	});
}

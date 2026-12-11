/**
 * Unit & Contract tests for scripts/provision/invitations/
 *
 * Tests single-file invitation definition contract, helper, registry,
 * and canonical Romina publication projection.
 */

import { describe, it, expect } from '@jest/globals';
import {
	defineInvitation,
	isExpiredInvitationDefinition,
	resolveDefinitionValidityWindow,
} from '../../scripts/provision/invitations/invitation-definition.ts';
import {
	getInvitationDefinition,
	listActiveInvitationDefinitions,
	listExpiredInvitationDefinitions,
	listInvitationDefinitions,
} from '../../scripts/provision/invitations/registry.ts';
import {
	rominaInvitation,
	ROMINA_EVENT,
	ROMINA_ASSET_SPECS,
	type RominaAssetKey,
} from '../../scripts/provision/invitations/romina-rios-chaparro.ts';
import type { UploadedAssetMap } from '../../scripts/provision/invitations/invitation-definition.ts';
import {
	LEGACY_REVEAL_EXEMPT_SLUGS,
	defineCanonicalInvitation,
	findLegacyRevealViolation,
} from '../../scripts/provision/invitations/canonical-definition.ts';

function buildMockAssets(): UploadedAssetMap<RominaAssetKey> {
	return Object.fromEntries(
		ROMINA_ASSET_SPECS.map((spec, index) => [
			spec.key,
			{
				type: 'uploaded' as const,
				assetId: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
				src: `http://127.0.0.1:54321/storage/v1/object/public/invitation-assets/${spec.key}.webp`,
			},
		]),
	) as UploadedAssetMap<RominaAssetKey>;
}

const TEST_MANAGED_IDENTITY_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

describe('Single-File Invitation Definition Contract & Registry', () => {
	describe('defineInvitation helper', () => {
		it('returns a valid definition object when parameters pass', () => {
			const def = defineInvitation({
				slug: 'test-invitation',
				managedIdentityId: TEST_MANAGED_IDENTITY_ID,
				managedIdentityProvenance: 'persisted',
				createdAt: '2026-07-20T00:00:00.000Z',
				lifecycle: 'in_progress',
				deliveryScope: 'content-and-assets',
				eventType: 'cumple',
				title: 'Test Title',
				clientName: 'Client Name',
				hostLoginAlias: 'client_name',
				themeId: 'luxury-hacienda',
				visualProfileId: 'test-invitation',
				eventTiming: {
					localDateTime: '2026-08-14T17:00',
					timeZone: 'America/Chihuahua',
					startsAtUtc: '2026-08-14T23:00:00.000Z',
				},
				assets: [
					{ key: 'hero', relativePath: 'hero.jpg', displayName: 'Hero', alt: 'Alt' },
				],
				buildPublishedContent: (assets) => ({
					eventType: 'cumple',
					title: 'Test Title',
					theme: { preset: 'luxury-hacienda' },
					sectionOrder: ['location', 'countdown', 'rsvp', 'thankYou'],
					composition: { intersections: {} },
					location: {
						variant: 'standard',
						venues: [
							{
								type: 'reception',
								venueEvent: 'Recepción',
								date: '14 de agosto de 2026',
								time: '5:00 p. m.',
								venueName: 'Salón de prueba',
								address: 'Calle 1',
								city: 'Culiacán, Sinaloa',
							},
						],
					},
					countdown: { variant: 'standard' },
					thankYou: {
						variant: 'standard',
						message: 'Gracias',
						closingName: 'Test Title',
					},
					hero: {
						name: 'Test Title',
						date: '2026-08-14T23:00:00.000Z',
						backgroundImage: assets.hero,
						variant: 'standard',
					},
					rsvp: { variant: 'standard', personalizedAccess: { variant: 'standard' } },
				}),
			});

			expect(def.slug).toBe('test-invitation');
			expect(def.managedIdentityId).toBe(TEST_MANAGED_IDENTITY_ID);
			expect(def.hostLoginAlias).toBe('client_name');
			expect(def.eventType).toBe('cumple');
			expect(def.assets).toHaveLength(1);
		});

		it('throws on missing slug', () => {
			expect(() =>
				defineInvitation({
					slug: '',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/non-empty string slug/);
		});

		it('throws when slug repeats eventType prefix', () => {
			expect(() =>
				defineInvitation({
					slug: 'boda-daniela-y-martin',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'boda',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'daniela_medina',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/must not include eventType/);
		});

		it('throws when slug equals eventType', () => {
			expect(() =>
				defineInvitation({
					slug: 'boda',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'boda',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'daniela_medina',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/must not include eventType/);
		});

		it('throws on invalid hostLoginAlias', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'Bad Alias!',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/hostLoginAlias/);
		});

		it('throws on non-v4 managedIdentityId', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: 'aaaaaaaa-bbbb-1ccc-8ddd-eeeeeeeeeeee',
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/managedIdentityId/);
		});

		it('throws on non-UTC createdAt', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/createdAt/);
		});

		it('throws on invalid lifecycle', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'draft' as never,
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/lifecycle/);
		});

		describe('validity window', () => {
			const timing = {
				localDateTime: '2026-06-20T19:00:00',
				timeZone: 'America/Mexico_City',
				startsAtUtc: '2026-06-21T01:00:00.000Z',
			};

			it('expires a definition after the end of its event anniversary day', () => {
				expect(
					resolveDefinitionValidityWindow({
						eventTiming: timing,
					}).expiresAt?.toISOString(),
				).toBe('2027-06-21T05:59:59.999Z');
				expect(
					isExpiredInvitationDefinition(
						{ eventTiming: timing },
						new Date('2027-06-21T05:59:59.999Z'),
					),
				).toBe(false);
				expect(
					isExpiredInvitationDefinition(
						{ eventTiming: timing },
						new Date('2027-06-21T06:00:00.000Z'),
					),
				).toBe(true);
			});

			it('never expires a definition without an event date', () => {
				expect(
					isExpiredInvitationDefinition(
						{ eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' } },
						new Date('2999-01-01T00:00:00.000Z'),
					),
				).toBe(false);
			});

			it('partitions the registry into active and expired definitions', () => {
				const now = new Date('2030-01-01T00:00:00.000Z');
				const all = listInvitationDefinitions()
					.map((d) => d.slug)
					.sort();
				const split = [
					...listActiveInvitationDefinitions(now).map((d) => d.slug),
					...listExpiredInvitationDefinitions(now).map((d) => d.slug),
				].sort();
				expect(split).toEqual(all);
				expect(listExpiredInvitationDefinitions(now).length).toBeGreaterThan(0);
			});
		});

		it('throws when previousSlugs includes current slug or duplicates', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					previousSlugs: ['test-invitation'],
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/previousSlugs must not include the current slug/);
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					previousSlugs: ['old-slug', 'old-slug'],
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/duplicate/);
		});

		it('throws on absolute or traversal asset paths', () => {
			expect(() =>
				defineInvitation({
					slug: 'test-invitation',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client_name',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [
						{
							key: 'hero',
							relativePath: '../escape.jpg',
							displayName: 'Hero',
							alt: 'Alt',
						},
					],
					buildPublishedContent: () => ({}),
				}),
			).toThrow(/relative path/);
		});

		it('rejects environment-local asset references in content', () => {
			expect(() =>
				defineInvitation({
					slug: 'unsafe-reference',
					managedIdentityId: TEST_MANAGED_IDENTITY_ID,
					managedIdentityProvenance: 'persisted',
					createdAt: '2026-07-20T00:00:00.000Z',
					lifecycle: 'in_progress',
					deliveryScope: 'content-and-assets',
					eventType: 'xv',
					title: 'Title',
					clientName: 'Client',
					hostLoginAlias: 'client',
					themeId: 'theme',
					visualProfileId: 'profile',
					eventTiming: { localDateTime: '', timeZone: '', startsAtUtc: '' },
					assets: [
						{ key: 'hero', relativePath: 'hero.jpg', displayName: 'Hero', alt: 'Alt' },
					],
					buildPublishedContent: () => ({
						hero: {
							type: 'uploaded',
							assetId: '00000000-0000-4000-8000-000000000001',
							src: 'http://127.0.0.1:54321/storage/v1/object/public/invitation-assets/hero.webp',
						},
					}),
				}),
			).toThrow(/semantic key/i);
		});
	});

	describe('Registry', () => {
		it('registers and resolves Romina invitation by slug', () => {
			const resolved = getInvitationDefinition('romina-rios-chaparro');
			expect(resolved).toBe(rominaInvitation);
			expect(resolved.slug).toBe('romina-rios-chaparro');
			expect(resolved.hostLoginAlias).toBe('romina_rios_chaparro');
			expect(resolved.eventType).toBe('xv');
		});

		it('exposes short host login aliases for Abril and Alba', () => {
			expect(getInvitationDefinition('abril-michelle-becerra-rea').hostLoginAlias).toBe(
				'abril_becerra',
			);
			expect(getInvitationDefinition('alba-rosa-quinonez').hostLoginAlias).toBe(
				'alba_quinonez',
			);
		});

		it('lists all registered invitation definitions', () => {
			const list = listInvitationDefinitions();
			expect(list).toEqual(expect.arrayContaining([rominaInvitation]));
		});

		it('throws clean error for unregistered slug', () => {
			expect(() => getInvitationDefinition('unknown-slug')).toThrow(
				/Invitation definition with slug "unknown-slug" not found/i,
			);
		});

		it('future invitations keep unique managedIdentityId and hostLoginAlias', () => {
			const list = listInvitationDefinitions();
			const identities = list.map((d) => d.managedIdentityId);
			const aliases = list.map((d) => d.hostLoginAlias);
			expect(new Set(identities).size).toBe(identities.length);
			expect(new Set(aliases).size).toBe(aliases.length);
			for (const def of list) {
				expect(def.slug).not.toMatch(new RegExp(`^${def.eventType}-`));
				expect(def.managedIdentityId).toMatch(
					/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
				);
				expect(def.createdAt.endsWith('Z')).toBe(true);
				expect(['in_progress', 'published']).toContain(def.lifecycle);
				expect(['content-only', 'content-and-assets', 'assets-only']).toContain(
					def.deliveryScope,
				);
			}
		});
	});

	describe('Romina single-file definition parity', () => {
		it('exports expected event metadata and asset specifications', () => {
			expect(rominaInvitation.slug).toBe(ROMINA_EVENT.slug);
			expect(rominaInvitation.eventType).toBe(ROMINA_EVENT.eventType);
			expect(rominaInvitation.title).toBe(ROMINA_EVENT.title);
			expect(rominaInvitation.assets).toHaveLength(13);
		});

		it('builds published content matching expected projection structure', () => {
			const mockAssets = buildMockAssets();
			const content = rominaInvitation.buildPublishedContent(mockAssets);

			expect(content).toMatchObject({
				eventType: 'xv',
				visualProfileId: 'romina-rios-chaparro',
				_assetSlug: 'romina-rios-chaparro',
				theme: { preset: 'premiere-floral' },
				eventTiming: {
					localDateTime: '2026-08-14T17:00',
					timeZone: 'America/Chihuahua',
					startsAtUtc: '2026-08-14T23:00:00.000Z',
				},
				rsvp: { accessMode: 'personalized-only' },
				envelope: { sealInitials: 'RC' },
			});
			expect(
				(content.hero as { backgroundImage: { assetId: string } }).backgroundImage.assetId,
			).not.toBe(
				(content.hero as { backgroundImageMobile: { assetId: string } })
					.backgroundImageMobile.assetId,
			);
		});
	});
});

describe('Modern reveal rule for new canonical invitations', () => {
	const content = (envelope: Record<string, unknown> | undefined) =>
		({ envelope }) as unknown as Parameters<typeof findLegacyRevealViolation>[0]['content'];
	const check = (
		envelope: Record<string, unknown> | undefined,
		overrides: { slug?: string; lifecycle?: 'in_progress' | 'published' } = {},
	) =>
		findLegacyRevealViolation({
			slug: overrides.slug ?? 'nueva-invitacion',
			lifecycle: overrides.lifecycle ?? 'in_progress',
			content: content(envelope),
		});

	it('accepts an in-progress invitation with a modern revealVariant', () => {
		expect(check({ disabled: false, revealVariant: 'pocket-fold' })).toBeNull();
	});

	it('accepts an in-progress invitation whose envelope is disabled', () => {
		expect(check({ disabled: true })).toBeNull();
	});

	it('rejects an enabled envelope without revealVariant', () => {
		expect(check({ disabled: false, variant: 'jewelry-box' })).toMatch(
			/without envelope\.revealVariant/,
		);
	});

	it('rejects the base storybook-blush envelope', () => {
		expect(check({ variant: 'storybook-blush' })).toMatch(/storybook-blush/);
	});

	it('leaves published definitions and listed legacy slugs untouched', () => {
		expect(check({ variant: 'storybook-blush' }, { lifecycle: 'published' })).toBeNull();
		for (const slug of LEGACY_REVEAL_EXEMPT_SLUGS) {
			expect(check({ variant: 'jewelry-box' }, { slug })).toBeNull();
		}
	});

	it('makes defineCanonicalInvitation throw before building a legacy-reveal definition', () => {
		const options = {
			slug: 'nueva-invitacion',
			lifecycle: 'in_progress',
			content: content({ variant: 'jewelry-box' }),
		} as unknown as Parameters<typeof defineCanonicalInvitation>[0];
		expect(() => defineCanonicalInvitation(options)).toThrow(/without envelope\.revealVariant/);
	});
});

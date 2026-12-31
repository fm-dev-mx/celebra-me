/**
 * The scene is an optional picture inside the notes panel. Content without it, or with a missing
 * asset, keeps the plain notes.
 */
import { adaptEvent } from '@/lib/adapters/event';
import { getEventAsset } from '@/lib/assets/asset-registry';
import { locationSchema } from '@/lib/schemas/content/location.schema';
import brisaDemo from '@/invitations/demos/demo-brisa/content.json';

jest.mock('@/lib/assets/asset-registry', () => ({
	...jest.requireActual('@/lib/assets/asset-registry'),
	getEventAsset: jest.fn(),
}));

const assets = jest.mocked(getEventAsset);
const withAssets = (missing?: string) =>
	assets.mockImplementation((_slug, key) =>
		key === missing
			? undefined
			: { src: `/${key}.webp`, width: 1349, height: 1100, format: 'webp' },
	);

const locationOf = (content: unknown) =>
	adaptEvent({ slug: 'demo-brisa', content } as unknown as Parameters<typeof adaptEvent>[0])
		.sections.location;

describe('dress code scene', () => {
	it('resolves the outfits with their description beside the written dress code', () => {
		withAssets();
		const location = locationOf(brisaDemo);
		expect(location?.indicationsScene?.src).toMatchObject({ src: '/dressCodeReference.webp' });
		expect(location?.indicationsScene?.alt).toBe(brisaDemo.location.indicationsScene.alt);
		expect(location?.indications?.[0]?.text).toContain('Formal de playa');
	});

	it('keeps the plain notes without the field or its asset', () => {
		withAssets();
		const { indicationsScene: _scene, ...plain } = brisaDemo.location;
		expect(locationOf({ ...brisaDemo, location: plain })?.indicationsScene).toBeUndefined();

		withAssets('dressCodeReference');
		expect(locationOf(brisaDemo)?.indicationsScene).toBeUndefined();
	});

	it('requires a description', () => {
		const parse = (indicationsScene: unknown) =>
			locationSchema.safeParse({ ...brisaDemo.location, indicationsScene }).success;
		expect(parse(brisaDemo.location.indicationsScene)).toBe(true);
		expect(parse({ image: 'dressCodeReference' })).toBe(false);
		expect(parse({ image: 'dressCodeReference', alt: '' })).toBe(false);
	});
});

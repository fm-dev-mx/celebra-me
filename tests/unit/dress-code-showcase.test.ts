/**
 * The gala showcase of the star-route dress code: three looks and the reserved fabric. It is
 * additive, so content without it keeps the note rows, and it never renders half a scene.
 */
import { adaptEvent } from '@/lib/adapters/event';
import { getEventAsset } from '@/lib/assets/asset-registry';
import { locationSchema } from '@/lib/schemas/content/location.schema';
import celestialDemo from '@/invitations/demos/demo-xv-celestial-blue/content.json';

jest.mock('@/lib/assets/asset-registry', () => ({
	...jest.requireActual('@/lib/assets/asset-registry'),
	getEventAsset: jest.fn(),
}));

const assets = jest.mocked(getEventAsset);
const withAssets = (missing?: string) =>
	assets.mockImplementation((_slug, key) =>
		key === missing
			? undefined
			: { src: `/${key}.webp`, width: 1080, height: 1350, format: 'webp' },
	);

const reference = () =>
	adaptEvent({ slug: 'demo-xv-celestial-blue', content: celestialDemo } as unknown as Parameters<
		typeof adaptEvent
	>[0]).sections.location?.indicationsReference;

describe('dress code showcase', () => {
	it('resolves the three looks and a decorative fabric beside the full gallery', () => {
		withAssets();
		const result = reference();
		expect(result?.showcase?.looks.map(({ title, audience }) => [title, audience])).toEqual([
			['Plata', 'Para ella'],
			['Azul noche', 'Para él'],
			['Champaña y grafito', 'En pareja'],
		]);
		expect(result?.showcase?.fabric.alt).toBe('');
		// The button promises the first picture plus the gallery.
		expect(result?.label).toBe(`Ver los ${1 + (result?.gallery?.length ?? 0)} ejemplos`);
	});

	it.each(['interlude04', 'dressCodeGallery03'])(
		'falls back to the note rows when %s is missing',
		(missing) => {
			withAssets(missing);
			expect(reference()?.showcase).toBeUndefined();
			expect(reference()?.label).toBeDefined();
		},
	);

	it('accepts exactly three looks and stays optional', () => {
		const { showcase, ...plain } = celestialDemo.location.indicationsReference;
		const parse = (indicationsReference: unknown) =>
			locationSchema.safeParse({ ...celestialDemo.location, indicationsReference }).success;
		expect(parse(plain)).toBe(true);
		expect(parse({ ...plain, showcase })).toBe(true);
		expect(parse({ ...plain, showcase: { ...showcase, looks: showcase.looks.slice(1) } })).toBe(
			false,
		);
	});
});

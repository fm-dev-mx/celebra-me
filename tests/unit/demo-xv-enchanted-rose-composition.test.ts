import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDemoConversion } from '@/lib/invitation/demo-conversion';
import { DEMO_INVITATIONS } from '@/invitations/demos';

const SLUG = 'demo-xv-enchanted-rose';
const DEMO_DIR = join(process.cwd(), 'src/invitations/demos', SLUG);

interface EnchantedRoseContent {
	hero: { backgroundImage: string };
	location: Record<string, unknown>;
	gallery: { items: Array<{ image: string; caption?: string }> };
	thankYou: { image: string };
	interludes: Array<{ image: string }>;
}

const raw = readFileSync(join(DEMO_DIR, 'content.json'), 'utf8');
const content = JSON.parse(raw) as EnchantedRoseContent;

/** Every photograph the guest meets while scrolling, in no particular order. */
function invitationPhotos(): string[] {
	const venues = [...JSON.stringify(content.location).matchAll(/"image":"([^"]+)"/g)].map(
		(match) => match[1],
	);
	return [
		content.hero.backgroundImage,
		...venues,
		...content.gallery.items.map((item) => item.image),
		...content.interludes.map((interlude) => interlude.image),
		content.thankYou.image,
	];
}

describe('demo XV Rosa encantada', () => {
	it('never shows the same photograph twice inside the invitation', () => {
		const photos = invitationPhotos();
		expect(photos).toHaveLength(9);
		expect(new Set(photos).size).toBe(photos.length);
		for (const retired of ['03', '07']) {
			expect(photos).not.toContain(`gallery${retired}`);
			expect(existsSync(join(DEMO_DIR, `assets/gallery-${retired}.webp`))).toBe(false);
		}
	});

	it('reserves the colour of the dress in the photographs', () => {
		expect(raw).toContain('<strong>palo de rosa</strong> está reservado para la quinceañera');
		expect(raw).not.toMatch(/blush<|chambelanes/i);
	});

	it('keeps the whole album and gives the sales panels their own photographs', () => {
		const photos = DEMO_INVITATIONS.find((demo) => demo.slug === SLUG)?.conversionPhotos;
		expect(photos?.gallery.key).toBe('heroDesktop');
		expect(photos?.closing.key).toBe('hero');
		expect(invitationPhotos()).not.toContain(photos?.gallery.key);
		expect(getDemoConversion(SLUG)?.galleryImage?.image).toBeDefined();
	});

	it('links to pages that exist instead of sample addresses', () => {
		expect(raw).not.toMatch(/example/i);
		expect(raw).not.toContain('elpalaciodehierro');
	});

	it('imports every photograph it ships', () => {
		const assets = readFileSync(join(DEMO_DIR, 'assets.ts'), 'utf8');
		for (const file of readdirSync(join(DEMO_DIR, 'assets'))) {
			expect(assets).toContain(`./assets/${file}`);
		}
	});

	it('draws with every piece of art it ships', () => {
		const styles = ['profile.scss', 'composition.scss']
			.map((file) => readFileSync(join(DEMO_DIR, file), 'utf8'))
			.join('\n');
		for (const file of readdirSync(join(DEMO_DIR, 'art'))) {
			// The petals are picked by name inside one mixin.
			const petal = /^petal-(\w+)\.svg$/.exec(file)?.[1];
			expect(styles).toContain(petal ? `'${petal}'` : `./art/${file}`);
		}
	});

	it('joins its sheets with torn paper, never with a white diagonal', () => {
		expect(raw).not.toContain('"folio"');
	});
});

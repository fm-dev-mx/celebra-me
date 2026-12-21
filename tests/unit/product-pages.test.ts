/**
 * @jest-environment node
 */
import { ALBUM_QR_PAGE, PASE_QR_PAGE } from '@/data/product-pages.data';
import { MEMORIES_CHALLENGE_MEDALS } from '@/lib/memories/challenges';

describe('product pages copy', () => {
	it('does not repeat the header link to the demos in a hero', () => {
		for (const page of [ALBUM_QR_PAGE, PASE_QR_PAGE]) {
			expect(page.hero.demo?.href).not.toBe('/demos');
		}
	});

	it('describes the medal card in challenges, with the real Plata goal', () => {
		const [bronze, silver] = MEMORIES_CHALLENGE_MEDALS;
		const alt = ALBUM_QR_PAGE.steps.items
			.map((step) => step.screen)
			.find((screen) => screen.kind === 'card')?.alt;
		const missing = alt?.match(/faltan (\d+) retos para Plata/)?.[1];
		// The card shows Bronce, so the guest has between the two goals.
		expect(silver.goal - Number(missing)).toBeGreaterThanOrEqual(bronze.goal);
		expect(Number(missing)).toBeGreaterThan(0);
	});
});

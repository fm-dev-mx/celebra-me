import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_INVITATIONS } from '@/invitations/demos';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('failed demo exit', () => {
	const error = read('src/components/invitation/InvitationError.astro');
	const route = read('src/pages/[eventType]/[slug].astro');

	it('offers other demos and WhatsApp only when the failing route is a catalog demo', () => {
		expect(error).toContain('demo = false');
		expect(error).toContain('Ver otras demos');
		expect(error).toContain('href="/demos"');
		expect(error).toContain('<WhatsAppButton');
		expect(error).toMatch(/demo \? \(/);
		expect(route).toContain('<InvitationError demo={isCatalogDemo} />');
		expect(route).toContain(
			"const isCatalogDemo = slug.startsWith('demo-') || findDemoByRouteSlug(slug) !== undefined;",
		);
	});

	it('covers every catalog demo with the slug prefix the route checks', () => {
		expect(DEMO_INVITATIONS.length).toBeGreaterThan(0);
		expect(DEMO_INVITATIONS.filter((demo) => !demo.slug.startsWith('demo-'))).toEqual([]);
	});

	it('keeps the plain notice for a client invitation', () => {
		expect(error).toContain('Lo sentimos, esta invitación no está disponible');
	});
});

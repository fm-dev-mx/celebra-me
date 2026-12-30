import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEMO_INVITATIONS } from '@/invitations/demos';
import { getDemoSampleNames } from '@/lib/invitation/demo-routes';

const readSource = (path: string) => readFileSync(join(process.cwd(), 'src', path), 'utf8');
const NAMED = [
	'demo-xv-celestial-blue',
	'demo-xv-enchanted-rose',
	'demo-xv-joyero',
	'demo-xv-serenata',
	'demo-xv-western',
];

describe('demos that show the name typed on the sales page', () => {
	it('are the five XV demos of the page and no other invitation', () => {
		const named = DEMO_INVITATIONS.filter(({ slug }) => getDemoSampleNames(slug));
		expect(named.map(({ slug }) => slug).sort()).toEqual(NAMED);
		expect(getDemoSampleNames('daniela-y-martin')).toBeUndefined();
	});

	it('ask for the name only on a demo, never on the invitation or album of a client', () => {
		expect(readSource('pages/[eventType]/[slug].astro')).toMatch(
			/contentSource === 'static' && page\?\.viewModel\.isDemo \? getDemoSampleNames\(slug\) : undefined/,
		);
		expect(readSource('pages/r/[slug].astro')).toContain(
			'demo ? getDemoSampleNames(space.publicSlug) : undefined',
		);
	});

	it.each(NAMED)('%s lists its longest name first and covers every way it is written', (slug) => {
		const forms = getDemoSampleNames(slug)!;
		expect([...forms].sort((a, b) => b.length - a.length)).toEqual(forms);
		const { hero, rsvp } = JSON.parse(readSource(`invitations/demos/${slug}/content.json`));
		expect(forms).toContain(hero.name);
		expect(forms).toContain(hero.name.split(' ')[0]);
		// The form cuts a name to its first word when it writes the label itself.
		expect(rsvp.labels.notesLabel).toBeTruthy();
	});
});

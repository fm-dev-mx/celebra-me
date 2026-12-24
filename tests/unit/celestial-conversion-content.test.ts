import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const demo = JSON.parse(read('src/invitations/demos/demo-xv-celestial-blue/content.json'));

it('opens on the full-bleed portrait with the split name repeated in the closing', () => {
	expect(demo.hero).toMatchObject({
		variant: 'standard',
		backgroundImage: 'hero',
		backgroundImageDesktop: 'heroDesktop',
		presentation: { nameLeadWords: 1 },
	});
	expect(demo.thankYou.closingNameLeadWords).toBe(1);
	expect(demo.theme.motion).toBe('editorial');
});

it('speaks in her own warm voice instead of a borrowed quote', () => {
	expect(demo.quote.author).toBeUndefined();
	expect(demo.quote.closingLine).toMatch(/usted/);
	expect(JSON.stringify(demo)).not.toMatch(/Paulo Coelho/);
});

it('keeps the family portrait complete and the approved open composition scoped to this demo', () => {
	expect(demo.family.variant).toBe('standard');
	expect(demo.family.featuredImage).toEqual({
		type: 'internal',
		key: 'family',
		delivery: { mode: 'original', width: 1122, height: 1402 },
	});
	expect(demo.family.featuredImageAlt).toBe(
		'Retrato ilustrativo de Camila con vestido azul, acompañada de su madre y su padre.',
	);
	// An empty message keeps the component from adding its default line under the headline.
	expect(demo.family.labels).toMatchObject({
		sectionTitle: 'Gracias a ellos llego a esta noche con el corazón lleno.',
		sectionSubtitle: 'Mi familia',
		sectionMessage: '',
	});
	// The surnames are held together so a narrow column never splits them.
	expect(demo.family.parents).toEqual({
		father: 'Alejandro Torres\u00a0Mendoza',
		mother: 'Mariana Fernanda Rivas\u00a0Hernández',
	});
	expect(demo.family.godparents).toEqual([
		{ name: 'Ricardo Torres\u00a0Mendoza', role: 'Padrino' },
		{ name: 'Daniela Rivas\u00a0Hernández', role: 'Madrina' },
	]);
	expect(read('src/invitations/demos/demo-xv-celestial-blue/assets.ts')).toContain(
		"import family from './assets/family-group.webp'",
	);
	expect(
		fs.existsSync(
			path.join(
				process.cwd(),
				'src/invitations/demos/demo-xv-celestial-blue/assets/family.webp',
			),
		),
	).toBe(true);
});

it('joins the night sections with folio, blend and arch seams in reading order', () => {
	expect(demo.composition.intersections).toEqual({
		family: { family: 'folio', source: 'countdown' },
		'interlude-after-family': { family: 'atmospheric-blend', source: 'family' },
		location: { family: 'arch', source: 'interlude-after-family' },
		'personalized-access': { family: 'stack', source: 'gifts' },
	});
	const order = demo.sectionOrder;
	// One continuous ground, without seams of their own: the dress code pours into the program's
	// afternoon, the gallery takes its midnight and the gifts follow in the same night.
	expect(order[order.indexOf('itinerary') - 1]).toBe('dressCode');
	expect(order[order.indexOf('gallery') - 1]).toBe('itinerary');
	expect(order[order.indexOf('family') - 1]).toBe('countdown');
	expect(order[order.indexOf('gifts') - 1]).toBe('gallery');
	expect(order[order.indexOf('personalizedAccess') - 1]).toBe('gifts');
});

it('counts down right after the opening quote', () => {
	expect(demo.sectionOrder.slice(0, 2)).toEqual(['quote', 'countdown']);
});

it('keeps the configured date, coherent identity and only the family interlude', () => {
	expect(demo.title).toContain('Camila Torres Rivas');
	expect(demo.envelope.sealInitials).toBe('C·T');
	expect(demo.eventTiming).toEqual({
		localDateTime: '2027-09-12T19:00',
		timeZone: 'America/Mexico_City',
		startsAtUtc: '2027-09-13T01:00:00.000Z',
	});
	expect(demo.interludes).toHaveLength(1);
	expect(demo.interludes[0]).toMatchObject({
		image: { type: 'internal', key: 'gallery06' },
		afterSection: 'family',
		height: 'medium',
	});
	// The interlude never repeats a photograph the gallery shows.
	expect(demo.gallery.items.map((item: { image: string }) => item.image)).not.toContain(
		demo.interludes[0].image.key,
	);
	expect(read('src/components/invitation/CountdownTimer.astro')).not.toContain('Math.random');
});
it('places the access pass next to RSVP and marks unverified maps as illustrative', () => {
	const order = demo.sectionOrder;
	expect(order[order.indexOf('rsvp') - 1]).toBe('personalizedAccess');
	expect(demo.rsvp.personalizedAccess).toMatchObject({
		variant: 'keepsake-pass',
		presentationOptions: { passStyle: 'celestial', showAllVenues: true },
	});
	expect(demo.location.introHeading).toEqual(expect.stringMatching(/\S/));
	expect(JSON.stringify(demo)).not.toMatch(/maps\.app\.goo\.gl\/example/);
});

it('keeps the curated paired gallery with six distinct, described photographs', () => {
	const images = demo.gallery.items.map((item: { image: string }) => item.image);
	expect(demo.gallery.variant).toBe('paired-feature-band');
	expect(images).toEqual([
		'gallery05',
		'gallery01',
		'gallery02',
		'gallery07',
		'gallery08',
		'gallery04',
	]);
	expect(new Set(images).size).toBe(6);
	for (const item of demo.gallery.items) {
		expect(item.alt).toEqual(expect.stringMatching(/\S/));
	}
	expect(demo.interludes).toHaveLength(1);
});

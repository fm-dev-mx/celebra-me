import { eventContentSchema } from '@/lib/schemas/content/base-event.schema';
import { CANONICAL_VARIANT_REGISTRY } from '@/lib/invitation/section-variants';

const baseInput = {
	eventType: 'xv',
	title: 'Variant contract fixture',
	isDemo: true,
	theme: { preset: 'jewelry-box' },
	sectionOrder: ['family', 'countdown', 'gallery', 'rsvp'],
	composition: { intersections: {} },
	hero: {
		name: 'Fixture',
		date: '2027-01-01T18:00:00.000Z',
		backgroundImage: '/fixture.webp',
		variant: 'standard',
	},
	family: { variant: 'standard', parents: { father: 'Padre', mother: 'Madre' } },
	countdown: { title: 'Cuenta', variant: 'standard' },
	gallery: { variant: 'uniform-grid', items: [{ image: '/fixture.webp' }] },
	rsvp: { variant: 'standard', personalizedAccess: { variant: 'standard' } },
};

describe('canonical section variant contracts', () => {
	it('keeps the complete closed vocabulary in one registry', () => {
		expect(CANONICAL_VARIANT_REGISTRY).toHaveLength(89);
		expect(CANONICAL_VARIANT_REGISTRY.filter((entry) => entry.default)).toHaveLength(11);
		expect(
			CANONICAL_VARIANT_REGISTRY.map((entry) => `${entry.section}.${entry.variant}`),
		).toEqual(
			expect.arrayContaining([
				'family.split-groups',
				'gallery.editorial-mosaic',
				'thankYou.full-bleed-photo',
			]),
		);
	});

	it('rejects legacy aliases and unknown canonical variants', () => {
		const legacy = eventContentSchema.safeParse({
			...baseInput,
			hero: { ...baseInput.hero, variant: 'split-cover', structuralVariant: 'standard' },
		});
		const unknown = eventContentSchema.safeParse({
			...baseInput,
			hero: { ...baseInput.hero, variant: 'not-a-variant' },
		});

		expect(legacy.success).toBe(false);
		expect(unknown.success).toBe(false);
	});

	it('keeps the still-life cover for heroes with a picture and its quote for a text', () => {
		const { backgroundImage: _picture, ...bareHero } = baseInput.hero;
		const parse = (input: object) => eventContentSchema.safeParse({ ...baseInput, ...input });

		expect(parse({ hero: { ...bareHero, variant: 'still-life' } }).success).toBe(false);
		expect(
			parse({ hero: { ...bareHero, variant: 'still-life', backgroundImage: '/a.webp' } })
				.success,
		).toBe(true);
		expect(
			parse({ quote: { variant: 'still-life', text: 'Verso', author: 'Obra' } }).success,
		).toBe(true);
		expect(parse({ quote: { variant: 'still-life', author: 'Obra' } }).success).toBe(false);
	});

	it('keeps the place cards for four pairs of names', () => {
		const pair = { title: 'Padrinos', items: [{ name: 'Ana' }, { name: 'Luis' }] };
		const accepts = (family: object) =>
			eventContentSchema.safeParse({
				...baseInput,
				family: { variant: 'place-cards', ...family },
			}).success;

		expect(accepts({ groups: [pair, pair, pair, pair] })).toBe(true);
		expect(accepts({ groups: [pair, pair, pair] })).toBe(false);
		expect(
			accepts({
				groups: [pair, pair, pair, { ...pair, items: [...pair.items, { name: 'Eva' }] }],
			}),
		).toBe(false);
		expect(accepts({ groups: [pair, pair, pair, pair], godparents: [{ name: 'Eva' }] })).toBe(
			false,
		);
	});

	it('keeps the gifts still life for envelopes with a text', () => {
		const cash = { type: 'cash', text: 'Habrá un buzón en la recepción.' };
		const accepts = (gifts: object) =>
			eventContentSchema.safeParse({
				...baseInput,
				gifts: { variant: 'still-life', ...gifts },
			}).success;

		expect(accepts({ items: [cash] })).toBe(true);
		expect(accepts({ items: [] })).toBe(false);
		expect(accepts({ items: [{ type: 'cash' }] })).toBe(false);
		expect(accepts({ items: [cash, { type: 'paypal', url: 'https://example.com' }] })).toBe(
			false,
		);
		expect(accepts({ items: [cash], ornament: '/a.webp' })).toBe(false);
	});

	it('keeps the photo moments for three visible venues', () => {
		const venue = {
			type: 'reception',
			venueEvent: 'Recepción',
			venueName: 'Salón',
			address: 'Calle 1',
			date: '2027-05-01',
			time: '14:30',
		};
		const accepts = (venues: object[]) =>
			eventContentSchema.safeParse({
				...baseInput,
				location: { variant: 'photo-moments', venues },
			}).success;

		expect(accepts([venue, venue, venue])).toBe(true);
		expect(accepts([venue, venue])).toBe(false);
		expect(accepts([venue, venue, { ...venue, isVisible: false }])).toBe(false);
	});

	it('rejects incompatible family and location prerequisites', () => {
		const familyResult = eventContentSchema.safeParse({
			...baseInput,
			family: {
				variant: 'split-groups',
				groups: [{ title: 'Solo', items: [{ name: 'Persona' }] }],
			},
		});
		const locationResult = eventContentSchema.safeParse({
			...baseInput,
			location: {
				variant: 'split-map',
				ceremony: {
					venueEvent: 'Ceremonia',
					venueName: 'Lugar',
					address: 'Dirección',
					date: '2027-01-01',
					time: '18:00',
				},
			},
		});
		const mixedLocationResult = eventContentSchema.safeParse({
			...baseInput,
			location: {
				variant: 'standard',
				venues: [
					{
						type: 'ceremony',
						venueEvent: 'Ceremonia',
						venueName: 'Lugar',
						address: 'Dirección',
						date: '2027-01-01',
						time: '18:00',
					},
				],
				ceremony: {
					venueEvent: 'Ceremonia',
					venueName: 'Lugar',
					address: 'Dirección',
					date: '2027-01-01',
					time: '18:00',
				},
			},
		});

		expect(familyResult.success).toBe(false);
		expect(locationResult.success).toBe(false);
		expect(mixedLocationResult.success).toBe(false);
	});

	it('enforces single-keepsake cardinality', () => {
		const empty = eventContentSchema.safeParse({
			...baseInput,
			gallery: { variant: 'single-keepsake', items: [] },
		});
		const exact = eventContentSchema.safeParse({
			...baseInput,
			gallery: { variant: 'single-keepsake', items: [{ image: '/fixture.webp' }] },
		});

		expect(empty.success).toBe(false);
		expect(exact.success).toBe(true);
	});
});

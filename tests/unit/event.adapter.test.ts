import fs from 'node:fs';
import path from 'node:path';
import { adaptEvent } from '@/lib/adapters/event';
import { contentDocumentFromEntry, type EventContentEntry } from '@/lib/content/events';
import {
	HERO_DESKTOP_MEDIA,
	HERO_MOBILE_LANDSCAPE_MEDIA,
	HERO_MOBILE_MEDIA,
} from '@/lib/invitation/hero-image-preload';
import { loadFixture } from '../helpers/json-fixture';

function makeMinimalEvent(location: Record<string, unknown>) {
	return {
		id: 'events/test',
		data: {
			eventType: 'xv',
			title: 'Test Event',
			hero: {
				name: 'Test',
				date: '2027-11-20',
				backgroundImage: { type: 'external', src: '/images/test-bg.jpg' },
			},
			theme: { preset: 'enchanted-rose' },
			location,
		},
	} as EventContentEntry;
}

describe('adaptEvent', () => {
	it('preserves the family image description and original delivery without changing the fallback', () => {
		const fixture = loadFixture('src/invitations/demos/demo-xv-celestial-blue/content.json');
		const event = {
			id: 'event-demos/xv/demo-xv-celestial-blue',
			data: fixture,
		} as EventContentEntry;
		const image = adaptEvent(contentDocumentFromEntry(event)).sections.family?.featuredImage;
		expect(image?.alt).toBe(fixture.family.featuredImageAlt);
		expect(image?.delivery).toEqual({ mode: 'original', width: 1122, height: 1402 });
		delete fixture.family.featuredImageAlt;
		expect(
			adaptEvent(contentDocumentFromEntry(event)).sections.family?.featuredImage?.alt,
		).toBe(fixture.hero.name);
	});

	it('all events default to branding visible when called via adaptEvent (no guest context)', () => {
		const demos = ['demo-xv-editorial', 'demo-xv-enchanted-rose'];

		for (const demoPath of demos) {
			const event = {
				id: demoPath,
				data: loadFixture(`src/invitations/demos/${demoPath}/content.json`),
			} as EventContentEntry;

			expect(adaptEvent(contentDocumentFromEntry(event)).brandingVisibility).toEqual({
				showFooterBranding: true,
				showContactCta: true,
			});
		}
	});

	it('preserves family godparents in the invitation view model', () => {
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.family?.godparents).toEqual([
			{ name: 'Juan Carlos Mendoza', role: 'Padrino de Honor' },
			{ name: 'Ana María López', role: 'Madrina de Honor' },
		]);
	});

	it('keeps godparents undefined when the event omits them', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				family: {
					...fixture.family,
					godparents: undefined,
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.family?.godparents).toBeUndefined();
	});

	it('preserves grouped godparents in the invitation view model', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				family: {
					...fixture.family,
					godparents: undefined,
					godparentGroups: [
						{
							honoreeName: 'Luna Yamileth',
							label: 'De Luna',
							godparents: [{ name: 'Emiliano Pérez Rodríguez', role: 'Padrino' }],
						},
					],
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.family?.godparentGroups).toEqual([
			{
				honoreeName: 'Luna Yamileth',
				label: 'De Luna',
				godparents: [{ name: 'Emiliano Pérez Rodríguez', role: 'Padrino' }],
			},
		]);
	});

	it('resolves demo content blocks and venue data', () => {
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.theme.preset).toBe('jewelry-box');
		expect(viewModel.sections.location?.venues[0]).toBeDefined();
		expect(viewModel.sections.location?.venues[0]?.venueName).toBeDefined();
		expect(viewModel.sections.location?.variant).toBe('standard');
		expect(viewModel.sections.gallery?.variant).toBe('feature-mosaic');
		expect(viewModel.hero.backgroundImage.src).toEqual(expect.any(String));
	});

	it('treats gallery.variant as the canonical structural authority', () => {
		const fixture = loadFixture('src/invitations/demos/demo-xv-editorial/content.json');
		const event = {
			id: 'event-demos/xv/demo-xv-editorial',
			data: {
				...fixture,
				gallery: {
					...fixture.gallery,
					variant: 'uniform-grid',
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.gallery?.variant).toBe('uniform-grid');
	});

	it('passes location intro copy through to the invitation view model', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				location: {
					...fixture.location,
					introEyebrow: 'EL CAMINO AL PALACIO',
					introHeading: 'Ubicación',
					introLede: 'Guarda la ruta y llega con calma.',
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.location).toMatchObject({
			introEyebrow: 'EL CAMINO AL PALACIO',
			introHeading: 'Ubicación',
			introLede: 'Guarda la ruta y llega con calma.',
		});
	});
	it('supports normalized object asset references from the schema layer', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				hero: {
					...fixture.hero,
					backgroundImage: {
						type: 'internal',
						key: 'hero',
					},
					portrait: {
						type: 'external',
						src: '/images/custom-portrait.webp',
					},
					presentation: { portraitEnabled: true },
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.hero.backgroundImage.src).toEqual(expect.any(String));
		expect(viewModel.hero.portrait?.src).toBe('/images/custom-portrait.webp');
	});

	it('passes the hero name split through without altering the full name', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				hero: { ...fixture.hero, presentation: { nameLeadWords: 1 } },
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.hero.nameLeadWords).toBe(1);
		expect(viewModel.hero.name).toBe(fixture.hero.name);
	});

	it('resolves the Primera Comunión catalog demo through its explicit asset slug', () => {
		const event = {
			id: 'event-demos/primera-comunion/demo-primera-comunion-angelic-presence',
			data: loadFixture(
				'src/invitations/demos/demo-primera-comunion-angelic-presence/content.json',
			),
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.id).toBe('demo-primera-comunion-angelic-presence');
		expect(viewModel.theme.preset).toBe('eucharistic-grace');
		expect(viewModel.hero.backgroundImage.src).toEqual(expect.any(String));
		expect(
			viewModel.sections.location?.venues.find((venue) => venue.image)?.image?.src,
		).toEqual(expect.any(String));
		expect(viewModel.sections.thankYou?.image?.src).toEqual(expect.any(String));
	});

	it('resolves backgroundImageMobile when present in hero data', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				hero: {
					...fixture.hero,
					backgroundImageMobile: {
						type: 'external',
						src: '/images/mobile-bg.webp',
					},
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.hero.backgroundImageMobile).toBeDefined();
		expect(viewModel.hero.backgroundImageMobile?.src).toBe('/images/mobile-bg.webp');
	});

	it('honors canonical location presentationOptions', () => {
		const fixture = loadFixture('src/invitations/demos/demo-xv-editorial/content.json');
		const event = {
			id: 'event-demos/xv/demo-xv-editorial',
			data: {
				...fixture,
				location: {
					...fixture.location,
					presentationOptions: {
						...fixture.location?.presentationOptions,
						showFlourishes: false,
					},
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.location?.showFlourishes).toBe(false);
	});

	it('preserves thank-you overlay composition metadata', () => {
		const fixture = loadFixture(
			'src/invitations/demos/demo-bautizo-angelic-presence/content.json',
		);
		const event = {
			id: 'event-demos/bautizo/demo-bautizo-angelic-presence',
			data: {
				...fixture,
				thankYou: {
					...fixture.thankYou,
					overlayAnchor: 'left',
					overlaySafeArea: {
						x: 0.5,
						y: 0.08,
						width: 0.34,
						height: 0.42,
					},
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.thankYou).toMatchObject({
			overlayAnchor: 'left',
			overlaySafeArea: {
				x: 0.5,
				y: 0.08,
				width: 0.34,
				height: 0.42,
			},
		});
	});

	it('keeps interludes independent of the theme preset', () => {
		const event = {
			id: 'event-demos/xv/demo-xv-editorial',
			data: loadFixture('src/invitations/demos/demo-xv-editorial/content.json'),
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.theme.preset).toBe('editorial');
		expect(viewModel.interludes?.every((i) => !('variant' in i))).toBe(true);
		expect(viewModel.interludes?.length).toBeGreaterThan(0);
	});

	it('countdown prefers eventTiming.startsAtUtc over hero date', () => {
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
				eventTiming: {
					localDateTime: '2026-04-25T18:00',
					timeZone: 'America/Mazatlan',
					startsAtUtc: '2026-04-26T01:00:00.000Z',
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeDefined();
		expect(viewModel.sections.countdown?.targetIso).toBe('2026-04-26T01:00:00.000Z');
		expect(viewModel.sections.countdown?.targetSource).toBe('eventTiming');
	});

	it('countdown calendar adds save-the-date links only when addToCalendar is set', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json') as Record<
			string,
			any
		>;
		const build = (addToCalendar?: boolean) =>
			adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/xv/demo-xv-jewelry-box',
					data: {
						...fixture,
						eventTiming: {
							localDateTime: '2026-04-25T18:00',
							timeZone: 'America/Mazatlan',
							startsAtUtc: '2026-04-26T01:00:00.000Z',
						},
						countdown: {
							...fixture.countdown,
							presentationOptions: {
								calendar: {
									mark: 'heart',
									...(addToCalendar ? { addToCalendar } : {}),
								},
							},
						},
					},
				} as EventContentEntry),
			).sections.countdown?.calendar;

		expect(build()?.mark).toBe('heart');
		expect(build()?.links).toBeUndefined();
		expect(build(true)?.links?.googleUrl).toContain('calendar.google.com');
	});

	it('countdown uses centralized legacy fallback when eventTiming is missing', () => {
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...loadFixture('tests/fixtures/content/xv-jewelry-box.json'),
				eventTiming: undefined,
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeDefined();
		expect(viewModel.sections.countdown?.targetIso).toBe(viewModel.hero.date);
		expect(viewModel.sections.countdown?.targetSource).toBe('legacyHeroDate');
	});

	it('does not build countdown data when legacy content has no sectionOrder', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');

		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				countdown: undefined,
				sectionOrder: undefined,
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeUndefined();
	});

	it('countdown is undefined when neither countdown content nor resolvable target exists', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');

		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				countdown: undefined,
				eventTiming: undefined,
				sectionOrder: undefined,
				hero: {
					...fixture.hero,
					date: '2026-06-21',
				},
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeUndefined();
	});

	it('does not inject countdown into an explicit sectionOrder when eventTiming exists', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');

		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				countdown: undefined,
				sectionOrder: [
					'quote',
					'family',
					'location',
					'itinerary',
					'rsvp',
					'gifts',
					'thankYou',
				],
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeUndefined();
		expect(viewModel.sectionOrder).toBeDefined();
		expect(viewModel.sectionOrder).not.toContain('countdown');
	});

	it('does not inject countdown into sectionOrder when no resolvable target exists', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');

		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				countdown: undefined,
				eventTiming: undefined,
				hero: {
					...fixture.hero,
					date: '2026-06-21',
				},
				sectionOrder: [
					'quote',
					'family',
					'location',
					'itinerary',
					'rsvp',
					'gifts',
					'thankYou',
				],
			},
		} as EventContentEntry;

		const viewModel = adaptEvent(contentDocumentFromEntry(event));

		expect(viewModel.sections.countdown).toBeUndefined();
		expect(viewModel.sectionOrder).toBeDefined();
		expect(viewModel.sectionOrder).not.toContain('countdown');
	});

	it('throws for invalid theme presets instead of silently falling back', () => {
		const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
		const event = {
			id: 'event-demos/xv/demo-xv-jewelry-box',
			data: {
				...fixture,
				theme: {
					...fixture.theme,
					preset: 'broken-preset',
				},
			},
		} as EventContentEntry;

		expect(() => adaptEvent(contentDocumentFromEntry(event))).toThrow(
			'[ThemePreset] Invalid preset "broken-preset". Expected one of:',
		);
	});

	describe('location presentation defaults', () => {
		it('does not inject enchanted-rose location copy when intro fields are missing', () => {
			const fixture = loadFixture(
				'src/invitations/demos/demo-xv-enchanted-rose/content.json',
			);
			const location = { ...fixture.location };
			delete location.introEyebrow;
			delete location.introHeading;
			delete location.introLede;
			delete location.indicationsHeading;
			const event = {
				id: 'event-demos/xv/demo-xv-enchanted-rose',
				data: {
					...fixture,
					location,
				},
			} as EventContentEntry;

			const viewModel = adaptEvent(contentDocumentFromEntry(event));

			expect(viewModel.sections.location?.introEyebrow).toBeUndefined();
			expect(viewModel.sections.location?.introHeading).toBeUndefined();
			expect(viewModel.sections.location?.introLede).toBeUndefined();
			expect(viewModel.sections.location?.indicationsHeading).toBe('');
		});

		it('does not override explicit intro fields with theme defaults', () => {
			const event = {
				id: 'event-demos/xv/demo-xv-enchanted-rose',
				data: {
					...loadFixture('src/invitations/demos/demo-xv-enchanted-rose/content.json'),
					location: {
						introEyebrow: 'Custom Eyebrow',
						introHeading: 'Custom Heading',
						introLede: 'Custom Lede',
						indicationsHeading: 'Custom Indications',
						venues: [
							{
								id: 'ceremony',
								type: 'ceremony',
								venueName: 'Test',
								address: 'Test',
								date: '2027-01-01',
								time: '6:00 PM',
							},
						],
					},
				},
			} as EventContentEntry;

			const viewModel = adaptEvent(contentDocumentFromEntry(event));

			expect(viewModel.sections.location?.introEyebrow).toBe('Custom Eyebrow');
			expect(viewModel.sections.location?.introHeading).toBe('Custom Heading');
			expect(viewModel.sections.location?.introLede).toBe('Custom Lede');
			expect(viewModel.sections.location?.indicationsHeading).toBe('Custom Indications');
		});

		it('uses theme default indicationsHeading only when undefined, not when empty string', () => {
			const event = {
				id: 'event-demos/xv/demo-xv-enchanted-rose',
				data: {
					...loadFixture('src/invitations/demos/demo-xv-enchanted-rose/content.json'),
					location: {
						introEyebrow: 'Eyebrow',
						introHeading: 'Heading',
						introLede: 'Lede',
						indicationsHeading: '',
						venues: [
							{
								id: 'ceremony',
								type: 'ceremony',
								venueName: 'Test',
								address: 'Test',
								date: '2027-01-01',
								time: '6:00 PM',
							},
						],
					},
				},
			} as EventContentEntry;

			const viewModel = adaptEvent(contentDocumentFromEntry(event));

			expect(viewModel.sections.location?.indicationsHeading).toBe('');
		});

		it('does not default the indications layout, which picks the dress code design', () => {
			const fixture = loadFixture(
				'src/invitations/demos/demo-xv-enchanted-rose/content.json',
			);
			const adaptWithLayout = (indicationsLayout?: 'list') =>
				adaptEvent(
					contentDocumentFromEntry({
						id: 'event-demos/xv/demo-xv-enchanted-rose',
						data: {
							...fixture,
							location: {
								...fixture.location,
								presentationOptions: { indicationsLayout },
							},
						},
					} as EventContentEntry),
				).sections.location?.indicationsLayout;

			expect(adaptWithLayout()).toBeUndefined();
			expect(adaptWithLayout('list')).toBe('list');
		});

		it('maps dressCode and additionalIndications into location.indications array via published content', () => {
			const event = {
				id: 'events/test',
				data: {
					eventType: 'xv',
					title: 'XV Años',
					hero: {
						name: 'Test',
						date: '2027-11-20',
						backgroundImage: { type: 'external', src: '/images/test-bg.jpg' },
					},
					theme: { preset: 'enchanted-rose' },
					location: {
						venues: [
							{
								id: 'ceremony',
								type: 'ceremony',
								venueName: 'Test',
								address: 'Test',
								date: '2027-01-01',
								time: '6:00 PM',
							},
						],
						indications: [
							{
								iconName: 'DressCode',
								styleVariant: 'reserved',
								text: 'Formal de gala',
							},
							{
								iconName: 'Calendar',
								styleVariant: 'default',
								text: 'Confirma antes del 6 de noviembre.',
							},
						],
					},
				},
			} as EventContentEntry;

			const viewModel = adaptEvent(contentDocumentFromEntry(event));

			const indications = viewModel.sections.location?.indications ?? [];
			expect(indications).toContainEqual(
				expect.objectContaining({
					iconName: 'DressCode',
					styleVariant: 'reserved',
					text: 'Formal de gala',
				}),
			);
			expect(indications).toContainEqual(
				expect.objectContaining({
					iconName: 'Calendar',
					styleVariant: 'default',
					text: 'Confirma antes del 6 de noviembre.',
				}),
			);
		});

		it('passes location.venues through to the view model when present', () => {
			const vm = adaptEvent(
				contentDocumentFromEntry(
					makeMinimalEvent({
						introHeading: 'Ubicaciones',
						venues: [
							{
								id: 'v1',
								type: 'reception',
								label: 'Recepción',
								venueName: 'Salón Principal',
								address: 'Calle 1',
								city: 'Querétaro',
								date: '2027-11-20',
								time: '20:00',
								mapUrl: 'https://maps.example.com',
								googleMapsUrl:
									'https://www.google.com/maps/search/?api=1&query=Salon',
								appleMapsUrl: 'https://maps.apple.com/?q=Salon',
								wazeUrl: 'https://waze.com/ul?q=Salon',
								venueEvent: 'Recepción',
								isVisible: true,
							},
							{
								id: 'v2',
								type: 'custom',
								label: 'Cena',
								venueName: 'Jardín Secreto',
								address: 'Calle 2',
								city: 'Querétaro',
								date: '2027-11-20',
								time: '22:00',
								venueEvent: 'Cena',
								isVisible: true,
							},
						],
					}),
				),
			);
			const loc = vm.sections.location!;

			expect(loc.venues).toBeDefined();
			expect(loc.venues).toHaveLength(2);
			expect(loc.venues![0]!.venueName).toBe('Salón Principal');
			expect(loc.venues![0]!.type).toBe('reception');
			expect(loc.venues![0]!.label).toBe('Recepción');
			expect(loc.venues![0]!.id).toBe('v1');
			expect(loc.venues![0]!.mapUrl).toBe('https://maps.example.com');
			expect(loc.venues![0]!.googleMapsUrl).toBe(
				'https://www.google.com/maps/search/?api=1&query=Salon',
			);
			expect(loc.venues![0]!.appleMapsUrl).toBe('https://maps.apple.com/?q=Salon');
			expect(loc.venues![0]!.wazeUrl).toBe('https://waze.com/ul?q=Salon');
			expect(loc.venues![1]!.venueName).toBe('Jardín Secreto');
			expect(loc.venues![1]!.type).toBe('custom');
		});

		it('resolves venue images through asset registry for venues array', () => {
			const viewModel = adaptEvent(
				contentDocumentFromEntry(
					makeMinimalEvent({
						introHeading: 'Ubicaciones',
						venues: [
							{
								id: 'v1',
								type: 'reception',
								label: 'Recepción',
								venueName: 'Salón',
								address: 'Calle 1',
								date: '2027-11-20',
								time: '20:00',
								image: { type: 'external', src: '/images/venue.jpg' },
								venueEvent: 'Recepción',
								isVisible: true,
							},
						],
					}),
				),
			);

			expect(viewModel.sections.location?.venues?.[0]?.image).toBeDefined();
			expect(viewModel.sections.location?.venues?.[0]?.image?.src).toBe('/images/venue.jpg');
		});

		it('does not filter venues by isVisible in adapter (filtering happens in publish mapper)', () => {
			const viewModel = adaptEvent(
				contentDocumentFromEntry(
					makeMinimalEvent({
						introHeading: 'Ubicaciones',
						venues: [
							{
								id: 'v1',
								type: 'ceremony',
								label: 'Ceremonia',
								venueName: 'Iglesia',
								address: 'Calle 1',
								date: '2027-11-20',
								time: '18:00',
								venueEvent: 'Ceremonia',
								isVisible: false,
							},
							{
								id: 'v2',
								type: 'reception',
								label: 'Recepción',
								venueName: 'Salón',
								address: 'Calle 2',
								date: '2027-11-20',
								time: '20:00',
								venueEvent: 'Recepción',
								isVisible: undefined,
							},
						],
					}),
				),
			);

			expect(viewModel.sections.location?.venues).toHaveLength(2);
			expect(viewModel.sections.location?.venues?.[0]?.isVisible).toBe(false);
			expect(viewModel.sections.location?.venues?.[1]?.isVisible).toBeUndefined();
		});

		it('preserves an explicit empty canonical venues array', () => {
			const viewModel = adaptEvent(
				contentDocumentFromEntry(
					makeMinimalEvent({
						introHeading: 'Ubicaciones',
						venues: [],
					}),
				),
			);

			expect(viewModel.sections.location?.venues).toEqual([]);
		});

		it('passes canonical ceremony and reception venue entries', () => {
			const viewModel = adaptEvent(
				contentDocumentFromEntry(
					makeMinimalEvent({
						introHeading: 'Ubicación',
						venues: [
							{
								id: 'ceremony',
								type: 'ceremony',
								venueName: 'Iglesia',
								address: 'Calle L',
								city: 'Querétaro',
								date: '2027-11-20',
								time: '18:00',
							},
							{
								id: 'reception',
								type: 'reception',
								venueName: 'Salón',
								address: 'Calle R',
								city: 'Querétaro',
								date: '2027-11-20',
								time: '20:00',
							},
						],
					}),
				),
			);

			expect(viewModel.sections.location?.venues.map((venue) => venue.type)).toEqual([
				'ceremony',
				'reception',
			]);
		});

		it('keeps a canonical snapshot without intro fields free of injected theme copy', () => {
			const event = {
				id: 'events/valeria-fixture',
				data: {
					eventType: 'xv',
					title: 'XV Años',
					hero: {
						name: 'Test',
						date: '2027-11-20',
						backgroundImage: { type: 'external', src: '/images/test-bg.jpg' },
					},
					theme: { preset: 'enchanted-rose' },
					location: {
						venues: [
							{
								id: 'ceremony',
								type: 'ceremony',
								venueName: 'Parroquia del Sagrado Corazón',
								address: 'Av. de las Rosas 240',
								city: 'Querétaro',
								date: '20 de noviembre de 2027',
								time: '6:00 PM',
							},
							{
								id: 'reception',
								type: 'reception',
								venueName: 'Salón Imperial',
								address: 'Paseo del Palacio 18',
								city: 'Querétaro',
								date: '20 de noviembre de 2027',
								time: '8:00 PM',
							},
						],
					},
				},
			} as EventContentEntry;

			const viewModel = adaptEvent(contentDocumentFromEntry(event));

			expect(viewModel.sections.location?.introEyebrow).toBeUndefined();
			expect(viewModel.sections.location?.introHeading).toBeUndefined();
			expect(viewModel.sections.location?.introLede).toBeUndefined();
			expect(viewModel.sections.location?.indicationsHeading).toBe('');
		});
	});

	describe('envelope variant resolution', () => {
		it('falls back to the invitation theme preset when envelope.variant is omitted', () => {
			const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
			const viewModel = adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/xv/demo-xv-jewelry-box',
					data: fixture,
				} as EventContentEntry),
			);

			expect(viewModel.theme.preset).toBe('jewelry-box');
			expect(viewModel.envelope.data?.variant).toBe('jewelry-box');
		});

		it('honors an explicit envelope.variant independently of the theme preset', () => {
			const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
			const viewModel = adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/xv/demo-xv-jewelry-box',
					data: {
						...fixture,
						theme: { ...fixture.theme, preset: 'editorial' },
						envelope: {
							...fixture.envelope,
							variant: 'premiere-floral',
						},
					},
				} as EventContentEntry),
			);

			expect(viewModel.theme.preset).toBe('editorial');
			expect(viewModel.envelope.data?.variant).toBe('premiere-floral');
		});
	});

	describe('envelope teaser derivation', () => {
		it('derives a date and venue teaser when teaserDetails is omitted', () => {
			const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
			const viewModel = adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/xv/demo-xv-jewelry-box',
					data: fixture,
				} as EventContentEntry),
			);

			expect(viewModel.envelope.enabled).toBe(true);
			expect(viewModel.envelope.data?.teaserDetails).toBeTruthy();
			expect(viewModel.envelope.data?.teaserDetails).toMatch(/•/);
		});

		it('honors an explicit empty teaser instead of deriving date and venue', () => {
			const fixture = loadFixture('tests/fixtures/content/xv-jewelry-box.json');
			const viewModel = adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/xv/demo-xv-jewelry-box',
					data: {
						...fixture,
						envelope: {
							...fixture.envelope,
							teaserDetails: '',
						},
					},
				} as EventContentEntry),
			);

			expect(viewModel.envelope.enabled).toBe(true);
			expect(viewModel.envelope.data?.teaserDetails).toBe('');
		});
	});

	describe('hero backgroundImageMobileLandscape', () => {
		it('resolves backgroundImageMobileLandscape src and delivery when configured', () => {
			const fixture = loadFixture(
				'src/invitations/demos/demo-bautizo-angelic-presence/content.json',
			);
			const viewModel = adaptEvent(
				contentDocumentFromEntry({
					id: 'event-demos/bautizo/demo-bautizo-angelic-presence',
					data: fixture,
				} as EventContentEntry),
			);

			expect(viewModel.hero.backgroundImageMobileLandscape).toBeDefined();
			expect(viewModel.hero.backgroundImageMobileLandscape?.src).toBeTruthy();

			const externalEvent = makeMinimalEvent({ venues: [] });
			const withExternal = adaptEvent(
				contentDocumentFromEntry({
					...externalEvent,
					data: {
						...externalEvent.data,
						hero: {
							...externalEvent.data.hero,
							backgroundImageMobileLandscape: {
								type: 'external',
								src: '/images/test-landscape.webp',
								delivery: { mode: 'original', width: 1600, height: 900 },
							},
						},
					},
				} as EventContentEntry),
			);

			expect(withExternal.hero.backgroundImageMobileLandscape).toEqual({
				src: '/images/test-landscape.webp',
				delivery: { mode: 'original', width: 1600, height: 900 },
			});
		});

		it('leaves backgroundImageMobileLandscape undefined when omitted', () => {
			const viewModel = adaptEvent(
				contentDocumentFromEntry(makeMinimalEvent({ venues: [] })),
			);
			expect(viewModel.hero.backgroundImageMobileLandscape).toBeUndefined();
		});

		it('orders the mobile-landscape <source> before mobile and desktop in Hero.astro', () => {
			expect(HERO_MOBILE_LANDSCAPE_MEDIA).toContain('orientation: landscape');
			expect(HERO_MOBILE_MEDIA).toBe('(max-width: 991px)');
			expect(HERO_DESKTOP_MEDIA).toBe('(min-width: 992px)');

			const heroSource = fs.readFileSync(
				path.resolve('src/components/invitation/Hero.astro'),
				'utf8',
			);
			const pictureMatch = heroSource.match(/<picture>[\s\S]*?<\/picture>/u);
			expect(pictureMatch).not.toBeNull();
			const pictureBlock = pictureMatch?.[0] ?? '';

			const landscapeIndex = pictureBlock.indexOf('media={HERO_MOBILE_LANDSCAPE_MEDIA}');
			const mobileIndex = pictureBlock.indexOf('media={HERO_MOBILE_MEDIA}');
			const desktopIndex = pictureBlock.indexOf('media={HERO_DESKTOP_MEDIA}');

			expect(landscapeIndex).toBeGreaterThan(-1);
			expect(mobileIndex).toBeGreaterThan(landscapeIndex);
			expect(desktopIndex).toBeGreaterThan(mobileIndex);
		});
	});
});

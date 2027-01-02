import type { ImageDelivery } from '@/lib/assets/image-delivery';
import type {
	CanonicalVariantRegistryEntry,
	CanonicalVariantSection,
} from '@/lib/invitation/section-variants';
export { CROSS_PRESET_REPRESENTATIVE_VARIANTS } from '../../../scripts/screenshot/visual-coverage-contract';

/** Synthetic memory space slug; no client identity and never provisioned. */
export const CANONICAL_MEMORIES_SLUG = 'recuerdos-sinteticos';

export type SyntheticVariantOverrides = {
	section: CanonicalVariantSection;
	variant: string;
	themePreset?: string;
	imageDelivery?: ImageDelivery;
	longContent?: boolean;
};

export interface IncompatiblePrerequisiteExpectation {
	expectedPath: (string | number)[];
	expectedMessageSubstring?: string;
}

function syntheticFamilyNames(variant: string) {
	const names = (...people: string[]) => people.map((name) => ({ name }));
	const godparents = [{ name: 'Carlos Ramos', role: 'Padrino' }];

	switch (variant) {
		case 'place-cards':
			return {
				groups: [
					'Padres de la novia',
					'Padres del novio',
					'Padrinos de anillos',
					'Padrinos de arras',
				].map((title) => ({ title, items: names('Roberto García', 'Lucía Pérez') })),
			};
		case 'split-groups':
		case 'asymmetric-groups':
		case 'framed-groups':
			return {
				groups: [
					{ title: 'Familia Paterna', items: names('Roberto García', 'Lucía Pérez') },
					{ title: 'Familia Materna', items: names('Carlos Ramos', 'Elena Torres') },
				],
				godparents,
			};
		default:
			return { parents: { father: 'Roberto García', mother: 'Lucía Pérez' }, godparents };
	}
}

const SYNTHETIC_BANK_GIFT = {
	type: 'bank',
	title: 'Transferencia bancaria',
	bankName: 'BBVA',
	clabe: '012345678901234567',
	accountHolder: 'Celebrante Principal',
};

export function buildSyntheticVariantEvent(overrides: SyntheticVariantOverrides): {
	id: string;
	data: Record<string, unknown>;
} {
	const { section, variant, themePreset = 'jewelry-box' } = overrides;

	const envelopeVariant = themePreset === 'celestial-blue' ? 'celestial-blue' : 'jewelry-box';
	// The section under test takes the requested variant; every other section stays standard.
	const variantFor = (name: string): string => (section === name ? variant : 'standard');

	const data: Record<string, unknown> = {
		eventType: 'xv',
		isDemo: true,
		templateId: 'xv-synthetic-test',
		_assetSlug: 'demo-xv-jewelry-box',
		title: 'XV Celebración — Modelo Sintético',
		description: 'Invitación sintética para pruebas deterministas de variantes estructurales.',
		theme: {
			fontFamily: 'serif',
			preset: themePreset,
		},
		sectionOrder: [section === 'hero' ? 'family' : section],
		composition: {
			intersections: {},
		},
		hero: {
			name: overrides.longContent ? 'María José Hernández Almaguer' : 'Celebrante Principal',
			label: 'Mis XV Años',
			date: '2026-11-21T18:00:00.000Z',
			backgroundImage: overrides.imageDelivery
				? { type: 'internal', key: 'hero', delivery: overrides.imageDelivery }
				: 'hero',
			...(overrides.imageDelivery
				? {
						backgroundImageMobile: {
							type: 'internal',
							key: 'portrait',
							delivery: overrides.imageDelivery,
						},
					}
				: {}),
			portrait: 'portrait',
			focalPoint: '50% 40%',
			focalPointMobile: '50% 35%',
			variant: variantFor('hero'),
		},
		quote: {
			text: 'Hay momentos en la vida que son inolvidables, y compartirlos con quienes más amamos los hace eternos.',
			author: 'Celebrante',
			variant: variantFor('quote'),
		},
		countdown: {
			title: '¡Falta muy poco!',
			footerText: 'Prepárate para una noche inolvidable',
			variant: variantFor('countdown'),
		},
		family: {
			variant: variantFor('family'),
			...syntheticFamilyNames(variantFor('family')),
		},
		location: {
			variant: variantFor('location'),
			introEyebrow: 'Monterrey nos espera',
			introHeading: 'Sábado, 21 de noviembre de 2026',
			introLede: 'Acompáñanos a celebrar este día tan especial.',
			indications: [
				{
					iconName: 'Crown',
					styleVariant: 'reserved',
					text: 'El color púrpura está reservado para la festejada.',
				},
				{
					iconName: 'Forbidden',
					styleVariant: 'default',
					text: 'Celebración sin niños.',
				},
			],
			presentationOptions: {
				showFlourishes: true,
			},
			venues: [
				{
					type: 'ceremony',
					venueEvent: 'Ceremonia',
					venueName: 'Parroquia de la Sagrada Familia',
					address: 'Avenida Ayuntamiento s/n, Jardines de Guadalupe',
					city: 'Monterrey',
					date: '21 de noviembre de 2026',
					time: '18:00',
					mapUrl: 'https://maps.app.goo.gl/example1',
					appleMapsUrl: 'https://maps.apple.com/?address=Monterrey',
					googleMapsUrl: 'https://maps.app.goo.gl/example1',
					wazeUrl: 'https://waze.com/ul?q=Parroquia',
					image: 'ceremony',
					coordinates: {
						lat: 25.6816,
						lng: -100.252,
					},
					isVisible: true,
				},
				{
					type: 'reception',
					venueEvent: 'Recepción',
					venueName: overrides.longContent
						? 'Jardín de Eventos María de los Ángeles y Salón de Celebraciones'
						: 'Quinta Las Flores',
					address: 'Av. Real de Catorce 123, Col. Valle Alto',
					city: 'Monterrey',
					date: '21 de noviembre de 2026',
					time: '20:00',
					mapUrl: 'https://maps.app.goo.gl/example2',
					appleMapsUrl: 'https://maps.apple.com/?address=Valle+Alto',
					googleMapsUrl: 'https://maps.app.goo.gl/example2',
					wazeUrl: 'https://waze.com/ul?q=Quinta+Las+Flores',
					image: 'reception',
					coordinates: {
						lat: 25.5687,
						lng: -100.2488,
					},
					isVisible: true,
				},
				...(section === 'location' && variant === 'photo-moments'
					? [
							{
								type: 'custom',
								venueEvent: 'Brindis',
								venueName: 'Terraza del salón',
								address: 'Avenida Ayuntamiento s/n, Jardines de Guadalupe',
								city: 'Monterrey',
								date: '21 de noviembre de 2026',
								time: '21:00',
								isVisible: true,
							},
						]
					: []),
			],
			mapStyle: 'dark',
		},
		itinerary: {
			variant: variantFor('itinerary'),
			items: [
				{
					iconName: 'Church',
					label: 'Ceremonia Religiosa',
					description: 'Misa de acción de gracias en la parroquia.',
					time: '18:00',
				},
				{
					iconName: 'Reception',
					label: 'Recepción',
					description: 'Bienvenida a los invitados.',
					time: '20:00',
				},
				{
					iconName: 'Waltz',
					label: 'Vals',
					description: 'Vals principal.',
					time: '21:30',
				},
				{
					iconName: 'Dinner',
					label: 'Cena',
					description: 'Cena formal.',
					time: '22:30',
				},
				{
					iconName: 'Sparkles',
					label: 'Cierre',
					description: 'Fin del evento.',
					time: '01:00',
				},
			],
		},
		gallery: {
			eyebrow: 'Galería',
			title: 'Momentos Especiales',
			variant: section === 'gallery' ? variant : 'uniform-grid',
			items:
				section === 'gallery' && variant === 'paired-portraits'
					? [
							{ key: 'g1', image: 'gallery01', caption: 'Foto 1' },
							{ key: 'g2', image: 'gallery02', caption: 'Foto 2' },
						]
					: section === 'gallery' && variant === 'single-keepsake'
						? [{ key: 'g1', image: 'gallery01', caption: 'Recuerdo Principal' }]
						: section === 'gallery' && variant === 'paired-feature-band'
							? [
									{ key: 'g1', image: 'gallery01' },
									{ key: 'g2', image: 'gallery02', layoutRole: 'feature' },
									{ key: 'g3', image: 'gallery03' },
								]
							: section === 'gallery' &&
								  (variant === 'feature-stack' || variant === 'rising-stack')
								? [
										{ key: 'g1', image: 'gallery01', layoutRole: 'feature' },
										{ key: 'g2', image: 'gallery02', layoutRole: 'standard' },
										{ key: 'g3', image: 'gallery03', layoutRole: 'wide' },
									]
								: section === 'gallery' && variant === 'photo-booth'
									? Array.from({ length: 8 }, (_, index) => ({
											key: `g${index + 1}`,
											image: `gallery0${(index % 3) + 1}`,
										}))
									: [
											{ key: 'g1', image: 'gallery01', caption: 'Foto 1' },
											{ key: 'g2', image: 'gallery02', caption: 'Foto 2' },
											{ key: 'g3', image: 'gallery03', caption: 'Foto 3' },
										],
		},
		gifts: {
			variant: variantFor('gifts'),
			title: 'Mesa de Regalos',
			subtitle: 'Tu presencia es mi mejor regalo, pero si deseas tener un detalle:',
			items: [
				...(variantFor('gifts') === 'still-life' ? [] : [SYNTHETIC_BANK_GIFT]),
				{
					type: 'cash',
					title: 'Lluvia de Sobres',
					text: 'Recepción de sobres el día del evento.',
				},
			],
		},
		rsvp: {
			variant: variantFor('rsvp'),
			title: 'Confirmación de Asistencia',
			subcopy: 'Favor de confirmar tu asistencia antes del 1 de noviembre.',
			personalizedAccess: {
				variant: variantFor('personalizedAccess'),
				title: 'Pase de Acceso',
				subtitle: 'Este pase muestra los accesos asignados.',
				footerText: 'Acceso válido para adultos y niños.',
				// A keepsake pass must name one of its printed styles.
				...(section === 'personalizedAccess' && variant === 'keepsake-pass'
					? { presentationOptions: { passStyle: 'celestial' } }
					: {}),
			},
		},
		thankYou: {
			variant: variantFor('thankYou'),
			message: 'Gracias por acompañarme en este día tan especial e inolvidable.',
			closingName: 'Celebrante Principal',
			closingPhrase: 'Con cariño,',
			date: '21 de noviembre de 2026',
			image: 'portrait',
		},
		...(section === 'memories'
			? { memories: { variant, publicSlug: CANONICAL_MEMORIES_SLUG } }
			: {}),
		envelope: {
			variant: envelopeVariant,
		},
		music: {
			url: 'https://media.celebra-me.com/shared/sample.mp3',
			autoPlay: false,
			title: 'Música de fondo',
		},
		navigation: [
			{ label: 'Inicio', href: '#hero' },
			{ label: 'Ubicación', href: '#location' },
		],
		interludes: [],
		sharing: {
			whatsappTemplate: '¡Estás invitado a celebrar mis XV años!',
			shareMessages: {
				invitation: '¡Estás invitado a celebrar mis XV años!',
				reminder: 'Recordatorio: Mis XV años se acercan.',
			},
		},
	};

	return {
		id: 'event-demos/xv/demo-xv-jewelry-box',
		data,
	};
}

/** Gallery variants that need three photos; two make them incompatible. */
const TWO_ITEM_INCOMPATIBLE_GALLERIES = new Set([
	'feature-stack',
	'rising-stack',
	'mirrored-mosaic',
	'album-assemble',
	'pinned-track',
	'photo-booth',
]);

/** Thank-you variants that require a photo. */
const IMAGE_THANK_YOU_VARIANTS = new Set([
	'full-bleed-photo',
	'portrait-letter',
	'inked-letter',
	'portrait-keepsake',
	'last-song',
	'veiled-photo',
]);

function makeLocationIncompatible(data: Record<string, unknown>, variant: string): void {
	if (variant === 'split-map') {
		const location = data.location as Record<string, unknown>;
		location.venues = [
			{
				type: 'ceremony',
				venueEvent: 'Ceremonia',
				venueName: 'Parroquia',
				address: 'Calle 1',
				date: '2026-11-21',
				time: '18:00',
				isVisible: true,
			},
		];
	} else if (
		variant === 'stacked-venue-plates' ||
		variant === 'arched-scenes' ||
		variant === 'night-route' ||
		variant === 'star-route' ||
		variant === 'photo-moments'
	) {
		const location = data.location as Record<string, unknown>;
		location.venues = [(location.venues as Array<unknown>)[0]];
	} else if (variant === 'program-sheet' || variant === 'pinned-program') {
		const location = data.location as Record<string, unknown>;
		location.venues = (location.venues as Array<Record<string, unknown>>).map((venue) => ({
			...venue,
			isVisible: false,
		}));
	}
}

const GROUPED_FAMILY_VARIANTS = new Set([
	'split-groups',
	'asymmetric-groups',
	'framed-groups',
	'place-cards',
]);

const ITEMIZED_GIFT_VARIANTS = new Set([
	'editorial-catalog',
	'gift-tag',
	'framed-card',
	'sealed-envelope',
	'still-life',
]);

export function buildIncompatiblePrerequisiteEvent(
	entry: CanonicalVariantRegistryEntry,
): Record<string, unknown> {
	const validEvent = buildSyntheticVariantEvent({
		section: entry.section,
		variant: entry.variant,
	});
	const data = structuredClone(validEvent.data) as Record<string, unknown>;

	switch (entry.section) {
		case 'hero':
			if (
				[
					'editorial-cover',
					'split-cover',
					'night-arch',
					'veiled-arch',
					'framed-portrait',
					'passe-partout-portrait',
					'bleed-portrait',
					'cased-portrait',
					'disco-stage',
					'ceremonial-portrait',
					'still-life',
				].includes(entry.variant)
			) {
				const hero = data.hero as Record<string, unknown>;
				delete hero.backgroundImage;
			}
			break;
		case 'family':
			if (entry.variant === 'ceremonial-family')
				delete (data.family as Record<string, unknown>).variant;
			if (GROUPED_FAMILY_VARIANTS.has(entry.variant)) {
				const family = data.family as Record<string, unknown>;
				family.groups = [{ title: 'Solo Uno', items: [{ name: 'Solo' }] }];
			}
			break;
		case 'location':
			makeLocationIncompatible(data, entry.variant);
			break;
		case 'itinerary':
			if (
				entry.variant === 'timeline-paper' ||
				entry.variant === 'editorial-ledger' ||
				entry.variant === 'editorial-program' ||
				entry.variant === 'stacked-cards'
			) {
				const itinerary = data.itinerary as Record<string, unknown>;
				delete itinerary.items;
			}
			break;
		case 'gallery':
			if (entry.variant === 'single-keepsake') {
				const gallery = data.gallery as Record<string, unknown>;
				gallery.items = [{ image: 'gallery01' }, { image: 'gallery02' }];
			} else if (TWO_ITEM_INCOMPATIBLE_GALLERIES.has(entry.variant)) {
				const gallery = data.gallery as Record<string, unknown>;
				gallery.items = [{ image: 'gallery01' }, { image: 'gallery02' }];
			} else if (entry.variant === 'paired-feature-band') {
				const gallery = data.gallery as Record<string, unknown>;
				gallery.items = [
					{ image: 'gallery01' },
					{ image: 'gallery02' },
					{ image: 'gallery03' },
				];
			} else {
				const gallery = data.gallery as Record<string, unknown>;
				delete gallery.items;
			}
			break;
		case 'gifts':
			if (ITEMIZED_GIFT_VARIANTS.has(entry.variant)) {
				(data.gifts as Record<string, unknown>).items = [{ type: 'invalid' }];
			}
			break;
		case 'thankYou':
			if (IMAGE_THANK_YOU_VARIANTS.has(entry.variant)) {
				const thankYou = data.thankYou as Record<string, unknown>;
				delete thankYou.image;
			} else if (
				entry.variant === 'editorial-back-cover' ||
				entry.variant === 'ceremonial-closing' ||
				entry.variant === 'still-life'
			) {
				const thankYou = data.thankYou as Record<string, unknown>;
				delete thankYou.closingName;
			}
			break;
		case 'countdown':
			delete (data.countdown as Record<string, unknown>).variant;
			break;
		case 'rsvp':
		case 'personalizedAccess':
			delete (data.rsvp as Record<string, unknown>).personalizedAccess;
			break;
		case 'memories':
			delete (data.memories as Record<string, unknown>).publicSlug;
			break;
		case 'quote':
			delete (data.quote as Record<string, unknown>).text;
			break;
	}

	return data;
}

export function getIncompatiblePrerequisiteExpectation(
	entry: CanonicalVariantRegistryEntry,
): IncompatiblePrerequisiteExpectation {
	switch (entry.section) {
		case 'hero':
			return { expectedPath: ['hero', 'backgroundImage'] };
		case 'family':
			if (entry.variant === 'ceremonial-family')
				return { expectedPath: ['family', 'variant'] };
			return {
				expectedPath: ['family', 'groups'],
				expectedMessageSubstring:
					entry.variant === 'place-cards' ? 'exactly four groups' : '>=2',
			};
		case 'location':
			if (entry.variant === 'split-map') {
				return {
					expectedPath: ['location', 'variant'],
					expectedMessageSubstring: 'split-map requires at least one visible venue',
				};
			}
			if (entry.variant === 'program-sheet' || entry.variant === 'pinned-program') {
				return {
					expectedPath: ['location', 'variant'],
					expectedMessageSubstring: `${entry.variant} requires at least one visible venue`,
				};
			}
			return {
				expectedPath: ['location', 'variant'],
				expectedMessageSubstring:
					entry.variant === 'photo-moments'
						? 'photo-moments requires exactly three visible venues'
						: `${entry.variant} requires at least two visible venues`,
			};
		case 'itinerary':
			return { expectedPath: ['itinerary', 'items'] };
		case 'gallery':
			if (entry.variant === 'single-keepsake') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring: 'single-keepsake requires exactly one gallery item',
				};
			}
			if (entry.variant === 'mirrored-mosaic') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring:
						'mirrored-mosaic requires at least three gallery items',
				};
			}
			if (entry.variant === 'album-assemble') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring:
						'album-assemble requires three to eight gallery items',
				};
			}
			if (entry.variant === 'photo-booth') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring: 'photo-booth requires exactly eight gallery items',
				};
			}
			if (entry.variant === 'feature-stack' || entry.variant === 'rising-stack') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring: `${entry.variant} requires at least three gallery items`,
				};
			}
			if (entry.variant === 'pinned-track') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring: 'pinned-track requires at least three gallery items',
				};
			}
			if (entry.variant === 'paired-feature-band') {
				return {
					expectedPath: ['gallery', 'items'],
					expectedMessageSubstring:
						'paired-feature-band requires at least one item with layoutRole=feature',
				};
			}
			return { expectedPath: ['gallery', 'items'] };
		case 'gifts':
			return { expectedPath: ['gifts', 'items', 0] };
		case 'thankYou':
			if (IMAGE_THANK_YOU_VARIANTS.has(entry.variant)) {
				return { expectedPath: ['thankYou', 'image'] };
			}
			return { expectedPath: ['thankYou', 'closingName'] };
		case 'countdown':
			return { expectedPath: ['countdown', 'variant'] };
		case 'rsvp':
		case 'personalizedAccess':
			return { expectedPath: ['rsvp', 'personalizedAccess'] };
		case 'memories':
			return { expectedPath: ['memories', 'publicSlug'] };
		case 'quote':
			return { expectedPath: ['quote', 'text'] };
	}
}

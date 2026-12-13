import { defineCanonicalInvitation } from '../../../../scripts/provision/invitations/canonical-definition.ts';
import type { CanonicalEventContentInput } from '../../../lib/schemas/content/base-event.schema.ts';
import { createShareMessages } from '../../../lib/rsvp/services/shared/share-message-defaults.ts';

/**
 * Wedding invitation on the jewelry-box-wedding preset as ivory stationery: paper, pearl, ink,
 * taupe, cocoa and champagne, with Pinyon Script and Cinzel for the names, Cormorant Garamond for
 * the prose and Instrument Sans for practical data. No photographs of the couple: two interpretive
 * architectural artworks (the parish at golden hour and the reception garden at night) open the
 * ceremony and the evening. The pass slides under the RSVP sheet as one stacked chapter.
 */
const WEDDING_TIMING = {
	localDateTime: '2027-03-13T17:00',
	timeZone: 'America/Mazatlan',
	startsAtUtc: '2027-03-14T00:00:00.000Z',
} as const;

const BRIDE_NAME = 'Nancy';
const GROOM_NAME = 'Jacobo';
const COUPLE_NAME = `${BRIDE_NAME} y ${GROOM_NAME}`;
const COUPLE_SIGNATURE = `${BRIDE_NAME} & ${GROOM_NAME}`;
const CITY = 'Los Mochis, Sinaloa';
const EVENT_DATE_LONG = '13 de marzo de 2027';
const EVENT_DATE_HEADING = 'Sábado, 13 de marzo de 2027';
const RSVP_DEADLINE = '13 de febrero de 2027';
const PARISH = 'Parroquia Santo Niño de la Salud';
const GARDEN = 'El Encanto – Jardín de Eventos';

const SCHEDULE = {
	mass: '17:00',
	reception: '20:00',
	entrance: '20:30',
	firstDance: '21:00',
	dinner: '21:30',
	dance: '22:30',
	farewell: '01:00',
} as const;

// A first publication cannot carry `memories.publicSlug`: the release gate needs the memory space,
// and the space needs the published event (docs/core/memories-first-publication-spec.md). Production
// published the event (v0.88.0) and created the space, so the card is on.
const MEMORIES_SPACE_READY = true;
const SLUG = 'nancy-y-jacobo';

const content: CanonicalEventContentInput = {
	eventType: 'boda',
	isDemo: false,
	title: `Nuestra boda — ${COUPLE_NAME}`,
	description: `${COUPLE_NAME} se casan. Sábado ${EVENT_DATE_LONG}, ${CITY}.`,
	theme: { preset: 'jewelry-box-wedding', motion: 'editorial' },
	eventTiming: WEDDING_TIMING,
	sectionOrder: [
		'quote',
		'countdown',
		'family',
		'location',
		'itinerary',
		'gifts',
		'personalizedAccess',
		'rsvp',
		...(MEMORIES_SPACE_READY ? (['memories'] as const) : []),
		'thankYou',
	],
	composition: {
		intersections: {
			quote: { family: 'atmospheric-blend', source: 'hero' },
			'interlude-after-family': { family: 'overlap', source: 'family' },
			location: { family: 'atmospheric-blend', source: 'interlude-after-family' },
			itinerary: { family: 'atmospheric-blend', source: 'location' },
			'interlude-after-itinerary': { family: 'overlap', source: 'itinerary' },
			gifts: { family: 'atmospheric-blend', source: 'interlude-after-itinerary' },
			'personalized-access': { family: 'arch', source: 'gifts' },
			// The RSVP sheet rises over the pinned pass, so both read as one chapter.
			rsvp: { family: 'stack', source: 'personalized-access' },
			thankYou: {
				family: 'atmospheric-blend',
				source: MEMORIES_SPACE_READY ? 'memories' : 'rsvp',
			},
		},
	},
	hero: {
		name: BRIDE_NAME,
		secondaryName: GROOM_NAME,
		label: 'Nuestra boda',
		// Hero formats its display date in UTC; eventTiming owns the real instant.
		date: '2027-03-13T12:00:00.000Z',
		variant: 'ceremonial-portrait',
		// The hero schema needs a fallback image; the composition draws a typographic cover and the
		// portrait stays off. The share image fills it so every photograph keeps one delivery role.
		backgroundImage: 'ogShare',
		presentation: { portraitEnabled: false },
	},
	envelope: {
		disabled: false,
		variant: 'jewelry-box',
		revealVariant: 'ivory-medallion',
		sealStyle: 'wax',
		sealIcon: 'wax-medallion',
		sealInitials: 'N·J',
		cardTagline: EVENT_DATE_HEADING,
		microcopy: 'Toque para abrir la invitación',
		teaserDetails: `${EVENT_DATE_LONG} · Los Mochis`,
	},
	quote: {
		text: 'Las muchas aguas no podrán apagar el amor, ni lo ahogarán los ríos.',
		author: 'Cantar de los Cantares 8:7',
	},
	countdown: {
		variant: 'framed-scene',
		title: 'Comienza la cuenta regresiva',
		footerText: CITY,
	},
	family: {
		presentation: 'text-only',
		variant: 'asymmetric-groups',
		groups: [
			{
				title: 'Padres de la novia',
				items: [
					{ name: 'Lucio Osuna Miranda' },
					{ name: 'María Tonantzin Villalobos Soto' },
				],
			},
			{
				title: 'Padres del novio',
				items: [
					{ name: 'Omar Talik Cedano Ponce' },
					{ name: 'Mayte Yadira Rojo Carranza' },
				],
			},
		],
		godparents: [
			{ name: 'Yesika Dunely Villalobos Soto' },
			{ name: 'Jesús Enrique Soto Vega' },
		],
		labels: {
			sectionSubtitle: 'Nuestras familias',
			sectionTitle: 'Con la bendición de Dios y de nuestros padres',
			godparentsTitle: 'Padrinos',
			sectionMessage: 'Su amor y guía nos acompañan en este día.',
		},
	},
	interludes: [
		{
			image: 'interludeParish',
			afterSection: 'family',
			alt: 'Interpretación artística de la Parroquia Santo Niño de la Salud al atardecer, con su torre blanca entre palmas',
			height: 'tall',
			focalPoint: '50% 34%',
		},
		{
			image: 'interludeGarden',
			afterSection: 'itinerary',
			alt: 'Interpretación artística de un jardín de eventos de noche, con series de luces sobre las mesas',
			height: 'tall',
			focalPoint: '50% 55%',
		},
	],
	location: {
		accessPolicy: { visibility: 'public' },
		mapStyle: 'dark',
		variant: 'stacked-venue-plates',
		presentation: 'simple',
		presentationOptions: {
			showFlourishes: true,
			showNavigationButtons: false,
			venueCard: 'plate-last',
		},
		introEyebrow: CITY,
		introHeading: EVENT_DATE_HEADING,
		introLede: 'La misa y la recepción marcarán dos momentos de una misma celebración.',
		venues: [
			{
				type: 'ceremony',
				id: 'ceremony-santo-nino',
				venueEvent: 'Misa',
				venueName: PARISH,
				address: 'Lic. Benito Juárez S/N, Mochicahui, 81257 Los Mochis, Sin.',
				city: CITY,
				date: EVENT_DATE_LONG,
				time: SCHEDULE.mass,
				googleMapsUrl: 'https://maps.app.goo.gl/Ahdb29SrPRNwXzpQ9',
			},
			{
				type: 'reception',
				id: 'reception-el-encanto',
				venueEvent: 'Recepción',
				venueName: GARDEN,
				address: 'Blvd. Rosales Sur, frente al CUM, Ejido 9 de Diciembre, Los Mochis, Sin.',
				city: CITY,
				date: EVENT_DATE_LONG,
				time: SCHEDULE.reception,
				googleMapsUrl:
					'https://www.google.com/maps/search/?api=1&query=El+Encanto+Jard%C3%ADn+de+Eventos+Los+Mochis',
			},
		],
		indicationsHeading: 'Consideraciones',
		indications: [
			{
				title: 'Celebración',
				iconName: 'FlowerSeal',
				styleVariant: 'default',
				text: 'Celebración reservada para adultos.',
			},
		],
	},
	itinerary: {
		variant: 'editorial-ledger',
		title: 'Programa del día',
		subtitle: 'Acompáñenos a vivir cada momento de nuestra celebración.',
		items: [
			{
				iconName: 'Church',
				label: 'Nos damos el sí',
				time: SCHEDULE.mass,
				description: `Misa en la ${PARISH}.`,
			},
			{
				iconName: 'Reception',
				label: 'Recepción',
				time: SCHEDULE.reception,
				description: 'Bienvenida en El Encanto.',
			},
			{ iconName: 'Rings', label: 'Entrada de los novios', time: SCHEDULE.entrance },
			{
				iconName: 'Waltz',
				label: `Primer baile de ${COUPLE_NAME}`,
				time: SCHEDULE.firstDance,
			},
			{ iconName: 'Dinner', label: 'Cena', time: SCHEDULE.dinner },
			{ iconName: 'Party', label: '¡A bailar!', time: SCHEDULE.dance },
			{ iconName: 'Toast', label: 'Despedida de los novios', time: SCHEDULE.farewell },
		],
	},
	gifts: {
		variant: 'standard',
		title: 'Lluvia de sobres',
		subtitle:
			'Su presencia es nuestro mejor regalo. Si desea tener un detalle con nosotros, le agradecemos profundamente su muestra de afecto.',
		items: [
			{
				type: 'cash',
				title: 'Sobres',
				text: 'Podrá entregarnos su obsequio en un sobre durante la recepción.',
				iconName: 'Enveloped',
			},
		],
	},
	rsvp: {
		variant: 'formal-register',
		title: 'Confirme su asistencia',
		subcopy: `Le pedimos registrar su respuesta a más tardar el ${RSVP_DEADLINE}. El número de lugares corresponde al pase asignado.`,
		accessMode: 'personalized-only',
		confirmationMode: 'api',
		confirmationMessage: 'Su respuesta quedó registrada. Le esperamos.',
		responseMessages: {
			confirmed: {
				title: 'Confirmación recibida, {guestName}.',
				subtitle: 'Su lugar quedó registrado para la celebración.',
			},
			declined: {
				title: 'Registramos su aviso, {guestName}.',
				subtitle: 'Agradecemos que nos lo haya hecho saber.',
			},
		},
		calendar: {
			title: `Boda de ${COUPLE_NAME}`,
			description: `Misa en la ${PARISH} (5:00 p. m.) y recepción en ${GARDEN} (8:00 p. m.). ${CITY}.`,
			startsAt: WEDDING_TIMING.startsAtUtc,
		},
		personalizedAccess: {
			variant: 'formal-pass',
			presentationOptions: { checkInQr: true },
			ticket: {
				signature: COUPLE_SIGNATURE,
				monogram: 'N · J',
			},
			title: 'Pase personal',
			subtitle: 'Será un placer celebrar con usted.',
			noteText: 'Su pase incluye a {count} {personWord}. Gracias por acompañarnos.',
			footerText: 'Confirme su asistencia y celebremos juntos.',
		},
	},
	...(MEMORIES_SPACE_READY
		? {
				memories: {
					variant: 'card',
					publicSlug: SLUG,
					title: 'Comparta sus fotos de la boda',
					description:
						'Suba aquí las fotos y videos que tome durante la celebración para guardarlos en un solo álbum.',
					actionLabel: 'Subir fotos y videos',
					footerText: `${COUPLE_SIGNATURE} · ${EVENT_DATE_LONG}`,
				},
			}
		: {}),
	thankYou: {
		// The garden at night, cropped closer to the lights, closes the evening the second interlude opened.
		variant: 'veiled-photo',
		image: 'thankYouGarden',
		message:
			'Gracias por acompañarnos en el comienzo de esta nueva etapa y por hacer de este día un recuerdo inolvidable.',
		closingName: COUPLE_SIGNATURE,
		date: EVENT_DATE_LONG,
	},
	sharing: {
		ogImage: 'ogShare',
		ogDescription: `Sábado ${EVENT_DATE_LONG} · ${CITY}. Misa a las 5:00 p. m. y recepción a las 8:00 p. m.`,
		shareMessages: createShareMessages(
			'Hola {{invitado}}: con mucho cariño le compartimos la invitación a la boda de Nancy y Jacobo.\n\n{{enlace}}\n\nEn ella encontrará los detalles y podrá confirmar su asistencia.',
		),
	},
};

export default defineCanonicalInvitation({
	slug: SLUG,
	eventType: 'boda',
	title: `Nuestra boda — ${COUPLE_NAME}`,
	clientName: 'Nancy Jazmín Osuna Villalobos',
	themeId: 'jewelry-box-wedding',
	visualProfileId: 'nancy-y-jacobo',
	eventTiming: WEDDING_TIMING,
	content,
	managedIdentityId: '869057e5-a9d8-4286-8b6b-ca3af0ba6b94',
	managedIdentityProvenance: 'persisted',
	lifecycle: 'published',
	hostLoginAlias: 'nancy_osuna',
	assetDir: 'src/invitations/clients/nancy-y-jacobo/assets',
	assetFiles: {
		interludeParish: 'interlude-parish.webp',
		interludeGarden: 'interlude-garden.webp',
		thankYouGarden: 'thank-you-garden.webp',
		ogShare: 'og-share.webp',
	},
	deliveryScope: 'content-and-assets',
});

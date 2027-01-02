import { defineCanonicalInvitation } from '../../../../scripts/provision/invitations/canonical-definition.ts';
import type { CanonicalEventContentInput } from '../../../lib/schemas/content/base-event.schema.ts';
import { createShareMessages } from '../../../lib/rsvp/services/shared/share-message-defaults.ts';

/**
 * Wedding invitation without photographs, in navy and sky blue. Two silk ribbons, one for each
 * family, cross on cotton paper and hold the rings: the opening films it and the cover keeps it.
 */
const SLUG = 'diana-y-jose-enrique';
const WEDDING_TIMING = {
	localDateTime: '2027-05-01T13:00',
	timeZone: 'America/Mexico_City',
	startsAtUtc: '2027-05-01T19:00:00.000Z',
} as const;

const BRIDE_NAME = 'Diana';
const GROOM_NAME = 'José Enrique';
const COUPLE_NAME = `${BRIDE_NAME} y ${GROOM_NAME}`;
const CITY = 'Melchor Ocampo, Estado de México';
const EVENT_DATE_LONG = '1 de mayo de 2027';
const PARISH = 'Parroquia de Santa María de la Visitación';
const HALL = 'Salón Santa María';
const HALL_ADDRESS = 'Emiliano Zapata, manzana 001, Visitación, Melchor Ocampo';
const HALL_MAP_URL = 'https://maps.app.goo.gl/nydQifrr8FBhDepBA';
const FILMS = `/videos/${SLUG}`;

const content: CanonicalEventContentInput = {
	eventType: 'boda',
	isDemo: false,
	title: `Nuestra boda — ${COUPLE_NAME}`,
	description: `${COUPLE_NAME} se casan. Sábado ${EVENT_DATE_LONG}, ${CITY}.`,
	theme: { preset: 'jewelry-box-wedding', motion: 'editorial' },
	eventTiming: WEDDING_TIMING,
	composition: { intersections: {} },
	sectionOrder: [
		'quote',
		'countdown',
		'family',
		'location',
		'gifts',
		'personalizedAccess',
		'rsvp',
		'thankYou',
	],
	hero: {
		name: BRIDE_NAME,
		secondaryName: GROOM_NAME,
		label: 'Nuestra boda',
		tagline: CITY,
		// Hero formats its display date in UTC; eventTiming owns the real instant.
		date: '2027-05-01T12:00:00.000Z',
		variant: 'still-life',
		// The last frames of the opening, so the film ends on the cover itself.
		backgroundImage: `${FILMS}/opening-open.webp`,
		backgroundImageDesktop: `${FILMS}/opening-wide-open.webp`,
	},
	envelope: {
		disabled: false,
		variant: 'jewelry-box',
		revealVariant: 'tied-ribbons',
		sealStyle: 'ribbon',
		guestLabel: 'Para',
		cardTagline: CITY,
		microcopy: 'Toque para unir los listones',
		teaserDetails: '',
		openingVideo: {
			webm: `${FILMS}/opening.webm`,
			mp4: `${FILMS}/opening.mp4`,
			poster: `${FILMS}/opening-closed.webp`,
			lastFrame: `${FILMS}/opening-open.webp`,
			wide: {
				webm: `${FILMS}/opening-wide.webm`,
				mp4: `${FILMS}/opening-wide.mp4`,
				poster: `${FILMS}/opening-wide-closed.webp`,
				lastFrame: `${FILMS}/opening-wide-open.webp`,
			},
		},
	},
	quote: {
		variant: 'still-life',
		text: 'Sobre todo\nrevístanse de amor,\nque es el lazo\nde la perfecta unión.',
		author: 'Colosenses 3:14',
	},
	countdown: {
		variant: 'ringed-day',
		title: 'Marque este día',
		presentationOptions: { calendar: { mark: 'ring', addToCalendar: true } },
	},
	family: {
		variant: 'place-cards',
		groups: [
			{
				title: 'Padres de la novia',
				items: [{ name: 'Patricia Hernández' }, { name: 'Fernando Maldonado' }],
			},
			{
				title: 'Padres del novio',
				items: [{ name: 'Ana Álvarez' }, { name: 'José Ornelas' }],
			},
			{
				title: 'Padrinos de anillos',
				items: [{ name: 'Abril Ibarra' }, { name: 'Javier Ornelas' }],
			},
			{
				title: 'Padrinos de arras',
				items: [{ name: 'Ventura Bravo' }, { name: 'Víctor Ornelas' }],
			},
		],
		labels: { sectionTitle: 'Los primeros lugares son para ellos' },
	},
	location: {
		accessPolicy: { visibility: 'public' },
		variant: 'photo-moments',
		presentation: 'simple',
		presentationOptions: { indicationsLayout: 'still-life' },
		introHeading: 'Un día, tres encuentros',
		introLede: `Sábado ${EVENT_DATE_LONG}`,
		venues: [
			{
				type: 'ceremony',
				id: 'ceremony-santa-maria',
				venueEvent: 'Misa',
				venueName: PARISH,
				address: 'Miguel Hidalgo 1, Visitación, Melchor Ocampo',
				city: CITY,
				date: EVENT_DATE_LONG,
				time: '13:00',
				googleMapsUrl: 'https://maps.app.goo.gl/tRzsLMA89o8bUVEi8',
			},
			{
				type: 'reception',
				id: 'reception-santa-maria',
				venueEvent: 'Recepción',
				venueName: HALL,
				address: HALL_ADDRESS,
				city: CITY,
				date: EVENT_DATE_LONG,
				time: '14:30',
				googleMapsUrl: HALL_MAP_URL,
			},
			{
				type: 'custom',
				id: 'civil-santa-maria',
				venueEvent: 'Boda civil',
				venueName: HALL,
				label: 'En el mismo salón',
				address: HALL_ADDRESS,
				city: CITY,
				date: EVENT_DATE_LONG,
				time: '15:30',
				googleMapsUrl: HALL_MAP_URL,
			},
		],
		indications: [
			{
				title: 'Vestimenta semiformal',
				iconName: 'DressCode',
				styleVariant: 'default',
				text: 'Reservamos el azul marino para el novio y el blanco para la novia.',
			},
		],
	},
	gifts: {
		variant: 'still-life',
		title: 'Lluvia de sobres',
		subtitle: 'Su presencia es nuestro mejor regalo.',
		items: [
			{
				type: 'cash',
				title: 'Sobres',
				text: 'Si desea tener un detalle con nosotros, podrá entregarlo en un sobre durante la recepción.',
				iconName: 'Enveloped',
			},
		],
	},
	rsvp: {
		variant: 'formal-register',
		title: 'Confirme su asistencia',
		subcopy: 'Le pedimos responder a más tardar el 1 de abril de 2027.',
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
			description: `Misa en la ${PARISH} (1:00 p. m.) y recepción en el ${HALL} (2:30 p. m.). ${CITY}.`,
			startsAt: WEDDING_TIMING.startsAtUtc,
		},
		personalizedAccess: {
			variant: 'formal-pass',
			presentationOptions: { checkInQr: true },
			ticket: { signature: COUPLE_NAME, monogram: 'D · J' },
			title: 'Pase personal',
			subtitle: 'Será un placer celebrar con usted.',
			noteText: 'Su pase incluye a {count} {personWord}.',
			footerText: 'Confirme su asistencia y celebremos juntos.',
		},
	},
	thankYou: {
		variant: 'still-life',
		message: 'Gracias por acompañarnos en el día en que unimos nuestras vidas.',
		closingName: COUPLE_NAME,
		date: EVENT_DATE_LONG,
	},
	sharing: {
		ogImage: 'ogShare',
		ogDescription: `Sábado ${EVENT_DATE_LONG} · ${CITY}. Misa a la 1:00 p. m. y recepción a las 2:30 p. m.`,
		shareMessages: createShareMessages(
			`Hola {{invitado}}: con mucho cariño le compartimos la invitación a nuestra boda.\n\n{{enlace}}\n\nEn ella encontrará los detalles y podrá confirmar su asistencia. ${COUPLE_NAME}`,
		),
	},
};

export default defineCanonicalInvitation({
	slug: SLUG,
	eventType: 'boda',
	title: `Nuestra boda — ${COUPLE_NAME}`,
	clientName: 'Diana Hernández',
	themeId: 'jewelry-box-wedding',
	visualProfileId: SLUG,
	eventTiming: WEDDING_TIMING,
	content,
	managedIdentityId: '6a4380dc-ab28-4cb1-8b18-0179d597bcc6',
	managedIdentityProvenance: 'owner-approved',
	lifecycle: 'in_progress',
	hostLoginAlias: 'diana_hernandez',
	assetDir: 'src/invitations/clients/diana-y-jose-enrique/assets',
	assetFiles: { ogShare: 'og-share.webp' },
	deliveryScope: 'content-and-assets',
});

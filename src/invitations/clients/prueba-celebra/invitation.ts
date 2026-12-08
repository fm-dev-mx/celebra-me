import { defineCanonicalInvitation } from '../../../../scripts/provision/invitations/canonical-definition.ts';
import type { CanonicalEventContentInput } from '../../../lib/schemas/content/base-event.schema.ts';
import { PRUEBA_CELEBRA } from '../../../lib/invitation/qa-invitations.ts';

/**
 * Permanent QA invitation. It exists in every environment so the owner and agents can exercise
 * every sellable feature without touching a client invitation. The celebrant, family, venues,
 * program and gifts are fictitious and say so; the event sits in 2030 so nothing expires. The
 * look is the modern sage-champagne preset with the night-envelope opening, and the photographs
 * are the Celebra-me demo photographs, never client assets. QA isolation reads
 * `qa-invitations.ts`; a test keeps this definition's slug in that list.
 */
const TIMING = {
	localDateTime: '2030-06-15T20:00',
	timeZone: 'America/Mexico_City',
	startsAtUtc: '2030-06-16T02:00:00.000Z',
} as const;

// A first publication cannot carry `memories.publicSlug`: the release gate needs the memory space,
// and the space needs the published event (docs/core/memories-first-publication-spec.md). Off until
// Production has published the event and `prod:apply` patches (the reset) created the space; a later
// PR turns it on and `prod:apply` runs again. Preview already has its space and runs it off too.
const MEMORIES_SPACE_READY = false;

const CELEBRANT_NAME = 'Celebra Prueba';
const EVENT_DATE_LABEL = '15 de junio de 2030';

const content: CanonicalEventContentInput = {
	eventType: 'xv',
	isDemo: false,
	title: `Mis XV Años — ${CELEBRANT_NAME}`,
	description: `Invitación de prueba de Celebra-me. Sábado ${EVENT_DATE_LABEL}, Ciudad de México.`,
	theme: { preset: 'sage-champagne', fontFamily: 'serif', motion: 'editorial' },
	eventTiming: TIMING,
	sectionOrder: [
		'quote',
		'countdown',
		'location',
		'dressCode',
		'family',
		'itinerary',
		'gallery',
		'gifts',
		'personalizedAccess',
		'rsvp',
		...(MEMORIES_SPACE_READY ? (['memories'] as const) : []),
		'thankYou',
	],
	composition: {
		intersections: {
			thankYou: { family: 'arch', source: MEMORIES_SPACE_READY ? 'memories' : 'rsvp' },
			quote: { family: 'atmospheric-blend', source: 'hero' },
		},
	},
	interludes: [
		{
			image: 'interlude01',
			afterSection: 'family',
			alt: 'Una hilera de olivos al atardecer sobre el pasto dorado.',
			height: 'medium',
			presentation: 'framed',
		},
	],
	hero: {
		variant: 'night-arch',
		name: 'Celebra',
		label: 'Invitación de prueba',
		scrollLabel: 'Descubra más',
		date: '2030-06-15T12:00:00.000Z',
		backgroundImage: 'hero',
		focalPoint: '72% 62%',
		focalPointMobile: '72% 62%',
		presentation: { venueIndex: 0, timeFormat: '12h' },
	},
	envelope: {
		disabled: false,
		revealVariant: 'night-envelope',
		cardLabel: 'INVITACIÓN DE PRUEBA',
		envelopeName: CELEBRANT_NAME,
		teaserDetails: '15 · JUN · 2030 · PRUEBA',
		cardName: 'Celebra',
		guestPlacement: 'outside-envelope',
		sealStyle: 'wax',
		sealIcon: 'monogram',
		sealInitials: 'C',
		documentLabel: 'C · XV',
		stampText: 'XV',
		stampYear: '2030',
		microcopy: 'Esta es una invitación de prueba',
		tooltipText: 'Abrir invitación',
	},
	quote: {
		text: 'Esta es una invitación de prueba de Celebra-me.',
		closingLine: 'Nadie está invitado de verdad: aquí se revisa que todo funcione.',
	},
	family: {
		variant: 'standard',
		presentation: 'text-only',
		parentsOrder: 'father-first',
		parents: { father: 'Padre de Prueba', mother: 'Madre de Prueba' },
		godparents: [
			{ name: 'Madrina de Prueba', role: 'Madrina' },
			{ name: 'Padrino de Prueba', role: 'Padrino' },
		],
		labels: {
			sectionTitle: 'Mi familia',
			sectionSubtitle: '',
			parentsTitle: 'Mis papás',
			godparentsTitle: 'Mis padrinos',
			sectionMessage:
				'Los nombres de esta invitación son ficticios. Usted puede probar cada sección sin afectar a nadie.',
		},
	},
	countdown: {
		variant: 'written-days',
		title: 'Faltan',
		footerText: 'para la fecha de prueba',
	},
	location: {
		variant: 'program-sheet',
		accessPolicy: { visibility: 'public' },
		mapStyle: 'minimal',
		presentationOptions: {
			showCalendarLinks: true,
			indicationsLayout: 'enclosure',
			showNavigationButtons: false,
		},
		introHeading: 'Lugares de prueba',
		introLede: 'Los lugares y horarios son ficticios; sirven para revisar el diseño.',
		indicationsHeading: 'Código de vestimenta',
		indications: [
			{
				iconName: 'DressCode',
				styleVariant: 'default',
				title: 'Formal',
				text: 'Texto de prueba para el código de vestimenta.',
			},
			{
				iconName: 'DressCode',
				styleVariant: 'reserved',
				title: 'Verde salvia',
				text: 'Color reservado de prueba para la quinceañera.',
			},
		],
		venues: [
			{
				type: 'ceremony',
				venueEvent: 'Ceremonia de prueba',
				venueName: 'Capilla de Prueba',
				address: 'Espacio ficticio · Ciudad de México',
				city: 'Ciudad de México',
				date: '2030-06-15',
				time: '20:00',
				isVisible: true,
			},
			{
				type: 'reception',
				venueEvent: 'Recepción de prueba',
				venueName: 'Salón de Prueba',
				address: 'Espacio ficticio · Ciudad de México',
				city: 'Ciudad de México',
				date: '2030-06-15',
				time: '21:30',
				isVisible: true,
			},
		],
	},
	itinerary: {
		variant: 'editorial-ledger',
		title: 'Programa de prueba',
		items: [
			{
				time: '20:00',
				iconName: 'Church',
				label: 'Ceremonia',
				description: 'Horario de prueba.',
			},
			{
				time: '21:30',
				iconName: 'Reception',
				label: 'Recepción',
				description: 'Horario de prueba.',
			},
			{ time: '22:30', iconName: 'Waltz', label: 'Vals', description: 'Horario de prueba.' },
			{ time: '23:00', iconName: 'Dinner', label: 'Cena', description: 'Horario de prueba.' },
			{ time: '00:30', iconName: 'Party', label: 'Baile', description: 'Horario de prueba.' },
		],
	},
	gallery: {
		variant: 'album-assemble',
		eyebrow: '',
		title: 'Galería de prueba',
		subtitle: 'Fotografías de demostración de Celebra-me.',
		items: [
			{
				image: 'gallery01',
				alt: 'Quinceañera sonríe junto a un muro de piedra clara con enredadera.',
				focalPoint: '50% 30%',
			},
			{
				image: 'gallery02',
				alt: 'Un ramo de rosas blancas y ramas de olivo con listón verde salvia junto a unas zapatillas.',
				focalPoint: '50% 50%',
			},
			{
				image: 'gallery03',
				alt: 'Quinceañera camina por un sendero entre olivos sosteniendo su falda.',
				focalPoint: '60% 45%',
			},
			{
				image: 'gallery04',
				alt: 'Quinceañera ríe con su ramo entre las manos.',
				focalPoint: '50% 35%',
			},
			{
				image: 'gallery05',
				alt: 'Quinceañera bajo una pérgola iluminada.',
				focalPoint: '65% 40%',
			},
		],
	},
	gifts: {
		variant: 'gift-tag',
		title: 'Mesa de regalos de prueba',
		presentation: 'catalog',
		subtitle: 'Datos ficticios: no existe ninguna mesa de regalos ni buzón real.',
		items: [
			{
				type: 'store',
				title: 'Tienda de prueba',
				url: 'https://example.com/mesa-de-regalos-de-prueba',
				tableNumber: '000000',
			},
			{
				type: 'cash',
				title: 'Buzón de prueba',
				text: 'Texto de prueba para el buzón de sobres.',
			},
		],
	},
	rsvp: {
		variant: 'reply-card',
		title: '¿Me acompaña?',
		subcopy: 'Esta es una invitación de prueba; su respuesta sirve para revisar el flujo.',
		lockedMessage:
			'Esta invitación es personal. Abra el enlace de prueba que se le entregó para ver su lugar.',
		guestCap: 4,
		accessMode: 'personalized-only',
		confirmationMode: 'api',
		flow: 'steps',
		personalizedAccess: {
			variant: 'reply-card',
			title: 'Su lugar de prueba ya está apartado',
			subtitle: 'Lleva su nombre.',
			footerText: 'Confírmelo abajo.',
			presentationOptions: { checkInQr: true },
		},
		labels: {
			name: 'Su nombre',
			guestHint: 'Tiene {count} lugares. Si vienen menos, ajústelo aquí.',
			stepAttendance: '¿Contamos con usted?',
			stepDetails: '¿Cuántas personas vienen?',
			notesLabel: 'Nombres de quienes asistirán',
			notesPlaceholder: 'Escriba el nombre de cada persona que llegará, también de los niños',
		},
		confirmationMessage: 'Respuesta de prueba registrada.',
		responseMessages: {
			confirmed: {
				title: 'Su lugar está listo, {guestName}.',
				subtitle: 'Si algo cambia, puede modificar su respuesta aquí mismo.',
			},
			declined: {
				title: 'Gracias por avisar, {guestName}.',
				subtitle: 'Puede cambiar su respuesta cuando quiera.',
			},
		},
	},
	...(MEMORIES_SPACE_READY
		? {
				memories: {
					variant: 'card',
					publicSlug: PRUEBA_CELEBRA.slug,
					title: 'Comparta sus fotos de prueba',
					description:
						'Suba aquí fotos y videos de prueba; solo quien organiza y usted podrán verlos.',
					actionLabel: 'Subir fotos y videos',
					footerText: 'Álbum QR · invitación de prueba',
				},
			}
		: {}),
	thankYou: {
		variant: 'portrait-keepsake',
		image: 'thankYouPortrait',
		focalPoint: '50% 35%',
		message:
			'Gracias por revisar esta invitación de prueba. Todo lo que aquí aparece es ficticio.',
		closingName: 'Celebra',
		closingPhrase: 'Celebra Prueba · XV años · Ciudad de México · MMXXX',
	},
	navigation: [
		{ label: 'Lugar', href: '#event-location' },
		{ label: 'Familia', href: '#family-section' },
		{ label: 'Programa', href: '#itinerary' },
		{ label: 'Galería', href: '#galeria' },
		{ label: 'Regalos', href: '#regalos' },
		{ label: 'Confirmar', href: '#rsvp' },
	],
	music: {
		url: 'https://media.celebra-me.com/shared/music/in-this-moment-43b9990a6e989695303d12079cab826951ade8b599eb0f73ed092431a81baf92.mp3',
		title: '«In This Moment», Scott Buckley',
		control: 'equalizer',
		autoPlay: true,
		fadeInSeconds: 2,
		creditsUrl: '/music/in-this-moment-credits.html',
	},
	sharing: {
		ogImage: 'ogShare',
		ogDescription: `Sábado ${EVENT_DATE_LABEL} · Invitación de prueba de Celebra-me.`,
		shareMessages: {
			invitation:
				'Hola, {{invitado}}: esta es una invitación de prueba de Celebra-me. Aquí está su pase:\n\n{{enlace}}',
			reminder:
				'Hola, {{invitado}}: {{hora_evento}} Esto es un recordatorio de prueba.\n\n{{enlace}}',
		},
	},
};

export default defineCanonicalInvitation({
	// Literal for static readers (post-deploy smoke); the QA marker lives in qa-invitations.ts.
	slug: 'prueba-celebra',
	eventType: 'xv',
	title: `Mis XV Años — ${CELEBRANT_NAME}`,
	clientName: 'Celebra-me (invitación de prueba)',
	themeId: 'sage-champagne',
	visualProfileId: 'prueba-celebra',
	eventTiming: TIMING,
	content,
	managedIdentityId: '256d7107-4972-43b2-89f8-89689162b9a4',
	managedIdentityProvenance: 'persisted',
	lifecycle: 'published',
	hostLoginAlias: 'prueba_celebra',
	assetDir: 'src/invitations/clients/prueba-celebra/assets',
	assetFiles: {
		hero: 'hero.webp',
		interlude01: 'interlude.webp',
		gallery01: 'gallery-01.webp',
		gallery02: 'gallery-02.webp',
		gallery03: 'gallery-03.webp',
		gallery04: 'gallery-04.webp',
		gallery05: 'gallery-05.webp',
		thankYouPortrait: 'closing.webp',
		ogShare: 'og-share.webp',
	},
	deliveryScope: 'content-and-assets',
});

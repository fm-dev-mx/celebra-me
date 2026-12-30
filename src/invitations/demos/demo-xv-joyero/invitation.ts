import { buildDemoFilm } from '@/lib/invitation/demo-entry-catalog';
import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

const THUMBNAIL_ALT = 'Ivanna de espaldas con vestido champaña, abriendo unas puertas de hierro';

export default defineDemoInvitation({
	slug: 'demo-xv-joyero',
	eventType: 'xv',
	routeSlug: 'joyero',
	entries: ['estuche', 'carta', 'revista', 'pista'],
	sampleName: {
		forms: ['Ivanna Mondragón Solórzano', 'Ivanna Mondragón', 'Ivanna'],
		unnamedClips: {
			carta: [0.77, 2.7],
			estuche: [1.57, 3.1],
			revista: [1.7, 2.75],
			pista: [1.1, 3.8],
		},
	},
	entryContent: {
		// Its wine roses suit the ivory and gold of this demo, so the two share one film.
		carta: {
			openingVideo: buildDemoFilm('demo-xv-enchanted-rose', 'opening'),
			cardTagline: 'Salón La Vitrina',
		},
		revista: {
			coverEdition: 'XV',
			coverLines: ['Una noche en marfil y oro', 'Retrato de sus quince años'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'interlude03',
			alt: 'Tocador antiguo con espejo dorado, junto a una ventana al atardecer',
		},
		closing: { key: 'interlude04', alt: 'Patio de arcos de cantera al atardecer' },
	},
	ogImageAlt: 'Ivanna con vestido champaña, corona dorada y ramo, en un patio de arcos',
	showroom: {
		title: 'Joyero',
		styleName: 'Joyero',
		description:
			'Papelería marfil con oro champaña: un joyero de terciopelo que se abre hasta la corona, un pase grabado y retratos enmarcados.',
		styleTags: ['Elegante', 'Clásica'],
		views: 10,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 45,
		ctaMessage: 'Hola, quisiera conocer el estilo Joyero para una invitación de XV años.',
		thumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 25%' },
		selectorThumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 25%' },
	},
});

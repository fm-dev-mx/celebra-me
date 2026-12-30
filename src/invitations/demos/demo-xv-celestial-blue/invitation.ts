import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-celestial-blue',
	eventType: 'xv',
	routeSlug: 'celestial',
	entries: ['carta', 'estuche', 'revista'],
	sampleName: {
		forms: ['Camila Torres Rivas', 'Camila Torres', 'Camila'],
		unnamedClips: { carta: [0.75, 2.7], estuche: [1.57, 3.1], revista: [1.4, 2.75] },
	},
	entryContent: {
		estuche: { teaserDetails: '12 de septiembre de 2027' },
		revista: {
			coverEdition: 'XV',
			coverLines: ['Una noche bajo las estrellas', 'Retrato de sus quince años'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'interlude03',
			alt: 'Mesas con manteles azules en un jardín con luces, al anochecer.',
		},
		closing: {
			key: 'interlude04',
			alt: 'El tul azul del vestido sobre una terraza de piedra, de noche.',
		},
	},
	showroom: {
		title: 'Celestial',
		description: 'Una noche bajo las estrellas, en tonos azules y acentos dorados.',
		styleTags: ['Elegante', 'Luminosa'],
		views: 40,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'Celestial',
		ctaMessage:
			'Hola, revisé la demo de XV Celestial y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Vista principal del demo de XV años estilo Celestial',
			objectPosition: '50% 26%',
		},
		selectorThumbnail: {
			key: 'portrait',
			alt: 'Retrato del demo de XV años estilo Celestial',
			objectPosition: '50% 20%',
		},
	},
});

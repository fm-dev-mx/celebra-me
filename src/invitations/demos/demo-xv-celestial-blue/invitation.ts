import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-celestial-blue',
	eventType: 'xv',
	routeSlug: 'celestial',
	galleryConversion: false,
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

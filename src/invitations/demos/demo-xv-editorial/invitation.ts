import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-editorial',
	eventType: 'xv',
	routeSlug: 'editorial',
	entries: ['revista', 'estuche', 'rosas', 'pista'],
	entryContent: {
		estuche: { teaserDetails: '18 de septiembre de 2027' },
	},
	conversionPhotos: {
		gallery: {
			key: 'hero',
			alt: 'Valentina con tiara y vestido negro bordado en oro.',
		},
		closing: {
			key: 'gallery05',
			alt: 'Valentina gira en el salón y la falda se abre.',
		},
	},
	showroom: {
		title: 'Editorial',
		description: 'Una noche de gala en negro y champán, compuesta como revista.',
		styleTags: ['Moderna', 'Limpia'],
		views: 10,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 40,
		styleName: 'Editorial',
		ctaMessage:
			'Hola, revisé la demo de XV Editorial y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Vista principal del demo de XV años estilo Editorial',
			objectPosition: '50% 24%',
		},
		selectorThumbnail: {
			key: 'hero',
			alt: 'Vista principal del demo de XV años estilo Editorial',
			objectPosition: '50% 24%',
		},
	},
});

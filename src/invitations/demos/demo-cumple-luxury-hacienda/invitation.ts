import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-cumple-luxury-hacienda',
	eventType: 'cumple',
	routeSlug: 'hacienda',
	entries: ['carta', 'pista', 'revista'],
	entryContent: {
		revista: {
			coverEdition: '60 años',
			coverLines: ['Seis décadas de historia', 'Retrato de una vida en la hacienda'],
		},
	},
	showroom: {
		title: 'Cumpleaños estilo Hacienda',
		description: 'Atardecer entre agaves y cena de gala en la hacienda.',
		styleTags: ['hacienda', 'cálida'],
		views: 2,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'Hacienda',
		ctaMessage:
			'Hola, revisé la demo de cumpleaños Hacienda y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Don Alberto ríe al atardecer, con el sombrero en la mano, frente a los agaves',
		},
	},
});

import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-enchanted-rose',
	eventType: 'xv',
	routeSlug: 'rose',
	conversionPhotos: {
		gallery: {
			key: 'portrait',
			alt: 'Isabella Rose sonríe con las manos juntas junto al muro de cantera de la hacienda',
		},
		closing: {
			key: 'hero',
			alt: 'Isabella Rose de cuerpo entero junto a la fuente del jardín',
		},
	},
	showroom: {
		title: 'Rosa encantada',
		description: 'Floral y romántica.',
		styleTags: ['Floral', 'Romántica'],
		views: 20,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 30,
		styleName: 'Rosa encantada',
		ctaMessage:
			'Hola, revisé la demo de XV Rosa encantada y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Vista principal del demo de XV años estilo Rosa encantada',
			objectPosition: '50% 24%',
		},
		selectorThumbnail: {
			key: 'portrait',
			alt: 'Retrato del demo de XV años estilo Rosa encantada',
			objectPosition: '50% 18%',
		},
	},
});

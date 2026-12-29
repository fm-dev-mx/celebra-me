import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-enchanted-rose',
	eventType: 'xv',
	routeSlug: 'rose',
	entries: ['rosas', 'estuche', 'revista', 'cuento'],
	entryContent: {
		revista: {
			coverEdition: 'XV',
			coverLines: ['Un jardín en palo de rosa', 'Retrato de sus quince años'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'heroDesktop',
			alt: 'Isabella Rose sonríe con su vestido palo de rosa junto a la capilla',
		},
		closing: {
			key: 'hero',
			alt: 'Isabella Rose abre la falda de su vestido palo de rosa frente a la capilla',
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

import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

const THUMBNAIL_ALT = 'Natalia y Emilio ríen frente a un muro añil, a plena luz del día';

/**
 * Wedding demo of the veiled and framed jewelry-box-wedding variants (night-arch cover,
 * veiled-photo quote and thank-you, framed family, countdown, gifts, pass and register,
 * pinned-program location, rising-stack gallery) in indigo stationery with silver hairlines.
 * Couple, families, venues and photographs are fictional.
 */
export default defineDemoInvitation({
	slug: 'demo-boda-anil',
	eventType: 'boda',
	routeSlug: 'anil',
	entries: ['hilo', 'carta', 'velo'],
	entryContent: {
		carta: {
			cardTagline: 'Jardín Casa de los Azulejos',
			teaserDetails: '13 de noviembre · Puebla',
		},
		velo: { microcopy: 'Tenemos el honor de invitarle' },
	},
	// The album fills one fixed screen, so its sales panel stands after it, with its own photograph.
	conversionPhotos: {
		gallery: {
			key: 'interlude01',
			alt: 'Natalia y Emilio bailan de noche en una plaza empedrada, bajo guirnaldas de luces.',
		},
		closing: { key: 'hero', alt: THUMBNAIL_ALT },
	},
	showroom: {
		title: 'Añil',
		styleName: 'Añil',
		description:
			'Papelería índigo con hilos de plata: la portada ante un muro añil, tarjetas enmarcadas y un pase con sello.',
		styleTags: ['Elegante', 'Clásica'],
		views: 10,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 12,
		ctaMessage:
			'Hola, revisé la demo de boda Añil y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 70%' },
		selectorThumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 70%' },
	},
});

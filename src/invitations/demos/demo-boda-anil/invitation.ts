import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

const THUMBNAIL_ALT = 'Natalia y Emilio bajo un arco de luces en una plaza de Puebla, de noche';

/**
 * Wedding demo of the veiled and framed jewelry-box-wedding variants (veiled-arch cover,
 * veiled-photo quote and thank-you, framed family, countdown, gifts, pass and register,
 * pinned-program location, rising-stack gallery) in indigo stationery with silver hairlines.
 * Couple, families, venues and photographs are fictional.
 */
export default defineDemoInvitation({
	slug: 'demo-boda-anil',
	eventType: 'boda',
	routeSlug: 'anil',
	showroom: {
		title: 'Añil',
		styleName: 'Añil',
		description:
			'Papelería índigo con hilos de plata: un velo sobre la portada en arco, tarjetas enmarcadas y un pase con sello.',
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

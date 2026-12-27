import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-western',
	eventType: 'xv',
	routeSlug: 'western',
	galleryConversion: false,
	showroom: {
		title: 'Western',
		styleName: 'Western',
		description:
			'Hacienda de cantera en vino y oro viejo, con detalles de cinto piteado y hebilla.',
		styleTags: ['Elegante', 'Clásica'],
		visibility: 'hidden',
		reviewStatus: 'needs-review',
		sortOrder: 70,
		ctaMessage:
			'Hola, quisiera conocer el estilo Western para una invitación de XV años. Ref. XV-WESTERN',
		thumbnail: {
			key: 'hero',
			alt: 'Constanza con vestido vino bordado en oro y corona, junto a un muro claro',
			objectPosition: '50% 30%',
		},
	},
});

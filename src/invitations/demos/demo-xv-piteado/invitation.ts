import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-piteado',
	eventType: 'xv',
	routeSlug: 'piteado',
	galleryConversion: false,
	showroom: {
		title: 'Piteado',
		styleName: 'Piteado',
		description:
			'Hacienda de cantera en vino y oro viejo, con detalles de cinto piteado y hebilla.',
		styleTags: ['Elegante', 'Clásica'],
		visibility: 'hidden',
		reviewStatus: 'needs-review',
		sortOrder: 70,
		ctaMessage:
			'Hola, quisiera conocer el estilo Piteado para una invitación de XV años. Ref. XV-PITEADO',
		thumbnail: {
			key: 'hero',
			alt: 'Constanza con vestido vino bordado en oro y corona, junto a un muro claro',
			objectPosition: '50% 30%',
		},
	},
});

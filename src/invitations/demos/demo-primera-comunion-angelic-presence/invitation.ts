import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-primera-comunion-angelic-presence',
	eventType: 'primera-comunion',
	routeSlug: 'comunion-angelical',
	showroom: {
		title: 'Comunión Angelical',
		description: 'En perla, oro y salvia, con familia y padrinos.',
		styleTags: ['sacra', 'editorial'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'Angelical ilustrada',
		ctaMessage:
			'Hola, revisé la demo de primera comunión Angelical ilustrada y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Vista principal de la demo de primera comunión estilo Angelical ilustrada',
		},
	},
});

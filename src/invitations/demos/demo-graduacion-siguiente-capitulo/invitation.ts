import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-graduacion-siguiente-capitulo',
	eventType: 'graduacion',
	routeSlug: 'el-siguiente-capitulo',
	showroom: {
		title: 'El siguiente capítulo',
		description: 'Estilo editorial, como un portafolio de sus logros y recuerdos.',
		styleTags: ['Editorial', 'Portafolio'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'El siguiente capítulo',
		ctaMessage:
			'Hola, vi la demo El siguiente capítulo y me gustaría una invitación para mi graduación.',
		thumbnail: {
			key: 'hero',
			alt: 'Lucía sonríe con toga negra y el birrete entre las manos, frente a un lienzo azul',
			objectPosition: '50% 25%',
		},
	},
});

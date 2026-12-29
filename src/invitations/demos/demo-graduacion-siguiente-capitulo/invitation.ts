import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-graduacion-siguiente-capitulo',
	eventType: 'graduacion',
	routeSlug: 'el-siguiente-capitulo',
	entries: ['directo', 'revista', 'foto', 'pista'],
	entryContent: {
		foto: { sealStyle: 'monogram', sealIcon: 'monogram', sealInitials: 'L' },
		pista: { sealInitials: 'L' },
		revista: {
			coverEdition: 'de graduación',
			coverLines: ['El siguiente capítulo', 'Retrato de un logro'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'interlude02',
			alt: 'Lucía sentada con toga y el birrete en las manos, frente a un lienzo azul.',
		},
		closing: {
			key: 'gallery01',
			alt: 'Lucía camina con toga y birrete en mano por un patio de muros azules.',
		},
	},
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

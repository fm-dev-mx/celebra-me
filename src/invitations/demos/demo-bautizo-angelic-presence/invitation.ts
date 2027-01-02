import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-bautizo-angelic-presence',
	eventType: 'bautizo',
	routeSlug: 'angelical',
	conversionPhotos: {
		gallery: {
			key: 'gallery05',
			alt: 'Papá y mamá ríen mientras levantan a María frente a la capilla, bajo un olivo y bugambilias blancas',
		},
		closing: {
			key: 'thankYouPortrait',
			alt: 'María sonríe mirando a la cámara sobre el hombro de su mamá',
		},
	},
	entries: ['puerta', 'velo', 'revista'],
	entryContent: {
		revista: {
			coverEdition: 'especial',
			coverLines: ['Una mañana de luz', 'Retrato de su bautizo'],
		},
		velo: { microcopy: 'Con alegría le invitamos' },
	},
	showroom: {
		title: 'Bautizo estilo Angelical',
		description:
			'Delicada y luminosa: María en brazos de su mamá, padrinos y programa del día.',
		styleTags: ['delicada', 'familiar'],
		views: 4,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'Angelical',
		ctaMessage:
			'Hola, revisé la demo de bautizo Angelical y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'María en brazos de su mamá frente al muro de cal bajo la sombra del olivo',
		},
	},
});

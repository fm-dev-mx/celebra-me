import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-bautizo-angelic-presence',
	eventType: 'bautizo',
	routeSlug: 'angelical',
	entries: ['carta', 'velo', 'revista'],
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
			alt: 'María sonríe en brazos de su mamá junto al muro de la iglesia',
		},
	},
});

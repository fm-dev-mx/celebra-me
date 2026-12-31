import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-primera-comunion-angelic-presence',
	eventType: 'primera-comunion',
	routeSlug: 'comunion-angelical',
	entries: ['carta', 'velo', 'revista'],
	entryContent: {
		revista: {
			coverEdition: 'especial',
			coverLines: ['Un día de fe y alegría', 'Retrato de su Primera Comunión'],
		},
		velo: { microcopy: 'Con alegría le invitamos' },
	},
	showroom: {
		title: 'Comunión Angelical',
		description: 'Entre rosas, perla y oro, con familia y padrinos.',
		styleTags: ['sacra', 'editorial'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 10,
		styleName: 'Angelical ilustrada',
		ctaMessage:
			'Hola, revisé la demo de primera comunión Angelical ilustrada y quisiera cotizar una invitación basada en este estilo.',
		thumbnail: {
			key: 'hero',
			alt: 'Ilustración de Camila Aurora en oración ante el altar, entre rosas',
		},
	},
});

import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

const THUMBNAIL_ALT = 'Ivanna de espaldas con vestido rosa pálido, abriendo unas puertas de hierro';

export default defineDemoInvitation({
	slug: 'demo-xv-joyero',
	eventType: 'xv',
	routeSlug: 'joyero',
	ogImageAlt: 'Ivanna con vestido rosa pálido, corona y ramo, en una galería de arcos',
	showroom: {
		title: 'Joyero',
		styleName: 'Joyero',
		description:
			'Papelería marfil con oro champaña: un sobre sellado con medallón de cera, un pase grabado y retratos enmarcados.',
		styleTags: ['Elegante', 'Clásica'],
		views: 10,
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 45,
		ctaMessage: 'Hola, quisiera conocer el estilo Joyero para una invitación de XV años.',
		thumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 35%' },
		selectorThumbnail: { key: 'hero', alt: THUMBNAIL_ALT, objectPosition: '50% 35%' },
	},
});

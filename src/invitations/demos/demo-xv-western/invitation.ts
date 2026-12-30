import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-western',
	eventType: 'xv',
	routeSlug: 'western',
	entries: ['carta', 'estuche', 'revista'],
	sampleName: {
		forms: ['Constanza Arriaga', 'Constanza'],
		unnamedClips: { carta: [0.75, 2.7], estuche: [1.57, 3.1], revista: [1.5, 2.75] },
	},
	entryContent: {
		estuche: { teaserDetails: '23 de octubre de 2027' },
		revista: {
			coverEdition: 'XV',
			coverLines: ['Una tarde de hacienda', 'Retrato de una quinceañera de Durango'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'interlude01',
			alt: 'Constanza sonríe y extiende la falda de su vestido vino en el corredor de la hacienda.',
		},
		closing: {
			key: 'hero',
			alt: 'Constanza con vestido vino bordado en oro y corona, junto a un muro claro.',
		},
	},
	ogImageAlt:
		'Constanza con vestido vino bordado en oro y corona, en un corredor de arcos de cantera',
	showroom: {
		title: 'Western',
		styleName: 'Western',
		description: 'Hacienda de cantera en vino y oro viejo, con una carta de piel repujada.',
		styleTags: ['Elegante', 'Clásica'],
		visibility: 'featured',
		reviewStatus: 'approved',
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

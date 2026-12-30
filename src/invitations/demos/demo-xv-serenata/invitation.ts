import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-serenata',
	eventType: 'xv',
	routeSlug: 'serenata',
	entries: ['carta', 'estuche', 'revista'],
	sampleName: {
		forms: ['Regina Sofía', 'Regina'],
		unnamedClips: { carta: [0.75, 2.7], estuche: [1.57, 3.1], revista: [1.4, 2.75] },
	},
	entryContent: {
		estuche: { teaserDetails: '20 de noviembre de 2027' },
		revista: {
			coverEdition: 'XV',
			coverLines: ['Una serenata entre olivos', 'Retrato de una noche de quince'],
		},
	},
	conversionPhotos: {
		gallery: {
			key: 'interlude03',
			alt: 'Mesas largas para la cena bajo una pérgola con luces, al anochecer.',
		},
		closing: {
			key: 'hero',
			alt: 'Regina escucha su serenata de noche, con vestido champaña y moño verde salvia.',
		},
	},
	showroom: {
		title: 'Serenata',
		styleName: 'Serenata',
		description:
			'Un jardín de olivos de noche, en tonos salvia y champaña, con música de fondo.',
		styleTags: ['Jardín', 'Elegante'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 60,
		ctaMessage: 'Hola, quisiera conocer el estilo Serenata para una invitación de XV años.',
		thumbnail: {
			key: 'hero',
			alt: 'Regina de noche en el jardín, con vestido champaña y moño verde salvia, mientras un guitarrista toca',
			objectPosition: '72% 55%',
		},
	},
});

import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-serenata',
	eventType: 'xv',
	routeSlug: 'serenata',
	entries: ['foto', 'estuche', 'rosas', 'revista', 'cuento'],
	entryContent: {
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
			alt: 'Regina escucha su serenata de noche, con vestido champaña y fajín verde salvia.',
		},
	},
	showroom: {
		title: 'Serenata',
		styleName: 'Serenata',
		description:
			'Un sobre nocturno que se abre a un olivar, en tonos salvia y champaña, con música de fondo.',
		styleTags: ['Jardín', 'Elegante'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 60,
		ctaMessage: 'Hola, quisiera conocer el estilo Serenata para una invitación de XV años.',
		thumbnail: {
			key: 'hero',
			alt: 'Regina ríe de noche en el jardín, con vestido champaña y fajín verde salvia, mientras un guitarrista toca',
			objectPosition: '72% 55%',
		},
	},
});

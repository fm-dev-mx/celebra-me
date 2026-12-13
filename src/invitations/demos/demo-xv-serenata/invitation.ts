import { defineDemoInvitation } from '@/lib/invitation/demo-invitation';

export default defineDemoInvitation({
	slug: 'demo-xv-serenata',
	eventType: 'xv',
	routeSlug: 'serenata',
	showroom: {
		title: 'Serenata',
		styleName: 'Serenata',
		description:
			'Un sobre nocturno que se abre a un olivar, en tonos salvia y champaña, con una canción dedicada.',
		styleTags: ['Jardín', 'Elegante'],
		visibility: 'featured',
		reviewStatus: 'approved',
		sortOrder: 60,
		ctaMessage: 'Hola, quisiera conocer el estilo Serenata para una invitación de XV años.',
		thumbnail: {
			key: 'hero',
			alt: 'Regina con vestido champaña y fajín verde salvia bajo una pérgola con enredadera',
			objectPosition: '72% 55%',
		},
	},
});

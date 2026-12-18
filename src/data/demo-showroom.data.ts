import type {
	DemoShowroomEvent,
	DemoShowroomItem,
	DemoShowroomPublicSlug,
} from '@/interfaces/ui/sections/demo-showroom.interface';
import type { EventType } from '@/lib/theme/theme-contract';
import { DEMO_INVITATIONS } from '@/invitations/demos';
import { isQaInvitationSlug } from '@/lib/invitation/qa-invitations';
import { buildPublicInvitationPath } from '@/utils/invitation-link';

export const DEMO_SHOWROOM_EVENTS: readonly DemoShowroomEvent[] = [
	{
		eventType: 'xv',
		publicSlug: 'xv',
		label: 'XV años',
		description: 'Diseños con galería, música y pases para una celebración ordenada.',
		icon: 'Crown',
		showroomHref: '/#xv',
		heroTitle: 'Demos de invitaciones para XV años',
		heroDescription:
			'Explora estilos digitales para una celebración de XV años con RSVP, pases y galería.',
		whatsAppMessage:
			'Hola, me gustaría una invitación digital para XV años. Vi sus demos y quiero asesoría para elegir estilo.',
		sortOrder: 10,
	},
	{
		eventType: 'boda',
		publicSlug: 'boda',
		label: 'Boda',
		description: 'Ceremonia, recepción y confirmaciones en una invitación digital.',
		icon: 'Rings',
		showroomHref: '/#boda',
		heroTitle: 'Demos de invitaciones para boda',
		heroDescription:
			'Conozca experiencias digitales para comunicar ceremonia, recepción y detalles de la boda.',
		whatsAppMessage:
			'Hola, me gustaría una invitación digital para boda. Quiero conocer opciones similares a sus demos.',
		sortOrder: 20,
	},
	{
		eventType: 'bautizo',
		publicSlug: 'bautizo',
		alternatePublicSlugs: ['bautismo'],
		label: 'Bautizo',
		description: 'Detalles familiares, ubicación y confirmación en una invitación clara.',
		icon: 'Dove',
		showroomHref: '/#bautizo',
		heroTitle: 'Demos de invitaciones para bautizo',
		heroDescription:
			'Mira propuestas digitales para compartir la celebración con familia y padrinos.',
		whatsAppMessage:
			'Hola, me gustaría una invitación digital para bautizo. Vi sus demos y quiero asesoría para mi celebración.',
		sortOrder: 30,
	},
	{
		eventType: 'primera-comunion',
		publicSlug: 'primera-comunion',
		label: 'Primera comunión',
		description: 'Familia, padrinos, ubicación y confirmación en una invitación serena.',
		icon: 'Dove',
		showroomHref: '/#primera-comunion',
		heroTitle: 'Demos de invitaciones para primera comunión',
		heroDescription:
			'Mira una invitación digital para compartir la primera comunión con familia y padrinos.',
		whatsAppMessage:
			'Hola, me gustaría una invitación digital para primera comunión. Vi sus demos y quiero asesoría para mi celebración.',
		sortOrder: 40,
	},
	{
		eventType: 'cumple',
		publicSlug: 'cumpleanos',
		alternatePublicSlugs: ['cumple'],
		label: 'Cumpleaños y eventos',
		description: 'Celebraciones sociales con invitación digital y confirmación.',
		icon: 'Cake',
		showroomHref: '/#cumpleanos',
		heroTitle: 'Demos de invitaciones para cumpleaños',
		heroDescription:
			'Explora una invitación digital para celebraciones personales, familiares o de aniversario.',
		whatsAppMessage:
			'Hola, me gustaría una invitación digital para cumpleaños. Vi sus demos y quiero conocer opciones.',
		sortOrder: 50,
	},
	{
		eventType: 'graduacion',
		publicSlug: 'graduacion',
		label: 'Graduación',
		description: 'Un logro compartido con las personas que acompañaron el camino.',
		icon: 'Enveloped',
		showroomHref: '/#graduacion',
		heroTitle: 'Demos de invitaciones para graduación',
		heroDescription:
			'Conozca una celebración de graduación con fotografías, programa y confirmación de muestra.',
		whatsAppMessage: 'Hola, me gustaría conocer las invitaciones digitales para graduación.',
		sortOrder: 60,
	},
] as const;

/** Showroom cards, one per demo folder in `src/invitations/demos/` (slug, route and asset derived). */
export const DEMO_SHOWROOM_ITEMS: readonly DemoShowroomItem[] = DEMO_INVITATIONS.map(
	({ slug, eventType, showroom }) => {
		const { thumbnail, selectorThumbnail, ...card } = showroom;
		const event = DEMO_SHOWROOM_EVENTS.find((candidate) => candidate.eventType === eventType);
		if (!event) throw new Error(`Demo ${slug} has no showroom event for "${eventType}".`);
		return {
			eventType,
			publicSlug: event.publicSlug,
			slug,
			href: buildPublicInvitationPath(eventType, slug),
			...card,
			thumbnail: { assetSlug: slug, ...thumbnail },
			...(selectorThumbnail
				? { selectorThumbnail: { assetSlug: slug, ...selectorThumbnail } }
				: {}),
		};
	},
);

export function getDemoShowroomByPublicSlug(publicSlug: string): DemoShowroomEvent | undefined {
	return DEMO_SHOWROOM_EVENTS.find(
		(event) =>
			event.publicSlug === publicSlug ||
			event.alternatePublicSlugs?.includes(publicSlug as DemoShowroomPublicSlug),
	);
}

/** Featured, approved cards; QA invitations never appear in showroom or landing listings. */
export function selectFeaturedShowroomItems(
	items: readonly DemoShowroomItem[],
	eventType?: EventType,
): DemoShowroomItem[] {
	return items
		.filter((item) => {
			if (isQaInvitationSlug(item.slug)) return false;
			if (eventType && item.eventType !== eventType) return false;
			return item.visibility === 'featured' && item.reviewStatus === 'approved';
		})
		.sort((a, b) => (b.views ?? 0) - (a.views ?? 0) || a.sortOrder - b.sortOrder);
}

export function getFeaturedDemoShowroomItems(eventType?: EventType): DemoShowroomItem[] {
	return selectFeaturedShowroomItems(DEMO_SHOWROOM_ITEMS, eventType);
}

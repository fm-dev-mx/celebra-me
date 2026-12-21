import type { TestimonialItem } from '@/interfaces/ui/sections/landing-page.interface';

/**
 * Real client recommendations published on the Celebra-me Facebook page.
 *
 * Names are omitted for privacy; roles and event types were confirmed by the owner. Quotes keep
 * the clients' own words (including their informal register); only emojis were removed and
 * spelling and punctuation were corrected. Do not edit the wording or add invented quotes.
 *
 * Each quote has its own id, so a page picks quotes by id and never by position.
 */
export const CLIENT_TESTIMONIALS = {
	weddingAttentive: {
		text: 'Excelente servicio y, sobre todo, muy atentos en cualquier detalle.',
		role: 'Novia',
		eventLabel: 'Boda',
	},
	xvPracticalSystem: {
		text: 'La atención y calidad fueron excelentes y es muy práctico el sistema. El tiempo de entrega también excelente.',
		role: 'Mamá de la quinceañera',
		eventLabel: 'XV años',
	},
	xvToYourTaste: {
		text: 'Muy buen servicio, completamente a tu gusto.',
		role: 'Mamá de la quinceañera',
		eventLabel: 'XV años',
	},
	professionalWork: {
		text: 'Muy profesional con su trabajo, ¡las invitaciones quedaron muy bonitas!',
		role: 'Cliente',
	},
	xvPatience: {
		text: 'Súper recomendado, excelente servicio, muy atentos, muy amables y además mucha paciencia, jejeje… Te entienden la idea y mucho…',
		role: 'Mamá de la quinceañera',
		eventLabel: 'XV años',
	},
	sixtiethRecommended: {
		text: 'Súper recomendados, excelente servicio.',
		role: 'Festejado',
		eventLabel: '60 años',
	},
	beautifulDesign: {
		text: 'Si ocupan a alguien que haga invitaciones BONITAS de verdad, muy profesionales, aquí está el indicado. Me encantó el trabajo y la atención, 1000/10.',
		role: 'Cliente',
	},
	xvVideo: {
		text: 'Mi video de la XV quedó muy profesional y muy lindo. Me encantaron los tiempos que le dio, suficientes para disfrutarlo. Gracias.',
		role: 'Cliente',
		eventLabel: 'XV años',
	},
} satisfies Record<string, TestimonialItem>;

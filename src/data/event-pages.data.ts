/**
 * Copy and content of the event sales pages `/demos/xv` and `/demos/boda`. They speak to the
 * visitor in «tú»; on the wedding page «sus» means the couple. Demos come from the landing tabs and
 * prices, questions and testimonials from their own sources, so nothing here repeats a figure.
 */
import { landingData } from '@/data/landing-page.data';
import {
	LANDING_DEMO_GROUPS,
	type VitrinaDemo,
	type VitrinaEvent,
} from '@/data/landing-vitrina.data';
import { CLIENT_TESTIMONIALS } from '@/data/testimonials.data';
import type {
	FAQData,
	TestimonialItem,
	TestimonialsData,
} from '@/interfaces/ui/sections/landing-page.interface';

type EventPageId = 'xv' | 'boda';

export interface EventPageData {
	id: EventPageId;
	path: `/demos/${EventPageId}`;
	seo: { title: string; description: string };
	event: VitrinaEvent;
	title: string;
	lead: string;
	/** The one large image of the cover. */
	cover: VitrinaDemo;
	demos: readonly VitrinaDemo[];
	demosLead: string;
	testimonials: TestimonialsData;
	faq: FAQData;
	/** WhatsApp message of the cover and the closing. */
	message: string;
}

const PAGE_QUESTIONS = ['¿Cómo y cuándo pago?', '¿Cuánto tarda?', '¿Qué necesito enviar?'];

const faq: FAQData = {
	...landingData.faq,
	faqs: PAGE_QUESTIONS.map((question) => {
		const item = landingData.faq.faqs.find((candidate) => candidate.question === question);
		if (!item) throw new Error(`The landing no longer answers «${question}».`);
		return item;
	}),
};

interface EventPageCopy {
	seo: EventPageData['seo'];
	title: string;
	lead: string;
	coverSlug: string;
	demosLead: string;
	testimonials: TestimonialItem[];
	/** Privacy note, when it differs from the one of the landing. */
	notice?: string;
	message: string;
}

function buildEventPage(id: EventPageId, copy: EventPageCopy): EventPageData {
	const items = LANDING_DEMO_GROUPS.find((group) => group.id === id)?.items ?? [];
	const event = items[0]?.event;
	const cover = items.find(({ demo }) => demo.slug === copy.coverSlug)?.demo;
	if (!event || !cover) throw new Error(`The ${id} page has no demos or no cover demo.`);
	return {
		id,
		path: `/demos/${id}`,
		seo: copy.seo,
		event,
		title: copy.title,
		lead: copy.lead,
		cover,
		demos: items.map(({ demo }) => demo),
		demosLead: copy.demosLead,
		testimonials: {
			title: landingData.testimonials.title,
			testimonials: copy.testimonials,
			notice: copy.notice ?? landingData.testimonials.notice,
		},
		faq,
		message: copy.message,
	};
}

export const XV_PAGE = buildEventPage('xv', {
	seo: {
		title: 'Invitaciones digitales para XV años | Celebra-me',
		description:
			'Mira demos de invitaciones digitales para XV años y elige tu estilo. Sin anticipo: pagas al aprobar tu invitación terminada.',
	},
	title: 'Invitaciones digitales para XV años',
	lead: 'Elige un estilo y lo adaptamos a tus fotos, tus colores y tu fiesta. Sin anticipo: pagas al aprobarla terminada.',
	coverSlug: 'demo-xv-celestial-blue',
	demosLead: 'Abre una demo: así la verán tus invitados.',
	testimonials: [
		CLIENT_TESTIMONIALS.xvPracticalSystem,
		CLIENT_TESTIMONIALS.xvPatience,
		CLIENT_TESTIMONIALS.xvToYourTaste,
	],
	message: 'Hola, vi la página de XV años y quiero una invitación digital. Ref. XV-PAGINA',
});

export const BODA_PAGE = buildEventPage('boda', {
	seo: {
		title: 'Invitaciones digitales para boda | Celebra-me',
		description:
			'Mira demos de invitaciones digitales para boda y elige tu estilo. Sin anticipo: pagas al aprobar tu invitación terminada.',
	},
	title: 'Invitaciones digitales para boda',
	lead: 'Elige un estilo y lo adaptamos a sus fotos, sus colores y su celebración. Sin anticipo: pagas al aprobarla terminada.',
	coverSlug: 'demo-brisa',
	demosLead: 'Abre una demo: así la verán sus invitados.',
	testimonials: [CLIENT_TESTIMONIALS.weddingAttentive],
	notice: 'Testimonio real. Omitimos el nombre por privacidad.',
	message: 'Hola, vi la página de bodas y quiero una invitación digital. Ref. BODA-PAGINA',
});

export const EVENT_PAGES: readonly EventPageData[] = [XV_PAGE, BODA_PAGE];

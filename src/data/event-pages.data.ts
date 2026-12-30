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

/** Cover with one large phone, and a card per demo below. */
export interface PhoneOpening {
	kind: 'phone';
	lead: string;
	/** The one large image of the cover. */
	cover: VitrinaDemo;
	demosLead: string;
}

/** Envelope that opens on the typed name, and the cover of each demo with that name. */
export interface NameOpening {
	kind: 'name';
	/** In the order of the page; the note says in a few words what the style looks like. */
	styles: readonly { slug: string; note: string }[];
}

export interface EventPageData<Opening = PhoneOpening | NameOpening> {
	id: EventPageId;
	path: `/demos/${EventPageId}`;
	seo: { title: string; description: string };
	event: VitrinaEvent;
	title: string;
	opening: Opening;
	/** In the order the page shows them. */
	demos: readonly VitrinaDemo[];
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

interface EventPageCopy<Opening> {
	seo: EventPageData['seo'];
	title: string;
	opening: Opening;
	testimonials: TestimonialItem[];
	/** Privacy note, when it differs from the one of the landing. */
	notice?: string;
	message: string;
}

const demosOf = (id: EventPageId) =>
	(LANDING_DEMO_GROUPS.find((group) => group.id === id)?.items ?? []).map(({ demo }) => demo);

function pickDemo(id: EventPageId, slug: string): VitrinaDemo {
	const demo = demosOf(id).find((candidate) => candidate.slug === slug);
	if (!demo) throw new Error(`The ${id} tab of the landing has no demo ${slug}.`);
	return demo;
}

function buildEventPage<Opening extends PhoneOpening | NameOpening>(
	id: EventPageId,
	copy: EventPageCopy<Opening>,
): EventPageData<Opening> {
	const event = LANDING_DEMO_GROUPS.find((group) => group.id === id)?.items[0]?.event;
	if (!event) throw new Error(`The ${id} page has no demos.`);
	const { opening } = copy;
	return {
		id,
		path: `/demos/${id}`,
		seo: copy.seo,
		event,
		title: copy.title,
		opening,
		demos:
			opening.kind === 'name'
				? opening.styles.map(({ slug }) => pickDemo(id, slug))
				: demosOf(id),
		testimonials: {
			title: landingData.testimonials.title,
			testimonials: copy.testimonials,
			notice: copy.notice ?? landingData.testimonials.notice,
		},
		faq,
		message: copy.message,
	};
}

export const XV_PAGE = buildEventPage<NameOpening>('xv', {
	seo: {
		title: 'Invitaciones digitales para XV años | Celebra-me',
		description:
			'Mira demos de invitaciones digitales para XV años y elige tu estilo. Sin anticipo: pagas al aprobar tu invitación terminada.',
	},
	title: 'Invitación digital de XV años',
	opening: {
		kind: 'name',
		styles: [
			{ slug: 'demo-xv-serenata', note: 'Noche de música en el jardín' },
			{ slug: 'demo-xv-celestial-blue', note: 'Azul de noche, bajo las estrellas' },
			{ slug: 'demo-xv-western', note: 'Vino y oro, con piel repujada' },
			{ slug: 'demo-xv-enchanted-rose', note: 'Floral y romántica' },
			{ slug: 'demo-xv-joyero', note: 'Terciopelo y oro champaña' },
		],
	},
	testimonials: [
		CLIENT_TESTIMONIALS.xvPracticalSystem,
		CLIENT_TESTIMONIALS.xvPatience,
		CLIENT_TESTIMONIALS.xvToYourTaste,
	],
	message: 'Hola, vi la página de XV años y quiero una invitación digital. Ref. XV-PAGINA',
});

export const BODA_PAGE = buildEventPage<PhoneOpening>('boda', {
	seo: {
		title: 'Invitaciones digitales para boda | Celebra-me',
		description:
			'Mira demos de invitaciones digitales para boda y elige tu estilo. Sin anticipo: pagas al aprobar tu invitación terminada.',
	},
	title: 'Invitaciones digitales para boda',
	opening: {
		kind: 'phone',
		lead: 'Elige un estilo y lo adaptamos a sus fotos, sus colores y su celebración. Sin anticipo: pagas al aprobarla terminada.',
		cover: pickDemo('boda', 'demo-brisa'),
		demosLead: 'Abre una demo: así la verán sus invitados.',
	},
	testimonials: [CLIENT_TESTIMONIALS.weddingAttentive],
	notice: 'Testimonio real. Omitimos el nombre por privacidad.',
	message: 'Hola, vi la página de bodas y quiero una invitación digital. Ref. BODA-PAGINA',
});

export const EVENT_PAGES: readonly EventPageData[] = [XV_PAGE, BODA_PAGE];

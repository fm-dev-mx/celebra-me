import type { LandingPageData } from '@/interfaces/ui/sections/landing-page.interface';
import { formatMxn, getPromoExtra, PROMO_EXTRAS } from '@/data/promo-campaign.data';
import { CLIENT_TESTIMONIALS } from '@/data/testimonials.data';

export const PRIMARY_CTA_LABEL = 'Quiero mi invitación';

/** Payment promise, worded the same in the hero and in the price card. */
const PAYMENT_PROMISE = 'Sin anticipo: pagas al aprobarla terminada';

const expressDelivery = getPromoExtra('express-24h');
const formatExtraPrice = (price: number) => `+${formatMxn(price)} MXN`;

export const landingData: LandingPageData = {
	seo: {
		title: 'Celebra-me | Invitaciones digitales con pase y confirmación',
		// No price here: search engines keep this text long after a promo row ends.
		description:
			'Invitaciones digitales con pase y confirmación para cada invitado. Diseñada para tu evento, con panel de invitados, pase con QR para la entrada y sin anticipo.',
		ogTitle: 'Celebra-me | Invitaciones digitales con pase y confirmación',
		ogDescription:
			'Invitaciones digitales con pase y confirmación para cada invitado. Diseñada para tu evento, con panel de invitados, pase con QR para la entrada y sin anticipo.',
		ogImage: '/images/og/og-vitrina.jpg',
	},
	hero: {
		eyebrow: 'Invitaciones digitales',
		title: 'Diseñada para tu evento',
		titleEmphasis: 'tu evento',
		subtitle: 'Tus invitados la abren desde WhatsApp y tú sabes quién viene.',
		priceSuffix: 'MXN, pago único',
		paymentNote: `${PAYMENT_PROMISE}.`,
		demosCtaLabel: 'Ver demos',
		phonesHint: 'Toca un celular para abrir su demo',
	},
	demos: {
		title: '¿Qué vas a celebrar?',
		description: 'Elige tu evento y abre una demo: así la verán tus invitados.',
	},
	testimonials: {
		title: 'Lo que dicen nuestros clientes',
		// Three fixed quotes, unchanged, from three different clients: a XV años, a wedding and one that
		// praises the design itself.
		testimonials: [
			CLIENT_TESTIMONIALS.xvPracticalSystem,
			CLIENT_TESTIMONIALS.weddingAttentive,
			CLIENT_TESTIMONIALS.beautifulDesign,
		],
		notice: 'Testimonios reales de clientes. Omitimos sus nombres por privacidad.',
	},
	pricing: {
		title: 'Todo en un solo paquete',
		tiers: [
			{
				packageId: 'completa',
				isPrimary: true,
				highlights: [
					{
						icon: 'design',
						label: 'Diseño a tu gusto',
						note: 'Cambios hasta que lo apruebes',
					},
					{
						icon: 'pass',
						label: 'Pase con QR',
						note: 'Nombre y lugares de cada invitado',
					},
					{
						icon: 'rsvp',
						label: 'Confirmaciones',
						note: 'Y un panel para ver quién viene',
					},
					{ icon: 'album', label: 'Álbum QR', note: 'Fotos y videos de tus invitados' },
				],
				assurance: PAYMENT_PROMISE,
				includes: [
					'Diseño hecho por una persona para tu evento, con cambios hasta que lo apruebes',
					'Pase con el nombre de cada invitado, sus lugares y QR para la entrada',
					'Confirmación desde la invitación, sin descargar nada ni crear una cuenta',
					'Álbum QR de fotos y videos de tus invitados',
					'Lista impresa de respaldo para la entrada',
					'Panel: quién la abrió, quién confirmó, recordatorios y descarga de la lista',
					'Cargamos tu lista, en Excel o escrita a mano, siempre que se lea bien',
					'Un año en línea después de tu evento',
					'Correcciones de fecha, lugar u horario sin costo después de aprobarla',
					'Una firma discreta de Celebra-me al pie, sin publicidad',
				],
				details: [{ label: 'Entrega', value: '2 a 3 días hábiles' }],
			},
		],
		extras: {
			title: 'Extras opcionales',
			items: PROMO_EXTRAS.map((extra) => `${extra.name}: ${formatExtraPrice(extra.price)}`),
		},
	},
	faq: {
		title: 'Preguntas frecuentes',
		faqs: [
			{
				question: '¿Cómo y cuándo pago?',
				answer: 'Sin anticipo. Revisas tu invitación 100 % terminada, tal como la verá un invitado, y pagas al aprobarla; en ese momento se activa tu panel de invitados.',
			},
			{
				question: '¿Y si no me gusta?',
				answer: 'La ajustamos hasta que te encante. No pagas nada hasta aprobarla terminada.',
			},
			{
				question: '¿Cuánto tarda?',
				answer: `De 2 a 3 días hábiles desde que recibimos la información completa. Si la necesitas para pronto, agrega la ${expressDelivery.name.toLowerCase()} por ${formatExtraPrice(expressDelivery.price)}.`,
			},
			{
				question: '¿Puedo pedir cambios?',
				answer: 'Sí. Hacemos los cambios necesarios hasta que apruebes tu invitación. Después, las correcciones de fecha, lugar u horario no tienen costo.',
			},
			{
				question: '¿Qué necesito enviar?',
				answer: 'Fecha, lugar, nombres, fotos y detalles del evento, además de tu lista de invitados. Nosotros la cargamos a partir de tu lista en Excel o escrita a mano, siempre que se lea bien.',
			},
		],
	},
	contact: {
		title: '¿Empezamos tu invitación?',
		about: {
			title: 'Nosotros',
			text: 'Te atiende Francisco, quien diseña tu invitación.',
			email: 'contacto@celebra-me.com',
		},
	},
};

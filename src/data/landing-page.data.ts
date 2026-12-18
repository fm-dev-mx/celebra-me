import type { LandingPageData } from '@/interfaces/ui/sections/landing-page.interface';
import {
	formatMxn,
	getCatalogPackage,
	getPromoExtra,
	PROMO_EXTRAS,
} from '@/data/promo-campaign.data';
import { CLIENT_TESTIMONIALS } from '@/data/testimonials.data';

export const PRIMARY_CTA_LABEL = 'Quiero mi invitación';
/** Small reassurance line shown under the primary WhatsApp CTA in the header and the hero. */
export const PRIMARY_CTA_TRUST_LINE = 'Respuesta en minutos · Sin compromiso';

const packageName = getCatalogPackage('completa').name;
const expressDelivery = getPromoExtra('express-24h');
const noSignature = getPromoExtra('sin-firma');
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
		subtitle:
			'Cada invitado recibe su pase con su nombre y tú sabes quién viene. Abajo puedes recorrer cada estilo como lo verán tus invitados.',
		mobileSubtitle: 'Tus invitados la abren desde WhatsApp y tú sabes quién viene.',
		priceLine: {
			prefix: 'Desde',
			suffix: 'MXN, pago único.',
		},
		paymentNote: 'Sin anticipo: pagas al verla terminada.',
		primaryCtaLabel: PRIMARY_CTA_LABEL,
		primaryCtaTrustLine: PRIMARY_CTA_TRUST_LINE,
		fanLabel: 'Toca una para verla abajo',
	},
	vitrina: {
		title: 'Así la verán tus invitados',
		description:
			'Es la invitación real: toca el sobre para abrirla y desliza para recorrerla. Cambia a Tablet o PC para verla en otra pantalla.',
	},
	productProof: {
		eyebrow: 'TU PANEL DE INVITADOS',
		title: 'La invitación también organiza tu evento',
		description: 'Organiza a tus invitados desde un solo panel, sin perseguir respuestas.',
		features: [
			{ title: 'Lista desde Excel', text: 'Importa a tus invitados en un paso.' },
			{
				title: 'Envío por WhatsApp',
				text: 'Mensaje editable y recordatorios a quien no ha confirmado.',
			},
			{
				title: 'Vistas y confirmaciones',
				text: 'Quién ya vio tu invitación y quién confirmó.',
			},
			{ title: 'Exportación', text: 'Descarga tu lista con las respuestas.' },
		],
	},
	testimonials: {
		title: 'Lo que dicen nuestros clientes',
		testimonials: CLIENT_TESTIMONIALS,
		notice: 'Testimonios reales de clientes. Omitimos sus nombres por privacidad.',
	},
	pricing: {
		title: 'Todo en un solo paquete',
		tiers: [
			{
				packageId: 'completa',
				isPrimary: true,
				includes: [
					'Diseño hecho por una persona para tu evento, con cambios hasta que lo apruebes',
					'Pase con el nombre de cada invitado y sus lugares',
					'Pase con QR para la entrada y lista impresa de respaldo',
					'Confirmación desde la invitación, sin descargar nada',
					'Panel: quién la abrió, quién confirmó, recordatorios y descarga de la lista',
					'Cargamos tu lista, en Excel o escrita a mano, siempre que se lea bien',
					'Álbum QR de fotos y videos de tus invitados',
					'Un año en línea después de tu evento',
					'Correcciones de fecha, lugar u horario sin costo después de aprobarla',
					'Sin anticipo: pagas al aprobarla terminada',
				],
				details: [{ label: 'Entrega', value: '3 a 5 días hábiles' }],
			},
		],
		extras: {
			title: 'Extras opcionales, al aprobar tu diseño',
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
				answer: `De 3 a 5 días hábiles desde que recibimos la información completa. Si la necesitas para pronto, agrega la ${expressDelivery.name.toLowerCase()} por ${formatExtraPrice(expressDelivery.price)}.`,
			},
			{
				question: '¿Puedo pedir cambios?',
				answer: 'Sí. Hacemos los cambios necesarios hasta que apruebes tu invitación. Después, las correcciones de fecha, lugar u horario no tienen costo.',
			},
			{
				question: '¿Puedo quitar la firma de Celebra-me?',
				answer: `Sí. La ${packageName} lleva una firma discreta de Celebra-me al pie, sin publicidad. Si la quieres a tu nombre, sin la firma, son ${formatExtraPrice(noSignature.price)}.`,
			},
			{
				question: '¿Cuánto tiempo estará disponible?',
				answer: 'Tu invitación permanece en línea durante un año garantizado a partir de la fecha de tu evento.',
			},
			{
				question: '¿Qué necesito enviar?',
				answer: 'Fecha, lugar, nombres, fotos y detalles del evento, además de tu lista de invitados. Nosotros la cargamos a partir de tu lista en Excel o escrita a mano, siempre que se lea bien.',
			},
		],
	},
	howItWorks: {
		eyebrow: 'PROCESO',
		title: 'De la idea a tu invitación, en cuatro pasos',
		steps: [
			{ title: 'Nos envías los datos de tu evento.' },
			{ title: 'Diseñamos tu invitación.' },
			{ title: 'La revisas terminada y la apruebas.' },
			{ title: 'La compartes con tus invitados.' },
		],
	},
	contact: {
		eyebrow: 'COTIZACIÓN',
		title: 'Cuéntanos de tu evento',
		cta: {
			label: PRIMARY_CTA_LABEL,
		},
		cardIntro: 'Escríbenos por WhatsApp y te enviamos tu cotización.',
		checklist: [
			'El tipo de evento, por ejemplo XV años o boda.',
			'La fecha del evento.',
			'Lo que imaginas para tu invitación.',
		],
		about: {
			title: 'Nosotros',
			text: 'Celebra-me es atendido por Francisco Mendoza desde Los Mochis, Sinaloa.',
			email: 'contacto@celebra-me.com',
		},
	},
};

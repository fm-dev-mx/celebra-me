/**
 * Copy of the product pages `/album-qr` and `/pase-qr`. They speak to the visitor in «tú».
 * Promise only what the product does today: no prizes or leaderboard in the album, no permanent
 * storage, and no offline check-in at the door (without signal the printed list takes over).
 */
import type { ImageMetadata } from 'astro';
import albumPickPhotos from '@/assets/images/product/album-elegir-fotos.webp';
import albumMedal from '@/assets/images/product/album-medalla.webp';
import albumName from '@/assets/images/product/album-nombre.webp';
import albumReview from '@/assets/images/product/album-revisar.webp';
import passPanel from '@/assets/images/product/pase-panel.webp';
import passQr from '@/assets/images/product/pase-qr.webp';
import doorWelcome from '@/assets/images/product/puerta-adelante.webp';
import doorValidPass from '@/assets/images/product/puerta-pase-valido.webp';
import {
	MEMORIES_MAX_IMAGE_BYTES,
	MEMORIES_MAX_VIDEO_BYTES,
	MEMORIES_MAX_VIDEO_DURATION_SECONDS,
} from '@/lib/memories/contract/media-policy';

export interface ProductScreen {
	image: ImageMetadata;
	alt: string;
	/** `card` is a designed illustration, shown without the phone frame of a real capture. */
	kind?: 'card';
}

export interface ProductPageData {
	path: string;
	seo: { title: string; description: string };
	whatsapp: { message: string; campaign: string; trackPrefix: string };
	hero: {
		eyebrow: string;
		title: string;
		lead: string;
		note: string;
		demo?: { label: string; href: string };
		screen: ProductScreen;
	};
	steps: {
		title: string;
		items: { title: string; text: string; screen: ProductScreen }[];
		note: string;
	};
	roles: { title: string; items: { who: string; tasks: string[] }[] };
	limits: { title: string; items: { title: string; text: string }[] };
	closing: { title: string; text: string; also: { label: string; href: string } };
}

const megabytes = (bytes: number) => Math.round(bytes / 1024 / 1024);

export const ALBUM_QR_PAGE: ProductPageData = {
	path: '/album-qr',
	seo: {
		title: 'Álbum QR para fotos de tu evento | Celebra-me',
		description:
			'Tus invitados escanean un código QR y suben sus fotos y videos desde el celular, sin instalar nada. Tú los reúnes y los descargas. Prueba la demo.',
	},
	whatsapp: {
		message:
			'Hola, vi el Álbum QR y quiero una invitación digital para mi evento. Ref. ALBUM-QR',
		campaign: 'ALBUM-QR',
		trackPrefix: 'album_qr',
	},
	hero: {
		eyebrow: 'Álbum QR',
		title: 'Las fotos de tus invitados, juntas en un álbum',
		lead: 'Escanean un código QR en tu fiesta y suben sus fotos y videos desde el celular. Sin instalar nada y sin crear una cuenta.',
		note: 'Incluido en la Invitación Completa.',
		demo: { label: 'Ver demo', href: '/r/demo-xv-serenata' },
		screen: {
			image: albumPickPhotos,
			alt: 'Álbum de Regina en un celular: botón para elegir fotos y videos y la lista de retos de la fiesta.',
		},
	},
	steps: {
		title: 'Así lo usan tus invitados',
		items: [
			{
				title: 'Escanean y ponen su nombre',
				text: 'El código abre tu álbum en su navegador. Con su nombre sabes quién compartió cada recuerdo.',
				screen: {
					image: albumName,
					alt: 'Primera pantalla del álbum: foto de portada, nombre de la festejada y un campo con el nombre María Fernanda.',
				},
			},
			{
				title: 'Eligen sus fotos y videos',
				text: 'Pueden subir varios a la vez y marcar si cumplen un reto, como una selfie con toda su mesa.',
				screen: {
					image: albumReview,
					alt: 'Revisión de tres fotos antes de subirlas, con retos para marcar y el botón Subir 3 recuerdos.',
				},
			},
			{
				title: 'Los suben y ganan medallas',
				text: 'Hay diez retos y tres medallas: Bronce, Plata y Oro. Son un juego en su celular, sin premios.',
				screen: {
					image: albumMedal,
					alt: 'Tarjeta con la medalla de Bronce: se guardaron 3 recuerdos y faltan 3 para Plata.',
					kind: 'card',
				},
			},
		],
		note: 'Pantallas reales del álbum, con datos de ejemplo. La tarjeta de la medalla es una ilustración.',
	},
	roles: {
		title: 'Qué hace cada quien',
		items: [
			{
				who: 'Tú',
				tasks: [
					'Imprimes la tarjeta con el código y la pones en las mesas.',
					'Ves en tu panel lo que van subiendo y ocultas lo que no quieras mostrar.',
					'Descargas las fotos y los videos en archivos ZIP.',
				],
			},
			{
				who: 'Tus invitados',
				tasks: [
					'Escanean el código y suben sus recuerdos.',
					'Ven los suyos y pueden borrarlos.',
					'Ven los de todos solo si tú les compartes el enlace de la galería.',
				],
			},
			{
				who: 'Nosotros',
				tasks: [
					'Preparamos tu álbum con el diseño de tu invitación.',
					'Te entregamos el código QR listo para imprimir.',
				],
			},
		],
	},
	limits: {
		title: 'Lo que conviene saber',
		items: [
			{
				title: 'Tiene fecha de cierre',
				text: 'Tu panel te muestra hasta cuándo se reciben fotos y hasta cuándo las puedes descargar. Después se eliminan, así que guarda tu copia antes.',
			},
			{
				title: 'Necesita internet',
				text: 'Si se va la señal, la subida se detiene y sigue cuando vuelve.',
			},
			{
				title: 'Hay un tamaño máximo',
				text: `Cada foto puede pesar hasta ${megabytes(MEMORIES_MAX_IMAGE_BYTES)} MB. Cada video, hasta ${megabytes(MEMORIES_MAX_VIDEO_BYTES)} MB y ${MEMORIES_MAX_VIDEO_DURATION_SECONDS} segundos. Cada invitado ve cuántos archivos le quedan.`,
			},
		],
	},
	closing: {
		title: 'Tu invitación, con su álbum',
		text: 'Cuéntanos de tu evento por WhatsApp y te decimos cómo se vería.',
		also: { label: 'el pase con QR para la entrada', href: '/pase-qr' },
	},
};

export const PASE_QR_PAGE: ProductPageData = {
	path: '/pase-qr',
	seo: {
		title: 'Pase con QR para la entrada de tu evento | Celebra-me',
		description:
			'Cada invitado llega con su pase con QR. Quien recibe en la puerta lo escanea con su celular o busca el nombre en la lista, y sabe cuántos lugares tiene.',
	},
	whatsapp: {
		message:
			'Hola, vi el pase con QR y quiero una invitación digital para mi evento. Ref. PASE-QR',
		campaign: 'PASE-QR',
		trackPrefix: 'pase_qr',
	},
	hero: {
		eyebrow: 'Pase con QR',
		title: 'En la puerta saben quién llega y cuántos son',
		lead: 'Cada invitado lleva en su invitación un pase con su nombre, sus lugares y un código QR. En la entrada lo escanean con un celular.',
		note: 'Incluido en la Invitación Completa.',
		demo: { label: 'Ver demos', href: '/demos' },
		screen: {
			image: passQr,
			alt: 'Pase de acceso de María Fernanda Solís para 2 lugares, con su código QR.',
		},
	},
	steps: {
		title: 'Así funciona la entrada',
		items: [
			{
				title: 'Mandas el enlace de la entrada',
				text: 'Lo creas en tu panel y lo envías a quien va a recibir. Se abre en su celular, sin instalar nada.',
				screen: {
					image: passPanel,
					alt: 'Panel del anfitrión: resumen de invitados y la sección Acceso para la entrada, con el botón Imprimir lista para la entrada.',
				},
			},
			{
				title: 'Escanean o buscan por nombre',
				text: 'La pantalla muestra de quién es el pase, cuántos lugares tiene y cuántos entran en ese momento.',
				screen: {
					image: doorValidPass,
					alt: 'Pase válido de María Fernanda Solís para 2 personas, con botones para elegir cuántas entran.',
				},
			},
			{
				title: 'Pantalla verde y adelante',
				text: 'El ingreso queda registrado. Si hubo un error, se puede deshacer durante 2 minutos.',
				screen: {
					image: doorWelcome,
					alt: 'Pantalla verde que dice Adelante, 2, María Fernanda Solís, con el botón Deshacer.',
				},
			},
		],
		note: 'Pantallas reales del panel y de la entrada, con datos de ejemplo.',
	},
	roles: {
		title: 'Qué hace cada quien',
		items: [
			{
				who: 'Tú',
				tasks: [
					'Das a cada invitado sus lugares en tu panel.',
					'Envías el enlace a quien recibe.',
					'Imprimes la lista de respaldo.',
				],
			},
			{
				who: 'Tus invitados',
				tasks: [
					'Abren su invitación y muestran el QR de su pase.',
					'Si no tienen señal o batería, dicen su nombre.',
				],
			},
			{
				who: 'Quien recibe en la puerta',
				tasks: [
					'Escanea el QR o busca el nombre en la lista.',
					'Elige cuántas personas entran. Una familia puede llegar por partes.',
				],
			},
		],
	},
	limits: {
		title: 'Lo que conviene saber',
		items: [
			{
				title: 'La entrada necesita internet',
				text: 'Si el celular de la puerta se queda sin señal, se usa la lista impresa. Llévala siempre.',
			},
			{
				title: 'Alguien tiene que recibir',
				text: 'Puede ser un familiar o alguien del salón, con su propio celular. Nosotros no mandamos personal.',
			},
			{
				title: 'Comparte el enlace solo con quien recibe',
				text: 'Quien lo tenga puede registrar entradas. Si crees que llegó a otra persona, creas uno nuevo y el anterior deja de funcionar.',
			},
		],
	},
	closing: {
		title: 'Tu invitación, con sus pases',
		text: 'Cuéntanos de tu evento por WhatsApp y te decimos cómo se vería.',
		also: { label: 'el Álbum QR para las fotos', href: '/album-qr' },
	},
};

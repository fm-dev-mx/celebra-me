/** Fixed rules that turn what the customer wrote into topics. No AI and nothing leaves the browser. */
import { CONVERSATION_TOPICS, type ConversationTopic } from '@/lib/commercial/chats/conversation';
import { foldText, type ChatMessage } from '@/lib/commercial/chats/whatsapp-export';
import { commercialDate } from '@/lib/tracking/commercial-period';

/** Tested on folded text: lowercase and without accents. */
const TEXT_RULES: Array<[ConversationTopic, RegExp]> = [
	[
		'price',
		/\b(precios?|costos?|cuestan?|costaria|cotiza(r|cion|me)?|cuanto (vale|sale|seria|cobran?|es)|que (vale|costo)|cobran|presupuesto)\b/,
	],
	[
		'style',
		/\b(color(es)?|tematicas?|tema de|estilos?|elegantes?|sencill[ao]s?|minimalista|paleta|tonos?|disenos?)\b/,
	],
	['demos', /\b(demos?|ejemplos?|muestras?|muestrario|catalogo)\b/],
	[
		'delivery_time',
		/\b(cuanto (se )?tardan?|tardan? (en|mucho)|(tiempo|dia|fecha)s? de entrega|en cuantos dias|en cuanto tiempo|cuando (la|me la|estaria|estarian) .{0,20}(entregan?|lista|tendria)|para cuando (la|estaria))\b/,
	],
	[
		'referral',
		/\b((me|nos) (la |lo |los |las )?recomend(o|aron)|recomendacion de|vengo de parte|de parte de|(me|nos) paso (su|tu|este|el) (contacto|numero)|vi (la|una) (invitacion|que le hicieron) (de|a) (mi|una) )/,
	],
	['event_without_demo', /\b(baby ?shower|primera comunion)\b/],
];

const DEMO_WORDS = /\b(demos?|ejemplos?|muestras?|links?|ligas?|enlaces?|paginas?|invitacion)\b/;
const NOT_OPENING =
	/\bno (me |se |lo |la |las |los )*(abren?|carga(n)?|funciona(n)?|deja (abrir|ver|entrar)|puedo (abrir|ver|entrar))\b/;

/** Android names the file («PTT-20261012-WA0003.opus»), iPhone tags it («<adjunto: …opus>»). */
const AUDIO =
	/(\.(opus|ogg|m4a|mp3|aac)\b.*(adjunto|attached|omitido|omitted)|<(adjunto|attached): [^>]*\.(opus|ogg|m4a|mp3|aac)>|^audio (omitido|omitted)$|^(ptt|aud)-\d{8}-wa\d+\.\w+)/;

const MONTHS = [
	'enero',
	'febrero',
	'marzo',
	'abril',
	'mayo',
	'junio',
	'julio',
	'agosto',
	'sep?tiembre',
	'octubre',
	'noviembre',
	'diciembre',
];
const WRITTEN_DATE = new RegExp(
	`\\b(\\d{1,2})(?:ro)? (?:de )?(${MONTHS.join('|')})(?: (?:de |del )?(\\d{4}))?\\b`,
	'g',
);
const NUMERIC_DATE = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/g;
const SOON_WORDS =
	/\b(es|sera|seria|evento|fiesta|boda|xv|cumpleanos|bautizo|necesito|ocupo|urge)\b.{0,40}\b(hoy|(?<!\bla )manana|pasado manana|este (lunes|martes|miercoles|jueves|viernes|sabado|domingo|fin de semana)|esta semana)\b/;

const SOON_DAYS = 7;
const DAY_MS = 86_400_000;

/** Days from the day of the message to a day and month; without a year, the next time it comes. */
function daysUntil(sentOn: string, day: number, month: number, year?: number): number | null {
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const from = Date.parse(`${sentOn}T00:00:00Z`);
	const sentYear = Number(sentOn.slice(0, 4));
	const at = (value: number) => Math.round((Date.UTC(value, month - 1, day) - from) / DAY_MS);
	if (year !== undefined) return at(year < 100 ? 2000 + year : year);
	return at(sentYear) >= 0 ? at(sentYear) : at(sentYear + 1);
}

function namesDateSoon(text: string, sentOn: string): boolean {
	const dates = [
		...[...text.matchAll(WRITTEN_DATE)].map(([, day, name, year]) =>
			daysUntil(
				sentOn,
				Number(day),
				MONTHS.findIndex((month) => new RegExp(`^${month}$`).test(name)) + 1,
				year ? Number(year) : undefined,
			),
		),
		...[...text.matchAll(NUMERIC_DATE)].map(([, day, month, year]) =>
			daysUntil(sentOn, Number(day), Number(month), year ? Number(year) : undefined),
		),
	];
	return dates.some((days) => days !== null && days >= 0 && days <= SOON_DAYS);
}

/** Topics of the customer's own messages, in the fixed order of the list. */
export function findTopics(customerMessages: ChatMessage[]): ConversationTopic[] {
	const found = new Set<ConversationTopic>();
	for (const message of customerMessages) {
		const text = foldText(message.text).replace(/\s+/g, ' ').trim();
		if (AUDIO.test(text)) found.add('audio');
		for (const [topic, rule] of TEXT_RULES) if (rule.test(text)) found.add(topic);
		if (NOT_OPENING.test(text) && DEMO_WORDS.test(text)) found.add('demo_not_opening');
		if (SOON_WORDS.test(text) || namesDateSoon(text, commercialDate(message.at)))
			found.add('event_soon');
	}
	return CONVERSATION_TOPICS.filter((topic) => found.has(topic));
}

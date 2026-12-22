/**
 * Reads the text of an exported WhatsApp chat. Pure and client-safe: it runs in the browser of the
 * owner and the messages never leave it.
 *
 * Android writes `12/10/26, 3:45 p. m. - Ana: Hola`; iPhone, `[12/10/26, 3:45:10 p. m.] Ana: Hola`.
 * Dates are day/month, as phones in Mexico write them, in the business time zone.
 */
import { fromZonedTime } from 'date-fns-tz';
import { COMMERCIAL_TIME_ZONE } from '@/lib/tracking/commercial-period';

export interface ChatMessage {
	at: Date;
	sender: string;
	text: string;
}

/** `format`: not an export, or its dates are not day/month. `empty`: nobody wrote anything. */
export type ChatExport =
	{ ok: true; messages: ChatMessage[] } | { ok: false; reason: 'format' | 'empty' };

const DATE = String.raw`(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})`;
const TIME = String.raw`(\d{1,2}):(\d{2})(?::\d{2})?(?: ?([ap])\.? ?m\.?)?`;
const ANDROID_LINE = new RegExp(`^${DATE},? ${TIME} - (.*)$`, 'i');
const IPHONE_LINE = new RegExp(`^\\[${DATE},? ${TIME}\\] (.*)$`, 'i');
const SENDER = /^([^:]{1,120}):(?: (.*)|)$/;

/** Narrow and no-break spaces, as in «3:45 p. m.». */
const ODD_SPACES = /[\u00a0\u2000-\u200a\u202f\u205f]/g;
/** Marks that set the writing direction; WhatsApp puts them around phones and notices. */
const INVISIBLE_MARKS = /[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;

/** Notices WhatsApp writes by itself; iPhone signs them with the name of the contact. */
const SYSTEM_NOTICES = [
	/cifrad[oa]s de extremo a extremo/i,
	/end-to-end encrypted/i,
	/codigo de seguridad .*(cambi|contacto)/i,
	/security code .*changed/i,
	/cambio (su|de) numero/i,
	/mensajes temporales/i,
	/disappearing messages/i,
	/(bloqueaste|desbloqueaste) (a )?este contacto/i,
	/servicio seguro (de|administrado por) meta/i,
	/esta (empresa|cuenta de empresa) (usa|utiliza|trabaja)/i,
	/este chat es con una (cuenta de )?empresa/i,
	/^(creaste|creo) (el|este) grupo/i,
	/is a contact\.?$/i,
];

export function foldText(value: string): string {
	return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** The latest message may be this far before an earlier one: phones without signal send late. */
const MAX_STEP_BACK_MS = 2 * 86_400_000;
const CLOCK_SLACK_MS = 86_400_000;

function readInstant(match: RegExpExecArray): Date | null {
	const [day, month, rawYear, rawHour, minute] = match.slice(1, 6).map(Number);
	const half = match[6]?.toLowerCase();
	const year = rawYear < 100 ? 2000 + rawYear : rawYear;
	if (month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) return null;
	if (minute > 59 || (half ? rawHour < 1 || rawHour > 12 : rawHour > 23)) return null;
	const hour = half ? (rawHour % 12) + (half === 'p' ? 12 : 0) : rawHour;
	const pad = (value: number) => String(value).padStart(2, '0');
	const local = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00`;
	return fromZonedTime(local, COMMERCIAL_TIME_ZONE);
}

const isNotice = (text: string) => {
	const folded = foldText(text);
	return SYSTEM_NOTICES.some((notice) => notice.test(folded));
};

/** The messages people wrote, oldest first and to the minute. System notices are left out. */
export function parseWhatsAppExport(raw: string, now: Date = new Date()): ChatExport {
	const lines = raw
		.replace(ODD_SPACES, ' ')
		.replace(INVISIBLE_MARKS, '')
		.split(/\r\n|\r|\n/);
	const start = lines.findIndex((line) => line.trim() !== '');
	const pattern = [ANDROID_LINE, IPHONE_LINE].find((line) => line.test(lines[start] ?? ''));
	if (!pattern) return { ok: false, reason: 'format' };

	const messages: ChatMessage[] = [];
	let open: ChatMessage | null = null;
	let latest = 0;
	for (const line of lines.slice(start)) {
		const header = pattern.exec(line);
		if (!header) {
			if (open) open.text += `\n${line}`;
			continue;
		}
		const at = readInstant(header);
		if (
			!at ||
			at.getTime() < latest - MAX_STEP_BACK_MS ||
			at.getTime() > now.getTime() + CLOCK_SLACK_MS
		)
			return { ok: false, reason: 'format' };
		latest = Math.max(latest, at.getTime());
		const signed = isNotice(header[7]) ? null : SENDER.exec(header[7]);
		// A notice has no sender: nothing is added to it, nor to the message before it.
		open = signed ? { at, sender: signed[1].trim(), text: signed[2] ?? '' } : null;
		if (open) messages.push(open);
	}
	if (messages.length === 0) return { ok: false, reason: 'empty' };
	messages.sort((a, b) => a.at.getTime() - b.at.getTime());
	return { ok: true, messages };
}

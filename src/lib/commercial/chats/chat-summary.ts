/** Turns the messages of a chat into its summary, and finds the lead they belong to. Client-safe. */
import { findTopics } from '@/lib/commercial/chats/chat-topics';
import type { ConversationSummary } from '@/lib/commercial/chats/conversation';
import { foldText, type ChatMessage } from '@/lib/commercial/chats/whatsapp-export';
import { findAdCodeInMessage } from '@/lib/commercial/lead-record';
import { normalizeCommercialPhone } from '@/lib/commercial/phone';

/** What the WhatsApp assistant says before it stops answering. */
const HANDOFF =
	/\b(te|le|lo|la) (paso|comunico|transfiero|canalizo) con (un|una|uno de|nuestro)\b.{0,20}\basesor/;
const LEAD_CODE_IN_TEXT = /\bCM-[A-Z0-9]{6}\b/gi;

const isHandoff = (text: string) => HANDOFF.test(foldText(text).replace(/\s+/g, ' '));

export function listSenders(messages: ChatMessage[]): string[] {
	return [...new Set(messages.map((message) => message.sender))];
}

/** Who said «te paso con un asesor»; failing that, who is called Celebra-me. */
export function proposeBusinessSender(messages: ChatMessage[]): string | null {
	const assistant = messages.find((message) => isHandoff(message.text));
	if (assistant) return assistant.sender;
	return listSenders(messages).find((sender) => foldText(sender).includes('celebra')) ?? null;
}

export function summarizeChat(messages: ChatMessage[], business: string): ConversationSummary {
	const first = messages[0];
	const last = messages[messages.length - 1];
	const customers = messages.filter((message) => message.sender !== business);
	// The last handoff counts: the assistant may take the chat back and pass it again.
	const handoffIndex = messages.findLastIndex(
		(message) => message.sender === business && isHandoff(message.text),
	);
	const reply =
		handoffIndex < 0
			? undefined
			: messages.slice(handoffIndex + 1).find((message) => message.sender === business);
	return {
		channel: 'whatsapp',
		firstMessageAt: first.at.toISOString(),
		lastMessageAt: last.at.toISOString(),
		lastSender: last.sender === business ? 'business' : 'customer',
		lastCustomerMessageAt: customers.at(-1)?.at.toISOString() ?? null,
		handoffAt: messages[handoffIndex]?.at.toISOString() ?? null,
		handoffReplyAt: reply?.at.toISOString() ?? null,
		topics: findTopics(customers),
	};
}

export interface ChatIdentity {
	/** Folios written in the chat, the latest first. */
	leadCodes: string[];
	/** E.164 phone, when the export names the customer by number. */
	phone: string | null;
	/** Name the phone shows for the customer, when it is not a number. */
	name: string | null;
	/** Only fills in the origin of a new lead; it never links the chat to one. */
	adCode: string | null;
}

const PHONE_LIKE = /^\+?[\d\s().-]{10,}$/;

function phoneIn(value: string): string | null {
	const text = value.trim();
	if (!PHONE_LIKE.test(text)) return null;
	const digits = text.replace(/\D/g, '');
	// Mexican mobiles may still appear as +52 1 and ten digits.
	const mobile = /^521\d{10}$/.test(digits) ? `52${digits.slice(3)}` : digits;
	return normalizeCommercialPhone(`+${mobile}`)?.e164 ?? null;
}

/** «Chat de WhatsApp con +52 667….txt» and «WhatsApp Chat - +52 667….zip» name the customer. */
function contactInFileName(fileName: string): string {
	return fileName
		.replace(/[\u00a0\u202f]/g, ' ')
		.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
		.replace(/(\.(txt|zip))+$/i, '')
		.replace(/ ?\(\d+\)$/, '')
		.replace(/^(chat de whatsapp (con|-)|whatsapp chat (with|-)) ?/i, '')
		.trim();
}

export function identifyChat(
	messages: ChatMessage[],
	business: string,
	fileName: string,
	knownAdCodes: Iterable<string>,
): ChatIdentity {
	const customers = messages.filter((message) => message.sender !== business);
	const names = [...new Set(customers.map((message) => message.sender))];
	const codes = messages.flatMap((message) =>
		(message.text.match(LEAD_CODE_IN_TEXT) ?? []).map((code) => code.toUpperCase()),
	);
	const known = [...knownAdCodes];
	let adCode: string | null = null;
	for (const message of customers) {
		// A folio such as CM-A07XYZ is not an ad code.
		adCode ??= findAdCodeInMessage(message.text.replace(LEAD_CODE_IN_TEXT, ' '), known);
	}
	const candidates = [...names, contactInFileName(fileName)];
	return {
		leadCodes: [...new Set(codes.reverse())],
		phone: candidates.map(phoneIn).find((phone) => phone !== null) ?? null,
		name: names.find((name) => !phoneIn(name))?.replace(/^~ ?/, '') ?? null,
		adCode,
	};
}

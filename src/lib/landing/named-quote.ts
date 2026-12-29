/**
 * WhatsApp quote with the name a visitor typed on a sales page. The name is personal data: it lives
 * in memory and in the chat address handed to WhatsApp, and never reaches a link of the page, our
 * own requests or the tracking events.
 */

/** Long enough for «María Guadalupe Isabel»; the name shrinks to fit the letter. */
export const NAME_MAX_LENGTH = 24;

const WA_ME_HOST = 'wa.me';

export function cleanName(raw: string): string {
	return raw
		.normalize('NFC')
		.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ')
		.trim()
		.slice(0, NAME_MAX_LENGTH)
		.trim();
}

/** The name goes before the campaign reference, which stays as the page wrote it. */
export function addNameToMessage(message: string, name: string): string {
	if (!name) return message;
	const addition = ` a nombre de ${name}`;
	const reference = message.indexOf('. Ref. ');
	return reference < 0
		? `${message}${addition}`
		: `${message.slice(0, reference)}${addition}${message.slice(reference)}`;
}

/** Contact number of a link that already points at WhatsApp; the redirect route hides it. */
export function readChatPhone(href: string): string | null {
	const url = new URL(href);
	return url.hostname === WA_ME_HOST ? url.pathname.replace(/\D/g, '') || null : null;
}

/** Chat address with the message of `href`, folio included, and the name in it. */
export function buildNamedChatUrl(href: string, phone: string, name: string): string {
	const message = new URL(href).searchParams.get('text') ?? '';
	return `https://${WA_ME_HOST}/${phone}?text=${encodeURIComponent(addNameToMessage(message, name))}`;
}

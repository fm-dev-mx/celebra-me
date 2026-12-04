/**
 * Strict allow-list sanitizer for the limited rich text supported by location
 * indications. Only `<strong>`, `<br>` and `<a href="https://...">` survive; every
 * other tag is dropped (its text is kept), all attributes except a validated https
 * `href` are discarded, and all text is re-escaped so the output can never open a
 * new element. Pure TypeScript so it runs unchanged in the Worker and in Jest.
 */

/** Elements whose content is not text and must be dropped together with the tag. */
const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'option', 'title', 'noscript']);

const TAG_PATTERN = /^<(\/?)([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/u;
const ATTRIBUTE_PATTERN = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;
const VALID_ENTITY_PATTERN = /^&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/u;
const UNSAFE_URL_CHARS = /[\s\p{Cc}<>"'`\\]/u;

const NAMED_ATTRIBUTE_ENTITIES: Record<string, string> = {
	amp: '&',
	colon: ':',
	sol: '/',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	tab: '\t',
	newline: '\n',
	lpar: '(',
	rpar: ')',
};

function escapeText(value: string): string {
	let out = '';
	for (let i = 0; i < value.length; i += 1) {
		const char = value[i];
		if (char === '&') out += VALID_ENTITY_PATTERN.test(value.slice(i)) ? '&' : '&amp;';
		else if (char === '<') out += '&lt;';
		else if (char === '>') out += '&gt;';
		else if (char === '"') out += '&quot;';
		else if (char === '\r') {
			if (value[i + 1] === '\n') i += 1;
			out += '<br>';
		} else if (char === '\n') out += '<br>';
		else out += char;
	}
	return out;
}

function escapeAttribute(value: string): string {
	return value
		.replace(/&/gu, '&amp;')
		.replace(/"/gu, '&quot;')
		.replace(/</gu, '&lt;')
		.replace(/>/gu, '&gt;');
}

/** Decodes the character references a browser would decode inside an attribute value. */
function decodeAttributeEntities(value: string): string {
	return value.replace(
		/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]*));?/gu,
		(m, dec, hex, name) => {
			if (dec !== undefined || hex !== undefined) {
				const code =
					dec !== undefined ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
				return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
			}
			return NAMED_ATTRIBUTE_ENTITIES[String(name).toLowerCase()] ?? m;
		},
	);
}

function readHref(attributes: string): string | null {
	for (const match of attributes.matchAll(ATTRIBUTE_PATTERN)) {
		if (match[1].toLowerCase() !== 'href') continue;
		return decodeAttributeEntities(match[2] ?? match[3] ?? match[4] ?? '');
	}
	return null;
}

function safeHttpsHref(raw: string | null): string | null {
	if (raw === null) return null;
	const href = raw.replace(/^[\s\p{Cc}]+|[\s\p{Cc}]+$/gu, '');
	if (!/^https:\/\//iu.test(href) || UNSAFE_URL_CHARS.test(href)) return null;
	try {
		const url = new URL(href);
		if (url.protocol !== 'https:' || !url.hostname) return null;
	} catch {
		return null;
	}
	return href;
}

/** Index just past the closing tag of a raw-text element, or the end of input if unclosed. */
function skipRawText(input: string, from: number, tag: string): number {
	const close = new RegExp(`</${tag}(?=[\\s/>])[^>]*>`, 'iu');
	const match = close.exec(input.slice(from));
	return match ? from + match.index + match[0].length : input.length;
}

interface OpenCounts {
	strong: number;
	anchor: number;
}

/** Emits the markup for one allow-listed tag (empty for anything else), tracking open elements. */
function renderAllowedTag(
	name: string,
	closing: boolean,
	attributes: string,
	open: OpenCounts,
): string {
	if (name === 'br') return closing ? '' : '<br>';
	if (name === 'strong') {
		if (!closing) {
			open.strong += 1;
			return '<strong>';
		}
		if (open.strong === 0) return '';
		open.strong -= 1;
		return '</strong>';
	}
	if (name !== 'a') return '';
	if (closing) {
		if (open.anchor === 0) return '';
		open.anchor -= 1;
		return '</a>';
	}
	const href = open.anchor === 0 ? safeHttpsHref(readHref(attributes)) : null;
	if (!href) return '';
	open.anchor += 1;
	return `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">`;
}

/**
 * Sanitizes the limited rich text supported by location indications before it
 * is inserted into invitation HTML. Newlines remain visible as line breaks; links
 * are allowed only with an https href and always open in a new tab.
 */
export function sanitizeIndicationHtml(value: string): string {
	let out = '';
	const open: OpenCounts = { strong: 0, anchor: 0 };
	let pos = 0;

	while (pos < value.length) {
		const lt = value.indexOf('<', pos);
		if (lt === -1) {
			out += escapeText(value.slice(pos));
			break;
		}
		out += escapeText(value.slice(pos, lt));

		if (value.startsWith('<!--', lt)) {
			const end = value.indexOf('-->', lt + 4);
			pos = end === -1 ? value.length : end + 3;
			continue;
		}
		if (value[lt + 1] === '!' || value[lt + 1] === '?') {
			const end = value.indexOf('>', lt);
			pos = end === -1 ? value.length : end + 1;
			continue;
		}

		const match = TAG_PATTERN.exec(value.slice(lt));
		if (!match) {
			out += '&lt;';
			pos = lt + 1;
			continue;
		}
		pos = lt + match[0].length;
		const closing = match[1] === '/';
		const name = match[2].toLowerCase();

		if (!closing && RAW_TEXT_TAGS.has(name)) {
			pos = skipRawText(value, pos, name);
			continue;
		}

		out += renderAllowedTag(name, closing, match[3], open);
	}

	return out + '</strong>'.repeat(open.strong) + '</a>'.repeat(open.anchor);
}

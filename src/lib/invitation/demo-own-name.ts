/**
 * What a demo does with the name typed on a sales page once it is drawn (`demo-own-name.inline.js`
 * writes it in the page): the links that leave the demo take it only when they are tapped.
 */
import { mountNamedChatLinks } from '@/lib/landing/named-chat-links';
import { readKeptName } from '@/lib/landing/named-quote';

const CHAT_LINKS = 'a.demo-conversion__primary[data-track-event="whatsapp_contact_clicked"]';
const CALENDAR_LINKS = '.event-location__calendar-options a, a.rsvp__calendar-option';
const ICS_PREFIX = 'data:text/calendar;charset=utf-8,';

/** The calendar link of a demo with the typed name where it has the sample one. */
export function nameCalendarUrl(href: string, forms: readonly string[], name: string): string {
	const sample = new RegExp(forms.join('|'), 'g');
	const rename = (text: string, as: string) => text.replace(sample, () => as);
	if (href.startsWith(ICS_PREFIX)) {
		// The file folds its long lines and escapes its punctuation (`ics.ts`).
		const file = decodeURIComponent(href.slice(ICS_PREFIX.length)).replaceAll('\r\n ', '');
		return ICS_PREFIX + encodeURIComponent(rename(file, name.replace(/[\\;,]/g, '\\$&')));
	}
	const url = new URL(href);
	for (const [key, value] of [...url.searchParams])
		url.searchParams.set(key, rename(value, name));
	return url.href;
}

export function mountDemoOwnName(forms: readonly string[]): void {
	const name = readKeptName();
	if (!name) return;
	void mountNamedChatLinks(CHAT_LINKS, () => name).askPhone();

	document.addEventListener('click', (event) => {
		const link =
			event.target instanceof Element
				? event.target.closest<HTMLAnchorElement>(CALENDAR_LINKS)
				: null;
		if (!link) return;
		event.preventDefault();
		// Outside the page, so nothing that listens to its links sees the name.
		const named = document.createElement('a');
		named.href = nameCalendarUrl(link.href, forms, name);
		if (link.download) named.download = 'mis-xv-anos.ics';
		else {
			named.target = '_blank';
			named.rel = 'noopener noreferrer';
		}
		named.click();
	});
}

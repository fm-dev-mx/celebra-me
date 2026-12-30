import { buildNamedChatUrl, readChatPhone } from '@/lib/landing/named-quote';

/** Every chat link of the page that matches `selector` opens WhatsApp with the name of the visitor. */
export function mountNamedChatLinks(
	selector: string,
	readName: () => string,
): { askPhone(): Promise<void> } {
	let phone: string | null = null;
	let asking = false;

	// On `document`, after the tracking listener of `body` has added its folio to the link. The name
	// goes straight to the new tab: a link of the page would show it to any analytics listener.
	document.addEventListener('click', (event) => {
		const name = readName();
		if (!name || !phone || !(event.target instanceof Element)) return;
		const link = event.target.closest<HTMLAnchorElement>(selector);
		if (!link) return;
		event.preventDefault();
		window.open(buildNamedChatUrl(link.href, phone, name), '_blank', 'noopener,noreferrer');
	});

	return {
		/** The number of the links, before the first tap; a prerendered page only knows its redirect. */
		async askPhone() {
			if (phone || asking) return;
			const link = document.querySelector<HTMLAnchorElement>(selector);
			phone = link && readChatPhone(link.href);
			if (phone) return;
			asking = true;
			try {
				const response = await fetch('/api/whatsapp?as=json');
				const answer: unknown = response.ok ? await response.json() : null;
				if (answer && typeof answer === 'object' && 'phone' in answer) {
					phone = String(answer.phone).replace(/\D/g, '') || null;
				}
			} catch {
				// Without the number the links still open the chat, only without the name.
			} finally {
				asking = false;
			}
		},
	};
}

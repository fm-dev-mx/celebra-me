import { INBOX_UNREAD_API } from '@/lib/whatsapp/inbox-view';

const REFRESH_MS = 60_000;
const MAX_SHOWN = 99;

/** The inbox says with this that a chat was just read, so the count changes right away. */
export const UNREAD_CHANGED_EVENT = 'whatsapp:unread-changed';

/** A number of unread messages, or `signed-out` when the session ended and nothing can be read. */
type Unread = number | 'signed-out';

async function readUnread(): Promise<Unread> {
	const response = await fetch(INBOX_UNREAD_API, { headers: { Accept: 'application/json' } });
	if (response.status === 401) return 'signed-out';
	if (!response.ok) throw new Error(`Unread count failed with ${response.status}`);
	const { data } = (await response.json()) as { data?: { unread?: unknown } };
	if (typeof data?.unread !== 'number') throw new Error('Unread count is missing');
	return data.unread;
}

/**
 * Says on every page of the panel how many WhatsApp messages wait: in the top bar, in the menu and
 * in the tab title. It keeps asking while the tab is hidden, which is when the title helps.
 */
export function watchWhatsAppUnread(): void {
	const link = document.querySelector<HTMLElement>('[data-whatsapp-unread-link]');
	const badge = document.querySelector<HTMLElement>('[data-whatsapp-unread-badge]');
	const count = document.querySelector<HTMLElement>('[data-whatsapp-unread-count]');
	const title = document.title;
	let latest = 0;

	const show = (unread: Unread) => {
		const total = unread === 'signed-out' ? 0 : unread;
		const shown = total > MAX_SHOWN ? `${MAX_SHOWN}+` : String(total);
		if (link) {
			const text =
				unread === 'signed-out'
					? 'Sesión cerrada: entre de nuevo'
					: `WhatsApp: ${shown} ${total === 1 ? 'nuevo' : 'nuevos'}`;
			// A live region repeats what is written again, even when it did not change.
			if (link.textContent !== text) link.textContent = text;
			link.hidden = unread === 0;
		}
		if (badge) badge.hidden = total === 0;
		if (count) count.textContent = shown;
		// A hidden tab only shows its title, so it also says that nothing is being checked any more.
		const mark = unread === 'signed-out' ? 'Sesión cerrada' : shown;
		document.title = unread === 0 ? title : `(${mark}) ${title}`;
	};

	const refresh = async () => {
		const current = ++latest;
		try {
			const unread = await readUnread();
			if (latest === current) show(unread);
		} catch {
			// What was shown stays, and the next turn asks again.
		}
	};

	void refresh();
	setInterval(() => void refresh(), REFRESH_MS);
	window.addEventListener(UNREAD_CHANGED_EVENT, () => void refresh());
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState === 'visible') void refresh();
	});
}

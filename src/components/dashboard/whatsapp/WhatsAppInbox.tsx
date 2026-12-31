import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import ChatFilters from '@/components/dashboard/whatsapp/ChatFilters';
import ChatList from '@/components/dashboard/whatsapp/ChatList';
import ChatThread from '@/components/dashboard/whatsapp/ChatThread';
import { fetchChats } from '@/components/dashboard/whatsapp/inbox-api';
import { SearchIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import type { ReplyDraft, SaveDraft } from '@/components/dashboard/whatsapp/ReplyBox';
import { useInboxFeed } from '@/components/dashboard/whatsapp/use-inbox-feed';
import { useNow } from '@/components/dashboard/whatsapp/use-now';
import { useKeyboardRoom } from '@/components/dashboard/whatsapp/use-screen';
import {
	REPLY_SOON_HOURS,
	SEARCH_MAX_LENGTH,
	type ChatFilter,
	type InboxChat,
	type InboxChatPage,
	type ReadyReply,
} from '@/lib/whatsapp/inbox-view';

const momentOf = (chat: InboxChat) => chat.lastMessageAt;

/** How long after the last key the list is searched. */
const SEARCH_WAIT_MS = 300;

const readChatId = () => new URLSearchParams(window.location.search).get('chat');
const addressOf = (chatId: string | null) =>
	window.location.pathname + (chatId ? `?${new URLSearchParams({ chat: chatId })}` : '');

/** Matches the `lg` breakpoint of the styles, where the list and the chat stand side by side. */
const showsBoth = () => window.matchMedia('(min-width: 992px)').matches;

/** The chats of the Celebra-me number: the list, one open chat and its reply. */
export default function WhatsAppInbox({ readyReplies }: { readyReplies: readonly ReadyReply[] }) {
	/** Undefined until the address is read, which only the browser can do. */
	const [chatId, setChatId] = useState<string | null | undefined>(undefined);
	const [search, setSearch] = useState('');
	/** What the list is searched for, which follows what is typed after a pause. */
	const [sought, setSought] = useState('');
	const now = useNow();
	const [filter, setFilter] = useState<ChatFilter>('todos');
	const [counts, setCounts] = useState<InboxChatPage['counts']>(null);
	const source = useMemo(
		() => ({
			load: async (cursor: string | null) => {
				const page = await fetchChats(cursor, sought || null, filter);
				if (page.counts) setCounts(page.counts);
				return page;
			},
			momentOf,
		}),
		[sought, filter],
	);
	const chats = useInboxFeed(source);
	const { update, refresh } = chats;
	useKeyboardRoom();
	const root = useRef<HTMLDivElement>(null);
	const rows = useRef<HTMLDivElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const drafts = useRef(new Map<string, ReplyDraft>());
	/** Where the list was when a chat was opened from it. */
	const leftAt = useRef<{ scroll: number; chatId: string } | null>(null);
	const focusHeading = useRef(false);

	useEffect(() => {
		const onPopState = () => {
			focusHeading.current = true;
			setChatId(readChatId());
		};
		setChatId(readChatId());
		window.addEventListener('popstate', onPopState);
		return () => window.removeEventListener('popstate', onPopState);
	}, []);

	useEffect(() => {
		const timer = setTimeout(() => setSought(search.trim()), SEARCH_WAIT_MS);
		return () => clearTimeout(timer);
	}, [search]);

	const focusChat = (id: string) =>
		root.current
			?.querySelector<HTMLElement>(`[data-chat="${CSS.escape(id)}"]`)
			?.focus({ preventScroll: true });

	useLayoutEffect(() => {
		const focuses = focusHeading.current;
		focusHeading.current = false;
		if (chatId) {
			if (!focuses) return;
			heading.current?.focus({ preventScroll: true });
		} else if (leftAt.current) {
			const { scroll, chatId: last } = leftAt.current;
			leftAt.current = null;
			// On a phone the list was gone while the chat was open, and its place with it.
			if (rows.current && !showsBoth()) rows.current.scrollTop = scroll;
			focusChat(last);
		}
	}, [chatId]);

	function openChat(next: string) {
		if (next === chatId) return heading.current?.focus();
		if (!chatId || showsBoth())
			leftAt.current = { scroll: rows.current?.scrollTop ?? 0, chatId: next };
		focusHeading.current = true;
		window.history.pushState({ fromList: !chatId }, '', addressOf(next));
		setChatId(next);
	}

	function backToList() {
		if (window.history.state?.fromList) return window.history.back();
		window.history.replaceState(null, '', addressOf(null));
		setChatId(null);
	}

	async function showMore() {
		const added = await chats.loadMore();
		if (added) requestAnimationFrame(() => focusChat(added));
	}

	const saveDraft = useCallback<SaveDraft>((id, draft, replaces) => {
		if (!replaces || drafts.current.get(id) === replaces) drafts.current.set(id, draft);
	}, []);

	return (
		<div
			ref={root}
			className="inbox"
			data-ready={chatId !== undefined}
			data-view={chatId ? 'chat' : 'list'}
		>
			<section className="inbox__list" aria-label="Lista de chats">
				<div className="inbox__list-head">
					<form
						role="search"
						className="inbox__search"
						onSubmit={(event) => event.preventDefault()}
					>
						<label htmlFor="inbox-search" className="sr-only">
							Buscar chat
						</label>
						<SearchIcon />
						<input
							id="inbox-search"
							type="search"
							autoComplete="off"
							maxLength={SEARCH_MAX_LENGTH}
							placeholder="Nombre o teléfono"
							value={search}
							onChange={(event) => setSearch(event.target.value)}
						/>
					</form>
					<ChatFilters filter={filter} counts={counts} onChange={setFilter} />
				</div>
				<div ref={rows} className="inbox__rows">
					<ChatList
						feed={chats}
						search={sought}
						filter={filter}
						selectedId={chatId ?? null}
						now={now}
						onOpen={openChat}
						onMore={() => void showMore()}
					/>
				</div>
			</section>
			<section className="inbox__thread" aria-label="Chat">
				{chatId ? (
					<ChatThread
						key={chatId}
						chatId={chatId}
						known={chats.items?.find(({ id }) => id === chatId) ?? null}
						now={now}
						heading={heading}
						draft={drafts.current.get(chatId)}
						onDraft={saveDraft}
						onBack={backToList}
						onChatChange={update}
						onSent={() => void refresh()}
						readyReplies={readyReplies}
					/>
				) : (
					<div className="inbox__none">
						<p>Seleccione un chat para leerlo y contestar.</p>
						<p className="inbox__hint">
							El aro de cada persona es el tiempo que queda para contestarle. En rojo,
							menos de {REPLY_SOON_HOURS} horas.
						</p>
					</div>
				)}
			</section>
		</div>
	);
}

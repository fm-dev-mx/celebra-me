import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import ChatRecord from '@/components/dashboard/whatsapp/ChatRecord';
import ChatMessage from '@/components/dashboard/whatsapp/ChatMessage';
import { fetchThread, markChatRead } from '@/components/dashboard/whatsapp/inbox-api';
import { BackIcon } from '@/components/dashboard/whatsapp/InboxIcons';
import ReplyBox, {
	type ReplyDraft,
	type SaveDraft,
} from '@/components/dashboard/whatsapp/ReplyBox';
import ReplyTime, { ReplyRing } from '@/components/dashboard/whatsapp/ReplyTime';
import { useInboxFeed } from '@/components/dashboard/whatsapp/use-inbox-feed';
import { useIsWide } from '@/components/dashboard/whatsapp/use-screen';
import { UNREAD_CHANGED_EVENT } from '@/lib/client/whatsapp-unread';
import {
	formatChatDay,
	originLabel,
	type InboxOrigin,
	type InboxChat,
	type InboxMessage,
	type ReadyReply,
} from '@/lib/whatsapp/inbox-view';

interface Props {
	chatId: string;
	/** What the list already knows, so the title does not wait. */
	known: InboxChat | null;
	now: number;
	heading: RefObject<HTMLHeadingElement | null>;
	draft: ReplyDraft | undefined;
	onDraft: SaveDraft;
	onBack: () => void;
	/** Something the list shows about this chat changed. */
	onChatChange: (chatId: string, changes: Partial<InboxChat>) => void;
	onSent: () => void;
	readyReplies: readonly ReadyReply[];
}

/** How far from the end still counts as reading the last messages. */
const NEAR_END_PX = 80;

function groupByDay(messages: InboxMessage[], now: number) {
	const days: { label: string; messages: InboxMessage[] }[] = [];
	for (const message of messages) {
		const label = formatChatDay(message.sentAt, now);
		const day = days.at(-1);
		if (day?.label === label) day.messages.push(message);
		else days.push({ label, messages: [message] });
	}
	return days;
}

/** Keeps the end in view as messages arrive, and the same place when older ones are added. */
function useThreadScroll(messages: InboxMessage[] | null) {
	const box = useRef<HTMLDivElement>(null);
	const seen = useRef<{ newest?: string; oldest?: string; height: number }>({ height: 0 });
	const isAtEnd = useRef(true);
	const [hasNew, setHasNew] = useState(false);

	const goToEnd = () => {
		const element = box.current;
		if (element) element.scrollTop = element.scrollHeight;
		setHasNew(false);
	};

	useLayoutEffect(() => {
		const element = box.current;
		if (!element || !messages?.length) return;
		const before = seen.current;
		const [newest, oldest] = [messages[0], messages[messages.length - 1]];
		seen.current = { newest: newest.id, oldest: oldest.id, height: element.scrollHeight };
		if (before.oldest && before.oldest !== oldest.id && before.newest === newest.id)
			element.scrollTop += element.scrollHeight - before.height;
		else if (before.newest !== newest.id) {
			if (isAtEnd.current || newest.isMine) goToEnd();
			else setHasNew(true);
		}
	}, [messages]);

	// The keyboard, the demos or a long reply take room from the messages: the last one stays in view.
	useEffect(() => {
		if (!box.current || typeof ResizeObserver === 'undefined') return;
		const observer = new ResizeObserver(([{ target }]) => {
			if (isAtEnd.current) target.scrollTop = target.scrollHeight;
		});
		observer.observe(box.current);
		return () => observer.disconnect();
	}, []);

	const onScroll = () => {
		const element = box.current;
		if (!element) return;
		isAtEnd.current =
			element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_END_PX;
		if (isAtEnd.current) setHasNew(false);
	};

	return { box, hasNew, goToEnd, onScroll };
}

/** The phone and the ad or post that brought the person, linked when Meta gave its address. */
function ChatAbout({ phone, origin }: { phone: string | null; origin: InboxOrigin | null }) {
	if (!phone && !origin) return null;
	return (
		<p className="inbox__about">
			{phone && <span>{phone}</span>}
			{origin && (
				<span className="inbox__origin">
					{origin.href ? (
						<a href={origin.href} target="_blank" rel="noreferrer">
							{originLabel(origin)}
							<span className="sr-only"> (abre en otra pestaña)</span>
						</a>
					) : (
						originLabel(origin)
					)}
				</span>
			)}
		</p>
	);
}

interface HeadProps {
	chat: InboxChat | null;
	now: number;
	heading: Props['heading'];
	onBack: Props['onBack'];
	children: ReactNode;
}

/** Who the chat is with and the time left to answer. */
function ChatHead({ chat, now, heading, onBack, children }: HeadProps) {
	return (
		<header className="inbox__head">
			<button type="button" className="inbox__back" aria-label="Volver" onClick={onBack}>
				<BackIcon />
			</button>
			{chat && <ReplyRing name={chat.name} replyUntil={chat.replyUntil} now={now} />}
			<div className="inbox__who">
				<h2 ref={heading} tabIndex={-1}>
					{chat?.name ?? 'Chat'}
				</h2>
				<div className="inbox__who-line">
					{chat && <ReplyTime replyUntil={chat.replyUntil} now={now} />}
					{children}
				</div>
			</div>
		</header>
	);
}

interface OlderProps {
	phase: ReturnType<typeof useInboxFeed>['phase'];
	isEmpty: boolean;
	hasMore: boolean;
	onShow: () => void;
}

/** What goes over the first message: how the chat is loading, and the way to what came before. */
function OlderMessages({ phase, isEmpty, hasMore, onShow }: OlderProps) {
	return (
		<>
			<p role="status" className="inbox__hint">
				{phase === 'loading' && 'Cargando los mensajes…'}
				{phase === 'ready' && isEmpty && 'Este chat no tiene mensajes.'}
			</p>
			{phase === 'error-more' && (
				<p className="inbox__failure" role="alert">
					No se pudieron cargar los mensajes anteriores.
				</p>
			)}
			{hasMore && (
				<button
					type="button"
					className="btn-secondary inbox__older"
					disabled={phase === 'loading-more'}
					onClick={onShow}
				>
					{phase === 'loading-more' ? 'Cargando…' : 'Ver mensajes anteriores'}
				</button>
			)}
		</>
	);
}

function MessageDays(props: { items: readonly InboxMessage[]; now: number; name: string }) {
	return groupByDay(props.items.toReversed(), props.now).map((day) => (
		<section key={day.messages[0].id} aria-label={day.label}>
			<h3>{day.label}</h3>
			<ol>
				{day.messages.map((message) => (
					<ChatMessage key={message.id} message={message} name={props.name} />
				))}
			</ol>
		</section>
	));
}

export default function ChatThread(props: Props) {
	const { chatId, known, now, heading, onChatChange } = props;
	const [loaded, setLoaded] = useState<InboxChat | null>(null);
	const source = useMemo(
		() => ({
			load: async (cursor: string | null) => {
				const thread = await fetchThread(chatId, cursor);
				setLoaded(thread.chat);
				return thread;
			},
			momentOf: (message: InboxMessage) => message.sentAt,
		}),
		[chatId],
	);
	const feed = useInboxFeed(source);
	const { items, phase, isStale, hasMore } = feed;
	const chat = loaded ?? known;
	const isWide = useIsWide();
	const { box, hasNew, goToEnd, onScroll } = useThreadScroll(items);

	// What is on screen counts as read, and only while someone can see it.
	useEffect(() => {
		if (!loaded?.unreadCount || !items?.length) return;
		if (document.visibilityState !== 'visible') return;
		const through = items.reduce(
			(last, { storedAt }) => (storedAt > last ? storedAt : last),
			items[0].storedAt,
		);
		markChatRead(chatId, through).then(
			({ unreadCount }) => {
				onChatChange(chatId, { unreadCount });
				window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT));
			},
			// The next update tries again.
			() => undefined,
		);
	}, [chatId, loaded, items, onChatChange]);

	async function showOlder() {
		const added = await feed.loadMore();
		if (added)
			requestAnimationFrame(() =>
				box.current
					?.querySelector<HTMLElement>(`[data-message="${CSS.escape(added)}"]`)
					?.focus({ preventScroll: true }),
			);
	}

	function onLinked(clientKey: string) {
		setLoaded((current) => current && { ...current, clientKey });
		onChatChange(chatId, { clientKey });
	}

	const about = <ChatAbout phone={chat?.phone ?? null} origin={loaded?.origin ?? null} />;

	return (
		<>
			<ChatHead chat={chat} now={now} heading={heading} onBack={props.onBack}>
				{isWide && about}
			</ChatHead>
			{chat && (
				<ChatRecord
					chat={chat}
					isWide={isWide}
					about={isWide ? null : about}
					onLinked={onLinked}
				/>
			)}
			{phase === 'error' && (
				<div className="inbox__error" role="alert">
					<p>No se pudo abrir el chat.</p>
					<button
						type="button"
						className="btn-secondary"
						onClick={() => void feed.reload()}
					>
						Reintentar
					</button>
				</div>
			)}
			<div
				ref={box}
				className="inbox__messages"
				role="region"
				aria-label="Mensajes"
				tabIndex={0}
				onScroll={onScroll}
			>
				<OlderMessages
					phase={phase}
					isEmpty={items?.length === 0}
					hasMore={hasMore}
					onShow={() => void showOlder()}
				/>
				{items && <MessageDays items={items} now={now} name={chat?.name ?? 'la persona'} />}
			</div>
			<div role="status" className="inbox__news">
				{isStale && items && 'Sin conexión. Se ve lo último que llegó.'}
				{hasNew && (
					<button type="button" className="btn-secondary" onClick={goToEnd}>
						Ver mensajes nuevos
					</button>
				)}
			</div>
			{loaded && (
				<ReplyBox
					chat={loaded}
					now={now}
					draft={props.draft}
					onDraft={props.onDraft}
					readyReplies={props.readyReplies}
					onSent={() => {
						void feed.refresh();
						props.onSent();
					}}
				/>
			)}
		</>
	);
}

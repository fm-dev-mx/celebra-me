import type { InboxFeed } from '@/components/dashboard/whatsapp/use-inbox-feed';
import ReplyTime from '@/components/dashboard/whatsapp/ReplyTime';
import { formatChatMoment, type InboxChat } from '@/lib/whatsapp/inbox-view';

interface Props {
	feed: InboxFeed<InboxChat>;
	/** What the list was searched for; empty when it shows every chat. */
	search: string;
	selectedId: string | null;
	now: number;
	onOpen: (chatId: string) => void;
	onMore: () => void;
}

export default function ChatList({ feed, search, selectedId, now, onOpen, onMore }: Props) {
	const { items, phase, isStale, hasMore } = feed;
	return (
		<>
			<div role="status">
				{phase === 'loading' && (
					<p className="inbox__hint">{search ? 'Buscando…' : 'Cargando los chats…'}</p>
				)}
				{phase === 'ready' && items?.length === 0 && search && (
					<p className="inbox__hint">
						Ningún chat coincide con «{search}». Revise el nombre o escriba el teléfono.
					</p>
				)}
				{phase === 'ready' && items?.length === 0 && !search && (
					<p className="inbox__hint">
						Todavía no hay chats. Aquí aparecen cuando alguien escribe al número de
						Celebra-me.
					</p>
				)}
				{isStale && items && (
					<p className="inbox__hint">Sin conexión. Se ve lo último que llegó.</p>
				)}
			</div>
			{phase === 'error' && (
				<div className="inbox__error" role="alert">
					<p>No se pudieron cargar los chats.</p>
					<button
						type="button"
						className="btn-secondary"
						onClick={() => void feed.reload()}
					>
						Reintentar
					</button>
				</div>
			)}
			<ul className="inbox__chats">
				{items?.map((chat) => (
					<li key={chat.id}>
						<button
							type="button"
							className="inbox__chat"
							data-chat={chat.id}
							aria-current={chat.id === selectedId || undefined}
							onClick={() => onOpen(chat.id)}
						>
							<strong>{chat.name}</strong>
							<time dateTime={chat.lastMessageAt}>
								{formatChatMoment(chat.lastMessageAt, now)}
							</time>
							<span className="inbox__preview">{chat.preview}</span>
							<span className="inbox__tags">
								{chat.unreadCount > 0 && (
									<span className="inbox__unread">
										{chat.unreadCount} sin leer
									</span>
								)}
								<ReplyTime replyUntil={chat.replyUntil} now={now} />
							</span>
						</button>
					</li>
				))}
			</ul>
			{phase === 'error-more' && (
				<p className="inbox__error" role="alert">
					No se pudieron cargar más chats.
				</p>
			)}
			{hasMore && (
				<button
					type="button"
					className="btn-secondary"
					disabled={phase === 'loading-more'}
					onClick={onMore}
				>
					{phase === 'loading-more' ? 'Cargando…' : 'Ver más chats'}
				</button>
			)}
		</>
	);
}

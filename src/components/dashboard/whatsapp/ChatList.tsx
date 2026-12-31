import type { InboxFeed } from '@/components/dashboard/whatsapp/use-inbox-feed';
import ReplyTime, { ReplyRing } from '@/components/dashboard/whatsapp/ReplyTime';
import {
	formatChatMoment,
	REPLY_SOON_HOURS,
	type ChatFilter,
	type InboxChat,
} from '@/lib/whatsapp/inbox-view';

interface Props {
	feed: InboxFeed<InboxChat>;
	/** What the list was searched for; empty when it shows every chat. */
	search: string;
	filter: ChatFilter;
	selectedId: string | null;
	now: number;
	onOpen: (chatId: string) => void;
	onMore: () => void;
}

const NONE_LEFT: Record<ChatFilter, string> = {
	todos: 'Todavía no hay chats. Aquí aparecen cuando alguien escribe al número de Celebra-me.',
	'sin-contestar': 'Ningún chat espera respuesta. Va al día.',
	'por-vencer': `Ningún chat sin contestar vence en las próximas ${REPLY_SOON_HOURS} horas.`,
};

export default function ChatList(props: Props) {
	const { feed, search, filter, selectedId, now, onOpen, onMore } = props;
	const { items, phase, isStale, hasMore } = feed;
	return (
		<>
			<div role="status">
				{phase === 'loading' && (
					<p className="inbox__hint">{search ? 'Buscando…' : 'Cargando los chats…'}</p>
				)}
				{phase === 'ready' && items?.length === 0 && search && (
					<p className="inbox__hint">
						Ningún chat coincide con «{search}». Revise el nombre, con sus acentos, o
						escriba el teléfono.
					</p>
				)}
				{phase === 'ready' && items?.length === 0 && !search && (
					<p className="inbox__hint">{NONE_LEFT[filter]}</p>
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
							data-awaits={chat.awaitsReply || undefined}
							aria-current={chat.id === selectedId || undefined}
							onClick={() => onOpen(chat.id)}
						>
							<ReplyRing name={chat.name} replyUntil={chat.replyUntil} now={now} />
							<strong>
								{chat.name}
								{chat.awaitsReply && (
									<span className="sr-only">. Sin contestar</span>
								)}
							</strong>
							<time dateTime={chat.lastMessageAt}>
								{formatChatMoment(chat.lastMessageAt, now)}
							</time>
							<span className="inbox__preview">{chat.preview}</span>
							<span className="inbox__tags">
								<ReplyTime
									replyUntil={chat.replyUntil}
									now={now}
									isBrief
									awaitsReply={chat.awaitsReply}
								/>
								{chat.unreadCount > 0 && (
									<span className="inbox__unread">
										{chat.unreadCount}
										<span className="sr-only"> sin leer</span>
									</span>
								)}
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

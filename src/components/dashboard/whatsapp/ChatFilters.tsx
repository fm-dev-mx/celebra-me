import {
	CHAT_FILTER_LABELS,
	CHAT_FILTERS,
	type ChatFilter,
	type InboxChatPage,
} from '@/lib/whatsapp/inbox-view';

interface Props {
	filter: ChatFilter;
	/** Null until the list answers for the first time. */
	counts: InboxChatPage['counts'];
	onChange: (filter: ChatFilter) => void;
}

/** Keeps in the list only the chats that wait for an answer, or the ones about to close. */
export default function ChatFilters({ filter, counts, onChange }: Props) {
	return (
		<div role="group" aria-label="Filtrar los chats" className="inbox__filters">
			{CHAT_FILTERS.map((option) => {
				const count = option === 'todos' ? null : (counts?.[option] ?? null);
				return (
					<button
						key={option}
						type="button"
						className="inbox__filter"
						aria-pressed={option === filter}
						data-urgent={(option === 'por-vencer' && !!count) || undefined}
						onClick={() => onChange(option)}
					>
						{CHAT_FILTER_LABELS[option]}
						{count !== null && <span className="inbox__count">{count}</span>}
					</button>
				);
			})}
		</div>
	);
}

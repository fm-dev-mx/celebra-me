import { DashboardApiClient, type ApiResult } from '@/lib/dashboard/api-client';
import { sessionExpiredLoginUrl } from '@/lib/dashboard/session-ended';
import {
	mediaHref,
	type ChatFilter,
	type InboxChatPage,
	type InboxReplyInput,
	type InboxReplyResult,
	type InboxThread,
} from '@/lib/whatsapp/inbox-view';

const API = '/api/dashboard/whatsapp';

/** An ended session comes back to the chat that was open, which the address holds. */
const api = new DashboardApiClient('', () => {
	const { pathname, search } = window.location;
	window.location.assign(sessionExpiredLoginUrl(pathname + search));
});

export class InboxApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

/** The guards of the route answer in English and before the inbox does. */
const GUARD_MESSAGES: Record<number, string> = {
	403: 'No se pudo comprobar su acceso. Copie lo que haya escrito y recargue la página; si sigue igual, salga y vuelva a entrar.',
	429: 'Hubo demasiadas solicitudes seguidas. Espere un minuto e intente de nuevo.',
};

export const messageOf = (error: unknown, fallback: string): string =>
	(error instanceof InboxApiError && (GUARD_MESSAGES[error.status] || error.message)) || fallback;

function dataOf<T>(result: ApiResult<{ data: T }>): T {
	if (!result.ok) throw new InboxApiError(result.message ?? '', result.status);
	return result.data.data;
}

const read = async <T>(path: string, params: Record<string, string | null>): Promise<T> => {
	const given = Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]);
	return dataOf(await api.get<{ data: T }>(`${API}/${path}?${new URLSearchParams(given)}`));
};

const write = async <T>(path: string, body: unknown): Promise<T> =>
	dataOf(await api.post<{ data: T }>(`${API}/${path}`, body));

export const fetchChats = (
	cursor: string | null,
	search: string | null = null,
	filter: ChatFilter = 'todos',
) =>
	read<InboxChatPage>('chats', {
		desde: cursor,
		buscar: search,
		filtro: filter === 'todos' ? null : filter,
	});

export const fetchThread = (chatId: string, cursor: string | null) =>
	read<InboxThread>('thread', { chat: chatId, desde: cursor });

export const markChatRead = (chatId: string, through: string) =>
	write<{ unreadCount: number }>('read', { chatId, through });

export const sendReply = (input: InboxReplyInput) => write<InboxReplyResult>('reply', input);

export const linkClient = (chatId: string) => write<{ clientKey: string }>('client', { chatId });

/** The file itself, or the reason why it cannot be opened. */
export async function fetchMedia(messageId: string): Promise<Blob> {
	const response = await fetch(mediaHref(messageId), { credentials: 'same-origin' });
	if (response.ok) return response.blob();
	const answer = (await response.json().catch(() => null)) as {
		error?: { message?: string };
	} | null;
	throw new InboxApiError(answer?.error?.message ?? '', response.status);
}

import type { ClientDetail, ClientOrderView } from '../../src/lib/commercial/client-view';
import {
	isReplyDueSoon,
	parseChatFilter,
	type InboxChat,
	type InboxMessage,
	type InboxReplyInput,
	type InboxReplyResult,
} from '../../src/lib/whatsapp/inbox-view';

export const INBOX_NOW = '2026-12-29T18:00:00.000Z';

const HOUR_MS = 3_600_000;
const PAGE_SIZE = 20;
const at = (hoursAgo: number) => new Date(Date.parse(INBOX_NOW) - hoursAgo * HOUR_MS).toISOString();
const uuid = (chat: number, message = 0) =>
	`${String(chat).padStart(8, '0')}-0000-4000-8000-${String(message).padStart(12, '0')}`;

export const ANA = uuid(1);
export const LUIS = uuid(2);
export const SOFIA = uuid(3);

const chat = (number: number, name: string, changes: Partial<InboxChat>): InboxChat => ({
	id: uuid(number),
	name,
	phone: `+52 614 000 00${String(number).padStart(2, '0')}`,
	clientKey: null,
	lastMessageAt: at(number),
	preview: 'Hola',
	replyUntil: at(number - 24),
	unreadCount: 0,
	awaitsReply: false,
	origin: null,
	...changes,
});

const NO_STEPS: ClientDetail['steps'] = [];

/** What «Ventas» knows about someone, as the record beside the chat reads it. */
function client(
	key: string,
	name: string,
	status: string,
	order: Pick<ClientOrderView, 'orderNumber' | 'totalAmount' | 'amountPaid'> | null,
): ClientDetail {
	const balanceDue = order ? order.totalAmount - order.amountPaid : 0;
	const event = { eventType: 'xv', eventDate: '2027-03-14' };
	const payment = order ? { label: `Debe $${balanceDue}`, tone: 'warning' as const } : null;
	return {
		client: {
			key,
			name,
			folio: order ? null : 'L-0042',
			orderNumber: order?.orderNumber ?? null,
			phone: null,
			email: null,
			...event,
			lastActivityAt: at(1),
			status: { label: status, tone: 'neutral' },
			payment,
			action: order
				? {
						kind: 'register_payment',
						label: 'Registrar pago',
						href: `/dashboard/ventas?cliente=${key}&pago=order-1`,
					}
				: {
						kind: 'register_order',
						label: 'Registrar pedido',
						href: `/dashboard/ventas?cliente=${key}&pedido=nuevo`,
					},
			balanceDue,
		},
		customerId: order ? key : null,
		referralCredit: 0,
		steps: NO_STEPS,
		orders: order
			? [
					{
						id: 'order-1',
						packageName: 'Invitación Completa',
						...event,
						...order,
						balanceDue,
						orderStatus: 'confirmed',
						packageId: 'completa',
						saleSource: null,
						soldAt: at(40),
						isPastSale: false,
						invitationId: null,
						updatedAt: at(40),
						status: { label: status, tone: 'neutral' },
						payment,
						action: null,
					},
				]
			: [],
		folios: [],
		source: order ? 'instagram' : null,
		openLead: null,
		history: [],
	};
}

const message = (
	chatNumber: number,
	number: number,
	hoursAgo: number,
	changes: Partial<InboxMessage>,
): InboxMessage => ({
	id: uuid(chatNumber, number),
	isMine: false,
	sentAt: at(hoursAgo),
	storedAt: at(hoursAgo),
	text: null,
	media: null,
	quote: null,
	note: null,
	mapHref: null,
	delivery: null,
	failure: null,
	...changes,
});

const mine = (text: string, delivery: InboxMessage['delivery']) => ({
	isMine: true,
	text,
	delivery,
});

/** The inbox API with made-up chats, newest first, as the screen sees it. */
export function createInboxBackend() {
	const chats: InboxChat[] = [
		chat(1, 'Ana López', {
			lastMessageAt: at(0.5),
			preview: 'Audio',
			replyUntil: at(-23.5),
			unreadCount: 3,
			awaitsReply: true,
		}),
		chat(2, 'Luis Ortega', {
			lastMessageAt: at(22.55),
			preview: '¿Ese catálogo trae las de XV?',
			replyUntil: at(-1.25),
			clientKey: 'lead-luis',
			awaitsReply: true,
		}),
		chat(3, 'Sofía Martínez de la Garza y Villarreal', {
			lastMessageAt: at(50),
			preview: '¿Todavía tienen el precio de diciembre?',
			replyUntil: at(26),
			clientKey: 'customer-sofia',
		}),
	];
	const threads: Record<string, InboxMessage[]> = {
		[ANA]: [
			message(1, 4, 0.5, { media: 'audio' }),
			message(1, 3, 0.6, { media: 'photo', text: 'Este es el vestido' }),
			message(1, 2, 0.7, { text: '¿Me pueden dar informes?\nEs para el 14 de marzo.' }),
			message(1, 1, 24, mine('Hola, Ana. Con gusto le ayudamos.', 'read')),
		],
		[LUIS]: [
			message(2, 6, 22.55, {
				text: '¿Ese catálogo trae las de XV?',
				quote: {
					messageId: uuid(2, 4),
					isMine: true,
					text: 'Con gusto le mando el catálogo de demos',
				},
			}),
			message(2, 4, 22.6, mine('Con gusto le mando el catálogo de demos', 'delivered')),
			message(2, 3, 22.7, {
				...mine('Le comparto el enlace', 'failed'),
				failure: 'WhatsApp no pudo entregarlo a esta persona.',
			}),
			message(2, 5, 22.72, {
				note: 'Lista.pdf. Documento. El panel solo abre fotos, audios y videos.',
			}),
			message(2, 2, 22.75, { media: 'video' }),
			message(2, 1, 22.75, {
				note: 'Ubicación: Salón Las Palmas',
				mapHref: 'https://www.google.com/maps?q=28.6,-106.1',
			}),
		],
		[SOFIA]: Array.from({ length: 30 }, (_, index) =>
			message(3, 30 - index, 50 + index, { text: `Mensaje ${30 - index}` }),
		),
	};
	const clients: Record<string, ClientDetail | undefined> = {
		'lead-luis': client('lead-luis', 'Luis Ortega', 'Prospecto', null),
		'customer-sofia': client('customer-sofia', 'Sofía Martínez', 'En diseño', {
			orderNumber: 'P-0007',
			totalAmount: 999,
			amountPaid: 400,
		}),
	};
	/** The ad that brought each person, which only an open chat says. */
	const origins: Record<string, InboxChat['origin'] | undefined> = {
		[ANA]: {
			kind: 'ad',
			title: 'XV años: invitación con pase QR',
			href: 'https://fb.me/anuncio-xv',
		},
	};
	const backend = {
		chats,
		threads,
		clients,
		/** Every request, in order: `POST reply`, `GET chats`. */
		calls: [] as string[],
		replies: [] as InboxReplyInput[],
		/** Answers the next replies instead of sending them; a number is an HTTP failure. */
		replyWith: [] as Array<InboxReplyResult | number>,
		/** Requests that fail with a status, by name. */
		failing: {} as Record<string, number | undefined>,

		receive(chatId: string, text: string, sentAt = INBOX_NOW) {
			const list = (threads[chatId] ??= []);
			const target = chats.find(({ id }) => id === chatId);
			const next = message(Number(chatId.slice(0, 8)), list.length + 1, 0, { text });
			list.unshift({ ...next, sentAt, storedAt: sentAt });
			if (target)
				Object.assign(target, {
					lastMessageAt: sentAt,
					preview: text,
					unreadCount: target.unreadCount + 1,
					awaitsReply: true,
					replyUntil: new Date(Date.parse(sentAt) + 24 * HOUR_MS).toISOString(),
				});
			chats.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
		},

		handle(method: string, url: string, body?: unknown): { status: number; json: unknown } {
			const { pathname, searchParams } = new URL(url, 'http://localhost');
			const name = pathname.split('/').at(-1) ?? '';
			backend.calls.push(`${method} ${name}`);
			const ok = (data: unknown) => ({ status: 200, json: { success: true, data } });
			const fail = (status: number, text = 'Falla simulada.') => ({
				status,
				json: { success: false, error: { code: 'error', message: text } },
			});
			const status = backend.failing[name];
			if (status) return fail(status);
			const input = (body ?? {}) as { chatId?: string };
			const target = chats.find(
				({ id }) => id === (searchParams.get('chat') ?? input.chatId),
			);
			if (name === 'clients') {
				const detail = clients[searchParams.get('cliente') ?? ''];
				return detail ? ok(detail) : fail(404, 'Este cliente no existe.');
			}
			if (name === 'chats') {
				const now = Date.parse(INBOX_NOW);
				const filter = parseChatFilter(searchParams.get('filtro'));
				const keeps = (item: InboxChat) =>
					filter === 'todos' ||
					(filter === 'por-vencer' ? isReplyDueSoon(item, now) : item.awaitsReply);
				const search = searchParams.get('buscar')?.toLowerCase() ?? '';
				const digits = search.replace(/\D/g, '');
				const items = chats.filter(
					(item) =>
						keeps(item) &&
						(item.name.toLowerCase().includes(search) ||
							(digits.length >= 3 &&
								item.phone?.replace(/\D/g, '').includes(digits))),
				);
				const counts = {
					'sin-contestar': chats.filter(({ awaitsReply }) => awaitsReply).length,
					'por-vencer': chats.filter((item) => isReplyDueSoon(item, now)).length,
				};
				return ok({ items, nextCursor: null, counts });
			}
			if (name === 'unread')
				return ok({ unread: chats.reduce((sum, item) => sum + item.unreadCount, 0) });
			if (name === 'media')
				return fail(503, 'Falta crear el almacén privado de fotos, audios y videos.');
			if (!target) return fail(404, 'Este chat ya no existe.');
			if (name === 'thread') {
				const start = Number(searchParams.get('desde') ?? 0);
				const items = threads[target.id].slice(start, start + PAGE_SIZE);
				const next = start + PAGE_SIZE;
				return ok({
					chat: { ...target, preview: null, origin: origins[target.id] ?? null },
					items,
					nextCursor: next < threads[target.id].length ? String(next) : null,
				});
			}
			if (name === 'read') {
				target.unreadCount = 0;
				return ok({ unreadCount: 0 });
			}
			if (name === 'client') {
				target.clientKey = `lead-${target.id}`;
				clients[target.clientKey] = client(
					target.clientKey,
					target.name,
					'Prospecto',
					null,
				);
				return ok({ clientKey: target.clientKey });
			}
			const reply = body as InboxReplyInput;
			backend.replies.push(reply);
			const planned = backend.replyWith.shift();
			if (typeof planned === 'number') return fail(planned);
			if (planned) return ok(planned);
			threads[target.id].unshift({
				...message(9, backend.replies.length, 0, mine(reply.text, 'sent')),
			});
			target.preview = `Usted: ${reply.text}`;
			target.awaitsReply = false;
			return ok({ outcome: 'sent' });
		},
	};
	return backend;
}

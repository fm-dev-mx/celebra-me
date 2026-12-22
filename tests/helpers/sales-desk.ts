/**
 * The sales endpoints over rows in memory, for the tests of the single sales screen. The list and
 * the client come from the real directory rules, so an order saved here is seen as in the panel.
 */
import type { QuickSalePayload } from '../../src/components/dashboard/sales/quick-sale-form';
import {
	buildClientDirectory,
	findClient,
	listClients,
	toClientDetail,
	type DirectoryLead,
	type DirectoryOrder,
	type DirectoryRows,
} from '../../src/lib/commercial/client-directory';
import { parseClientFilter } from '../../src/lib/commercial/client-view';
import { findQuickSalePackage } from '../../src/lib/commercial/quick-sale/sale-sources';

export const DESK_NOW = new Date('2026-12-21T19:00:00.000Z');

export interface DeskFailure {
	status: number;
	code: string;
	message: string;
	details?: unknown;
}
export type DeskAnswer = { data: unknown } | { error: DeskFailure };

interface PaymentBody {
	action: 'payment';
	amount: number;
	paidAt: string;
	idempotencyKey: string;
}

function deskLead(overrides: Partial<DirectoryLead> = {}): DirectoryLead {
	return {
		id: 'gaby',
		leadCode: 'CM-AB12CD',
		customerId: null,
		name: 'Gabriela Luna',
		email: null,
		phone: '6681234567',
		phoneE164: null,
		eventType: 'boda',
		eventDate: '2027-04-10',
		channel: 'whatsapp',
		source: 'facebook',
		stage: 'new',
		lostReason: null,
		isPastSale: false,
		createdAt: '2026-12-20T18:00:00.000Z',
		stageChangedAt: null,
		qualifiedAt: null,
		lostAt: null,
		...overrides,
	};
}

const orderRow = (overrides: Partial<DirectoryOrder>): DirectoryOrder => ({
	id: 'order-1',
	orderNumber: 'CMO-20261201-AAAA',
	customerId: 'mariana',
	leadId: null,
	status: 'deposit_paid',
	eventType: 'boda',
	eventDate: '2027-02-20',
	packageName: 'Invitación Completa',
	totalAmount: 1600,
	amountPaid: 600,
	isCourtesy: false,
	isPastSale: false,
	createdAt: '2026-12-01T18:00:00.000Z',
	soldAt: null,
	cancelledAt: null,
	dataRequestStatus: null,
	dataSubmittedAt: null,
	invitationId: null,
	invitationStatus: null,
	invitationPaid: null,
	...overrides,
});

export class SalesDesk {
	/** A prospect without an order, and a client who owes $1,000 of a published invitation. */
	rows: DirectoryRows = {
		leads: [deskLead()],
		customers: [
			{
				id: 'mariana',
				name: 'Mariana Torres',
				email: 'mariana@example.com',
				phoneE164: '+526687654321',
				createdFromLeadId: null,
				createdAt: '2026-12-01T18:00:00.000Z',
			},
		],
		orders: [
			orderRow({
				dataRequestStatus: 'submitted',
				dataSubmittedAt: '2026-12-05T18:00:00.000Z',
				invitationId: 'invitation-1',
				invitationStatus: 'published',
				invitationPaid: false,
			}),
		],
	};
	/** Every sale and payment that reached the server, in order. */
	sales: QuickSalePayload[] = [];
	payments: PaymentBody[] = [];
	/** Answers the next sale or payment with this, without saving it. */
	refuseNext: DeskFailure | null = null;
	private readonly saved = new Map<string, unknown>();

	get(url: string): DeskAnswer {
		const { pathname, searchParams } = new URL(url, 'https://panel.test');
		if (pathname.endsWith('/detail'))
			return {
				data: {
					payments: [
						{
							id: 'p',
							kind: 'deposit',
							amount: 600,
							paidAt: '2026-12-01T18:00:00.000Z',
						},
					],
				},
			};
		if (pathname.endsWith('/quick-sales')) return this.saleData(searchParams);
		const entries = buildClientDirectory(this.rows, DESK_NOW);
		const reference = searchParams.get('cliente');
		if (reference) {
			const entry = findClient(entries, reference);
			return entry ? { data: toClientDetail(entry) } : this.notFound();
		}
		const list = listClients(entries, {
			filter: parseClientFilter(searchParams.get('filtro')),
			query: searchParams.get('q') ?? '',
			offset: Number(searchParams.get('offset')),
			now: DESK_NOW,
		});
		return { data: { ...list, currentPrice: 999 } };
	}

	post(url: string, body: unknown): DeskAnswer {
		const orderId = /quick-sales\/([^/?]+)$/.exec(url)?.[1];
		if (orderId) this.payments.push(body as PaymentBody);
		else this.sales.push(body as QuickSalePayload);
		const refusal = this.refuseNext;
		this.refuseNext = null;
		if (refusal) return { error: refusal };
		const { idempotencyKey } = body as { idempotencyKey: string };
		const earlier = this.saved.get(idempotencyKey);
		if (earlier) return { data: { ...earlier, replayed: true } };
		const answer = orderId
			? this.pay(orderId, body as PaymentBody)
			: this.sell(body as QuickSalePayload);
		if ('data' in answer) this.saved.set(idempotencyKey, answer.data);
		return answer;
	}

	private notFound(): DeskAnswer {
		return { error: { status: 404, code: 'not_found', message: 'No se encontró.' } };
	}

	private saleData(params: URLSearchParams): DeskAnswer {
		if (params.get('view') === 'invitations')
			return {
				data: [
					{
						id: 'invitation-2',
						title: 'XV de Renata',
						slug: 'renata',
						eventType: 'xv',
						clientName: 'Renata Solís',
						clientEmail: null,
						clientWhatsapp: null,
						order: null,
					},
				],
			};
		const folio = params.get('folio');
		const lead = this.rows.leads.find(({ leadCode }) => leadCode === folio);
		const sold = this.rows.orders.find(({ leadId }) => lead && leadId === lead.id);
		if (!lead || sold)
			return {
				error: {
					status: sold ? 409 : 404,
					code: 'lead_code_rejected',
					message: sold
						? `El folio ${folio} ya tiene el pedido ${sold.orderNumber}.`
						: `No existe una ficha con el folio ${folio}.`,
				},
			};
		return {
			data: {
				leadCode: lead.leadCode,
				name: lead.name,
				origin: 'Llegó por facebook / paid',
				saleSource: 'meta_whatsapp',
				createdAt: lead.createdAt,
			},
		};
	}

	private sell(sale: QuickSalePayload): DeskAnswer {
		const number = this.rows.orders.length + 1;
		const lead = this.rows.leads.find(({ leadCode }) => leadCode === sale.leadCode);
		const customerId = sale.customerId ?? lead?.customerId ?? `customer-${number}`;
		if (!this.rows.customers.some(({ id }) => id === customerId))
			this.rows.customers.push({
				id: customerId,
				name: sale.customerName,
				email: sale.customerEmail ?? null,
				phoneE164: sale.customerPhone
					? `+52${sale.customerPhone.replace(/\D/g, '').slice(-10)}`
					: null,
				createdFromLeadId: lead?.id ?? null,
				createdAt: DESK_NOW.toISOString(),
			});
		if (lead) Object.assign(lead, { customerId, stage: 'order_confirmed' });
		const order = orderRow({
			id: `order-${number}`,
			orderNumber: `CMO-20261221-000${number}`,
			customerId,
			leadId: lead?.id ?? null,
			eventType: sale.eventType,
			packageName: findQuickSalePackage(sale.packageId)?.name ?? null,
			totalAmount: sale.chargedAmount,
			amountPaid: 0,
			status: 'confirmed',
			createdAt: DESK_NOW.toISOString(),
		});
		this.rows.orders.push(order);
		this.credit(order, sale.amountPaid);
		return { data: { orderId: order.id, orderNumber: order.orderNumber } };
	}

	private pay(orderId: string, { amount }: PaymentBody): DeskAnswer {
		const order = this.rows.orders.find(({ id }) => id === orderId);
		if (!order) return this.notFound();
		this.credit(order, amount);
		return { data: {} };
	}

	private credit(order: DirectoryOrder, amount: number) {
		if (!amount) return;
		order.amountPaid += amount;
		order.status = order.amountPaid >= order.totalAmount ? 'paid' : 'deposit_paid';
	}
}

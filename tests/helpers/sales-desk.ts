/**
 * The sales endpoints over rows in memory, for the tests of the single sales screen. The list and
 * the client come from the real directory rules, so an order saved here is seen as in the panel.
 */
import type { InvitationDataInboxItem } from '../../src/components/dashboard/commercial/InvitationDataInbox';
import type {
	QuickSaleAction,
	QuickSaleEdit,
} from '../../src/components/dashboard/sales/quick-sale-api';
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
import type { LeadReferral } from '../../src/lib/commercial/quick-sale/sale-lead';
import { parseClientFilter } from '../../src/lib/commercial/client-view';
import type { LeadStageUpdateInput } from '../../src/lib/commercial/lead-record';
import type { LeadRecord } from '../../src/lib/commercial/lead-record.service';
import type { QuoteReminderItem } from '../../src/lib/commercial/quote-reminders';
import { findQuickSalePackage } from '../../src/lib/commercial/quick-sale/sale-sources';
import { buildSalesSummary } from '../../src/lib/commercial/quick-sale/sales-summary';

export const DESK_NOW = new Date('2026-12-21T19:00:00.000Z');

export interface DeskFailure {
	status: number;
	code: string;
	message: string;
	details?: unknown;
}
export type DeskAnswer = { data: unknown } | { error: DeskFailure };

type PaymentBody = Extract<QuickSaleAction, { action: 'payment' }>;
type OrderChange = Exclude<QuickSaleAction, PaymentBody>;

const SALE_CHANGED: DeskAnswer = {
	error: { status: 409, code: 'sale_changed', message: 'La venta cambió.' },
};

/** Mariana's, for a client recommended by them. */
export const REFERRAL_CODE = 'MARIANA24';
export const OTHER_REFERRAL_CODE = 'BETO24';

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
	packageId: 'complete',
	saleSource: 'referral',
	cancelReason: null,
	refundedAmount: 0,
	updatedAt: '2026-12-05T18:00:00.000Z',
	...overrides,
});

export class SalesDesk {
	/** Who shared the link the prospects came from. */
	referral: LeadReferral | null = null;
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
	/** The other changes to an order, in order: confirmations, edits, prices, cancellations. */
	changes: ({ orderId: string } & Record<string, unknown>)[] = [];
	/** Forms the clients sent and nobody has looked at. */
	inbox: InvitationDataInboxItem[] = [];
	reminders: QuoteReminderItem[] = [];
	/** Answers the next save with this, without saving it. */
	refuseNext: DeskFailure | null = null;
	private readonly saved = new Map<string, unknown>();

	get(url: string): DeskAnswer {
		const { pathname, searchParams } = new URL(url, 'https://panel.test');
		const resource = pathname.split('/commercial/')[1] ?? '';
		if (/^orders\/[^/]+\/invitation-data$/.test(resource)) return { data: null };
		if (resource.endsWith('/detail'))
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
		switch (resource) {
			case 'quick-sales':
				return this.saleData(searchParams);
			case 'orders':
				return { data: { items: this.upcoming(), nextOffset: null } };
			case 'invitation-data':
				return { data: this.inbox };
			case 'quote-reminders':
				return { data: this.reminders };
			case 'lead-ad-codes':
				return { data: [] };
			case 'lead-records':
				return { data: this.records(searchParams.get('q')) };
			case 'customers':
				return { data: { referralCode: REFERRAL_CODE, referralCreditMxn: 200 } };
			case 'clients':
				return this.clients(searchParams);
			default:
				return this.notFound();
		}
	}

	private clients(searchParams: URLSearchParams): DeskAnswer {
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
		const { action, idempotencyKey } = body as { action?: string; idempotencyKey: string };
		if (orderId && action !== 'payment') return this.change(orderId, body as OrderChange);
		if (orderId) this.payments.push(body as PaymentBody);
		else if (url.endsWith('/quick-sales')) this.sales.push(body as QuickSalePayload);
		else return this.notFound();
		const refusal = this.takeRefusal();
		if (refusal) return refusal;
		const earlier = this.saved.get(idempotencyKey);
		if (earlier) return { data: { ...earlier, replayed: true } };
		const answer = orderId
			? this.pay(orderId, body as PaymentBody)
			: this.sell(body as QuickSalePayload);
		if ('data' in answer) this.saved.set(idempotencyKey, answer.data);
		return answer;
	}

	patch(url: string, body: unknown): DeskAnswer {
		if (url.endsWith('/lead-records')) {
			const { leadId, stage, lostReason } = body as LeadStageUpdateInput & { leadId: string };
			const lead = this.rows.leads.find(({ id }) => id === leadId);
			if (!lead) return this.notFound();
			const now = DESK_NOW.toISOString();
			Object.assign(lead, {
				stage,
				lostReason: lostReason ?? null,
				lostAt: stage === 'lost' ? now : null,
				stageChangedAt: now,
			});
			return { data: this.records(lead.leadCode)[0] };
		}
		const orderId = /quick-sales\/([^/?]+)$/.exec(url)?.[1];
		return orderId
			? this.change(orderId, { action: 'edit', ...(body as QuickSaleEdit) })
			: this.notFound();
	}

	/** Another tab saves something in this order. */
	touch(orderId: string, fields: Partial<DirectoryOrder> = {}) {
		const order = this.rows.orders.find(({ id }) => id === orderId)!;
		const updatedAt = new Date(Date.parse(order.updatedAt) + 60_000).toISOString();
		Object.assign(order, fields, { updatedAt });
	}

	private takeRefusal(): DeskAnswer | null {
		const refusal = this.refuseNext;
		this.refuseNext = null;
		return refusal && { error: refusal };
	}

	private change(
		orderId: string,
		body: OrderChange | ({ action: 'edit' } & QuickSaleEdit),
	): DeskAnswer {
		this.changes.push({ orderId, ...body });
		const refusal = this.takeRefusal();
		if (refusal) return refusal;
		const order = this.rows.orders.find(({ id }) => id === orderId);
		if (!order) return this.notFound();
		if (
			'expectedUpdatedAt' in body &&
			body.expectedUpdatedAt &&
			body.expectedUpdatedAt !== order.updatedAt
		)
			return SALE_CHANGED;
		switch (body.action) {
			case 'confirm':
				this.touch(orderId, { status: 'confirmed' });
				break;
			case 'correct-price':
				this.touch(orderId, {
					totalAmount: body.newTotal,
					isCourtesy: body.courtesy,
					amountPaid: Math.min(order.amountPaid, body.newTotal),
				});
				break;
			case 'cancel':
				this.touch(orderId, {
					status: 'cancelled',
					cancelReason: body.reason,
					refundedAmount: body.refundedAmount,
					cancelledAt: DESK_NOW.toISOString(),
				});
				break;
			case 'mark-test':
				this.rows.orders = this.rows.orders.filter(({ id }) => id !== orderId);
				break;
			case 'edit': {
				const { chargedAmount, customerName, eventType, eventDate } = body;
				const customer = this.rows.customers.find(({ id }) => id === order.customerId);
				if (customer && customerName) customer.name = customerName;
				this.touch(orderId, {
					...(chargedAmount !== undefined && { totalAmount: chargedAmount }),
					...(eventType && { eventType }),
					...(eventDate !== undefined && { eventDate }),
				});
			}
		}
		return { data: {} };
	}

	private upcoming() {
		return this.rows.orders.map((order) => ({
			id: order.id,
			orderNumber: order.orderNumber,
			totalAmount: order.totalAmount,
			amountPaid: order.amountPaid,
			eventDate: order.eventDate,
			stage: 'deposit',
		}));
	}

	private records(folio: string | null): LeadRecord[] {
		return this.rows.leads
			.filter(({ leadCode }) => leadCode === folio)
			.map((lead) => ({
				id: lead.id,
				leadCode: lead.leadCode,
				createdAt: lead.createdAt,
				channel: lead.channel ?? 'whatsapp',
				route: 'landing',
				name: lead.name,
				phone: lead.phone,
				eventType: lead.eventType,
				eventDate: lead.eventDate,
				campaign: 'xv-diciembre',
				ad: null,
				adCode: 'A07',
				source: lead.source,
				medium: 'paid',
				fbc: null,
				fbp: null,
				fbclid: 'click-1',
				ttclid: null,
				ctwaClid: null,
				stage: lead.stage,
				lostReason: lead.lostReason,
				packageValue: 1899,
				stageChangedAt: lead.stageChangedAt,
				stageDates: {},
			}));
	}

	private notFound(): DeskAnswer {
		return { error: { status: 404, code: 'not_found', message: 'No se encontró.' } };
	}

	private saleData(params: URLSearchParams): DeskAnswer {
		if (params.get('view') === 'recent')
			return { data: { sales: [], summary: buildSalesSummary([]) } };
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
					{
						id: 'invitation-1',
						title: 'Boda de Mariana',
						slug: 'mariana',
						eventType: 'boda',
						clientName: 'Mariana Torres',
						clientEmail: null,
						clientWhatsapp: null,
						order: { id: 'order-1', orderNumber: 'CMO-20261201-AAAA' },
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
				referral: this.referral,
				createdAt: lead.createdAt,
			},
		};
	}

	private sell(sale: QuickSalePayload): DeskAnswer {
		if (sale.referralCode && ![REFERRAL_CODE, OTHER_REFERRAL_CODE].includes(sale.referralCode))
			return {
				error: {
					status: 400,
					code: 'referral_code_not_found',
					message: 'Ningún cliente tiene ese código de recomendación.',
				},
			};
		const status = sale.isQuote ? 'quoted' : sale.cancelReason ? 'cancelled' : 'confirmed';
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
			totalAmount: sale.chargedAmount * (sale.referralCode ? 0.9 : 1),
			amountPaid: 0,
			status,
			eventDate: sale.eventDate ?? null,
			isPastSale: sale.isRetroactive,
			soldAt: sale.isQuote ? null : `${sale.soldAt}T12:00:00.000Z`,
			cancelReason: sale.cancelReason ?? null,
			cancelledAt: sale.cancelReason ? DESK_NOW.toISOString() : null,
			createdAt: DESK_NOW.toISOString(),
		});
		this.rows.orders.push(order);
		this.credit(order, sale.amountPaid);
		return { data: { orderId: order.id, orderNumber: order.orderNumber } };
	}

	private pay(orderId: string, { amount, expectedUpdatedAt }: PaymentBody): DeskAnswer {
		const order = this.rows.orders.find(({ id }) => id === orderId);
		if (!order) return this.notFound();
		if (expectedUpdatedAt && expectedUpdatedAt !== order.updatedAt) return SALE_CHANGED;
		this.credit(order, amount);
		return { data: {} };
	}

	private credit(order: DirectoryOrder, amount: number) {
		if (!amount) return;
		const amountPaid = order.amountPaid + amount;
		this.touch(order.id, {
			amountPaid,
			status: amountPaid >= order.totalAmount ? 'paid' : 'deposit_paid',
		});
	}
}

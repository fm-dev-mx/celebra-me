import {
	planLeadCard,
	type LeadCardOrder,
	type LeadCardState,
} from '@/lib/commercial/lead-card-sync';
import type { LeadStage } from '@/lib/commercial/lead-record';

const card = (stage: LeadStage, packageValue: number | null = null): LeadCardState => ({
	stage,
	packageValue,
});

function order(overrides: Partial<LeadCardOrder> = {}): LeadCardOrder {
	return {
		status: 'confirmed',
		totalAmount: 999,
		amountPaid: 0,
		isCourtesy: false,
		wasConfirmed: true,
		invitationPublished: false,
		hasOtherLiveSale: false,
		...overrides,
	};
}

const confirmed = { stage: 'order_confirmed', packageValue: 999 };
const delivered = { stage: 'paid_delivered', packageValue: 999 };
const paidAndPublished = order({ status: 'paid', amountPaid: 999, invitationPublished: true });

describe('planLeadCard', () => {
	it.each(['new', 'qualified'] as const)('confirms a card in «%s» with its value', (stage) => {
		expect(planLeadCard(card(stage), order())).toEqual([confirmed]);
	});

	it('passes through the confirmed stage on the way to delivered', () => {
		expect(planLeadCard(card('new'), paidAndPublished)).toEqual([confirmed, delivered]);
		expect(planLeadCard(card('order_confirmed', 999), paidAndPublished)).toEqual([delivered]);
	});

	it.each([
		['paid without a published invitation', order({ status: 'paid', amountPaid: 999 })],
		[
			'published with a balance due',
			order({ status: 'deposit_paid', invitationPublished: true }),
		],
	])('does not deliver an order %s', (_label, value) => {
		expect(planLeadCard(card('order_confirmed', 999), value)).toEqual([]);
	});

	it('delivers a published courtesy without a payment', () => {
		const courtesy = order({ totalAmount: 0, isCourtesy: true, invitationPublished: true });
		expect(planLeadCard(card('order_confirmed', 0), courtesy)).toEqual([
			{ stage: 'paid_delivered', packageValue: 0 },
		]);
	});

	it('keeps a more advanced stage set by hand', () => {
		expect(planLeadCard(card('paid_delivered', 999), order())).toEqual([]);
	});

	it.each(['draft', 'quote_sent'])('moves nothing for an order in «%s»', (status) => {
		expect(planLeadCard(card('new'), order({ status, wasConfirmed: false }))).toEqual([]);
	});

	it.each(['lost', 'order_cancelled'] as const)('reopens «%s» only on a new sale', (stage) => {
		expect(planLeadCard(card(stage), order())).toEqual([]);
		expect(planLeadCard(card(stage), order(), { reopen: true })).toEqual([confirmed]);
	});

	describe('package value', () => {
		it('fills an empty value without changing the stage', () => {
			expect(planLeadCard(card('order_confirmed'), order())).toEqual([confirmed]);
		});

		it('replaces a value set earlier only when the price changed', () => {
			const current = card('order_confirmed', 1500);
			expect(planLeadCard(current, order())).toEqual([]);
			expect(planLeadCard(current, order(), { refreshValue: true })).toEqual([confirmed]);
		});

		it('writes no value for a past sale of unknown price', () => {
			expect(planLeadCard(card('new'), order({ totalAmount: 0 }))).toEqual([
				{ stage: 'order_confirmed' },
			]);
		});
	});

	describe('cancellation', () => {
		const cancelled = order({ status: 'cancelled' });

		it.each(['new', 'order_confirmed', 'paid_delivered'] as const)(
			'cancels a card in «%s»',
			(stage) => {
				expect(planLeadCard(card(stage), cancelled)).toEqual([
					{ stage: 'order_cancelled' },
				]);
			},
		);

		it.each([
			[
				'another sale of the card still counts',
				card('order_confirmed'),
				{ hasOtherLiveSale: true },
			],
			['it was only a quote', card('qualified'), { wasConfirmed: false }],
			['the card is lost', card('lost'), {}],
			['the card is cancelled already', card('order_cancelled'), {}],
		])('moves nothing when %s', (_label, current, change) => {
			expect(planLeadCard(current, { ...cancelled, ...change })).toEqual([]);
		});
	});
});

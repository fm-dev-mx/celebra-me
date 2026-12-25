import { daysUntil, pendingOf, type FollowUpOrder } from '@/lib/commercial/order-follow-up';

const TODAY = '2026-11-11';
const order = (overrides: Partial<FollowUpOrder>): FollowUpOrder => ({
	id: 'o1',
	orderNumber: 'CM-1',
	totalAmount: 1000,
	amountPaid: 0,
	eventDate: null,
	stage: 'quoted',
	...overrides,
});

describe('order follow-up helpers', () => {
	it('lists what is still open on an order based on facts, not only the furthest stage', () => {
		expect(pendingOf(order({ stage: 'deposit', amountPaid: 400 }))).toEqual([
			'data',
			'design',
			'balance',
		]);
		expect(
			pendingOf(order({ stage: 'data_received', amountPaid: 1000, dataReceived: true })),
		).toEqual(['design']);
		expect(
			pendingOf(
				order({
					stage: 'published',
					amountPaid: 1000,
					dataReceived: true,
					published: true,
				}),
			),
		).toEqual([]);
		expect(
			pendingOf(
				order({ stage: 'published', amountPaid: 0, dataReceived: true, published: true }),
			),
		).toEqual(['balance']);
		expect(
			pendingOf(
				order({
					stage: 'settled',
					amountPaid: 1000,
					dataReceived: false,
					published: false,
				}),
			),
		).toEqual(['data', 'design']);
		expect(
			pendingOf(
				order({ stage: 'settled', amountPaid: 1000, dataReceived: true, published: false }),
			),
		).toEqual(['design']);
		expect(
			pendingOf(
				order({ stage: 'settled', amountPaid: 1000, dataReceived: true, published: true }),
			),
		).toEqual([]);
		expect(pendingOf(order({ stage: null }))).toEqual([]);
	});

	it('counts whole days to the event', () => {
		expect(daysUntil('2026-11-18', TODAY)).toBe(7);
		expect(daysUntil('2026-11-10', TODAY)).toBe(-1);
	});
});

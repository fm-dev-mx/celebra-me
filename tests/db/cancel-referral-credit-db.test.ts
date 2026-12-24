import { resolveDbUrl } from '../../scripts/db/db-target-config.ts';
import { runCommand } from '../../scripts/db/db-workflow-lib.ts';

/**
 * Cancelling a sale takes back the referral credit it gave. Executed only by the disposable DB
 * harness (`pnpm test:db:rsvp-contracts`); excluded from the no-DB Jest suite. Each case runs in
 * one transaction that is rolled back.
 */
const dbUrl = resolveDbUrl('disposable-test');
const harnessEnabled = process.env.CELEBRA_RSVP_DB_CONTRACTS === '1';

const REFERRER_ID = '00000000-0000-4000-8000-0000000c2056';
const BUYER_ID = '00000000-0000-4000-8000-0000000b2056';
const ORDER_ID = '00000000-0000-4000-8000-0000000a2056';

const cancelOrder = `select public.cancel_commercial_sales_order('${ORDER_ID}', null, 'Ya no', 0);`;

/** Balance of the referrer after each cancellation of an order that awarded `awarded`. */
function balancesAfterCancelling(balance: number, awarded: number, times: number): number[] {
	const readBalance = `select referral_credit_mxn::int from public.customers where id = '${REFERRER_ID}';`;
	const sql = [
		'begin;',
		`insert into public.customers (id, display_name, referral_credit_mxn)
			values ('${REFERRER_ID}', 'Referrer', ${balance}), ('${BUYER_ID}', 'Buyer', 0);`,
		`insert into public.sales_orders (id, order_number, customer_id, event_type, total_amount,
			referred_by_customer_id, referrer_credit_awarded)
			values ('${ORDER_ID}', 'T-2056', '${BUYER_ID}', 'xv', 1000, '${REFERRER_ID}', ${awarded});`,
		...Array.from({ length: times }, () => `${cancelOrder}\n${readBalance}`),
		'rollback;',
	].join('\n');
	const res = runCommand(
		'psql',
		['--set', 'ON_ERROR_STOP=1', '--quiet', '--tuples-only', '--no-align', '--dbname', dbUrl],
		{ input: sql, redact: [dbUrl], throwOnError: false },
	);
	expect(res.status).toBe(0);
	// Each cancellation prints its JSON result and then the balance.
	return res.stdout
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /^\d+$/.test(line))
		.map(Number);
}

describe('cancelling a sale and the referral credit it gave (PostgreSQL)', () => {
	if (!harnessEnabled) {
		it('must run through the disposable RSVP DB contract harness', () => {
			throw new Error('Requires CELEBRA_RSVP_DB_CONTRACTS=1 (pnpm test:db:rsvp-contracts).');
		});
		return;
	}

	it('takes the awarded credit back once, however often it is cancelled', () => {
		expect(balancesAfterCancelling(500, 200, 2)).toEqual([300, 300]);
	});

	it('stops at zero when the referrer already spent part or all of it', () => {
		expect(balancesAfterCancelling(50, 200, 1)).toEqual([0]);
		expect(balancesAfterCancelling(0, 200, 1)).toEqual([0]);
	});

	it('leaves the balance alone when the order gave nothing', () => {
		expect(balancesAfterCancelling(500, 0, 1)).toEqual([500]);
	});
});

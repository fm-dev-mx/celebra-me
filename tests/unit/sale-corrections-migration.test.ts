import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const migration = readFileSync(
	resolve('supabase/migrations/20261201120000_sale_corrections.sql'),
	'utf8',
).replace(/\r\n/g, '\n');

function definition(name: string): string {
	const match = migration.match(
		new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\$\\$;`),
	);
	if (!match) throw new Error(`${name} definition is missing.`);
	return match[0];
}

describe('sale corrections migration (SQL contract, without database execution)', () => {
	it('runs in one transaction and drops nothing', () => {
		expect(migration).toMatch(/^[\s\S]*?\nbegin;\n/);
		expect(migration.trimEnd().endsWith('commit;')).toBe(true);
		expect(migration).not.toMatch(/drop (table|column|function)/i);
	});

	it('adds the courtesy flag with a default, so existing sales keep their meaning', () => {
		expect(migration).toMatch(
			/add column if not exists is_courtesy boolean not null default false/,
		);
		expect(migration).not.toMatch(/update public\.sales_orders\s+set is_courtesy/);
	});

	it('keeps the audit table closed to every client role', () => {
		expect(migration).toMatch(
			/revoke all on table public\.sales_order_corrections from public, anon, authenticated, service_role;/,
		);
		expect(migration).toMatch(
			/alter table public\.sales_order_corrections force row level security;/,
		);
	});

	it.each([
		['correct_commercial_sales_order_price', 'uuid, uuid, numeric, numeric, text, boolean'],
		['rename_commercial_sales_order_customer', 'uuid, uuid, text'],
	])('runs %s only for the service role', (name, args) => {
		const fn = definition(name);
		expect(fn).toMatch(/security definer\s+set search_path = 'public'/);
		const signature = `public.${name}(${args})`;
		expect(migration).toContain(
			`revoke all on function ${signature}\n  from public, anon, authenticated;`,
		);
		expect(migration).toContain(`grant execute on function ${signature}\n  to service_role;`);
	});

	it('only lowers the price, never on a cancelled sale, and audits every change', () => {
		const fn = definition('correct_commercial_sales_order_price');
		expect(fn).toMatch(/if v_total > v_order\.total_amount then/);
		expect(fn).toMatch(/v_order\.status in \('cancelled', 'lost'\)/);
		expect(fn).toMatch(/for update;/);
		expect(fn).toMatch(/insert into public\.sales_order_corrections/);
	});

	it('keeps the payment ledger equal to what the order holds', () => {
		const fn = definition('correct_commercial_sales_order_price');
		expect(fn).toMatch(/v_new_paid := least\(v_order\.amount_paid, v_total\);/);
		expect(fn).toMatch(/order by paid_at desc, created_at desc/);
		expect(fn).toMatch(/amount_paid = v_new_paid/);
	});

	it('skips pending Meta events for a courtesy and revalues them otherwise', () => {
		const fn = definition('correct_commercial_sales_order_price');
		expect(fn).toMatch(/last_error_code = 'ORDER_COURTESY'/);
		expect(fn).toMatch(/set value = v_total/);
	});

	it('records the old client name when it changes', () => {
		const fn = definition('rename_commercial_sales_order_customer');
		expect(fn).toMatch(/'customer_name'/);
		expect(fn).toMatch(/jsonb_build_object\('displayName', v_old\)/);
		expect(fn).toMatch(/'idempotent', true/);
	});
});

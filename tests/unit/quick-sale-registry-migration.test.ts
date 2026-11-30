import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SALE_SOURCES } from '@/lib/commercial/quick-sale/sale-sources';

const migration = readFileSync(
	resolve('supabase/migrations/20261129120000_quick_sale_registry.sql'),
	'utf8',
).replace(/\r\n/g, '\n');

function cancelFunction(): string {
	const match = migration.match(
		/create or replace function public\.cancel_commercial_sales_order\([\s\S]*?\$\$;/,
	);
	if (!match) throw new Error('cancel_commercial_sales_order definition is missing.');
	return match[0];
}

describe('quick sale registry migration (SQL contract, without database execution)', () => {
	it('runs in one transaction', () => {
		expect(migration).toMatch(/^[\s\S]*?\nbegin;\n/);
		expect(migration.trimEnd().endsWith('commit;')).toBe(true);
	});

	it('only adds nullable or defaulted columns, so existing orders keep their meaning', () => {
		expect(migration).toMatch(/add column if not exists sale_source text null/);
		expect(migration).toMatch(/add column if not exists cancelled_at timestamptz null/);
		expect(migration).toMatch(/add column if not exists cancelled_by uuid null/);
		expect(migration).toMatch(/add column if not exists cancel_reason text null/);
		expect(migration).toMatch(
			/add column if not exists refunded_amount numeric\(12, 2\) not null default 0\s+check \(refunded_amount >= 0\)/,
		);
		expect(migration).not.toMatch(/\bupdate public\.sales_orders\s+set sale_source/);
		expect(migration).not.toMatch(/drop (table|column)/i);
	});

	it('accepts exactly the sale sources the dashboard offers', () => {
		const check = migration.match(/check \(sale_source in \(([^)]*)\)\)/);
		expect(check).not.toBeNull();
		const values = [...(check?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
		expect(values).toEqual([...SALE_SOURCES]);
	});

	it('keeps the cancel function service-role only', () => {
		expect(cancelFunction()).toContain('security definer');
		expect(cancelFunction()).toContain("set search_path = 'public'");
		expect(migration).toMatch(
			/revoke all on function public\.cancel_commercial_sales_order\(uuid, uuid, text, numeric\)\s+from public, anon, authenticated;/,
		);
		expect(migration).toMatch(
			/grant execute on function public\.cancel_commercial_sales_order\(uuid, uuid, text, numeric\)\s+to service_role;/,
		);
	});

	it('locks the order, requires a reason and caps the refund at what was paid', () => {
		const fn = cancelFunction();
		expect(fn).toMatch(/where id = p_order_id for update/);
		expect(fn).toMatch(/char_length\(v_reason\) < 3/);
		expect(fn).toMatch(/v_refund < 0 or v_refund > v_order\.amount_paid/);
	});

	it('frees the invitation of a cancelled sale so it can be sold again', () => {
		expect(cancelFunction()).toMatch(/invitation_id = null,/);
	});

	it('is idempotent for an order that is already cancelled', () => {
		expect(cancelFunction()).toMatch(
			/if v_order\.status = 'cancelled' then\s+return jsonb_build_object\([^;]*'idempotent', true\)/,
		);
	});

	it('skips only Meta events that were not delivered yet', () => {
		const fn = cancelFunction();
		expect(fn).toMatch(
			/update public\.meta_conversion_events\s+set status = 'skipped'[\s\S]*?where order_id = p_order_id\s+and status in \('pending', 'failed'\)/,
		);
		expect(fn).not.toMatch(/status in \([^)]*'sent'/);
	});

	it('indexes the month a sale counts for', () => {
		expect(migration).toMatch(
			/create index if not exists sales_orders_sold_month_idx\s+on public\.sales_orders \(coalesce\(sold_at, confirmed_at, created_at\)\)/,
		);
	});
});

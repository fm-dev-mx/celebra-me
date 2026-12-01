-- Sale corrections: lower the price of an order (including one already paid), turn it into a
-- courtesy at no cost, or fix the customer's name, each with an audit row.
-- Additive: a new service-role-only audit table, two new service-role-only functions and a new
-- boolean column that defaults to false. No existing row changes meaning.
-- The audit table, its initial privileges and the new functions come first, right after begin,
-- so the migration risk guard can prove that each revoke initialises an object created in this
-- same transaction. The table is created without if not exists: a pre-existing table would make
-- that revoke destructive, so the migration fails instead of revoking its grants.
begin;

create table public.sales_order_corrections (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.sales_orders(id) on delete cascade,
  kind text not null check (kind in ('price', 'courtesy', 'customer_name')),
  reason text not null check (char_length(reason) between 3 and 500),
  before_values jsonb not null,
  after_values jsonb not null,
  corrected_by uuid null,
  created_at timestamptz not null default now()
);

revoke all on table public.sales_order_corrections from public, anon, authenticated, service_role;
alter table public.sales_order_corrections enable row level security;
alter table public.sales_order_corrections force row level security;
create index if not exists sales_order_corrections_order_idx
  on public.sales_order_corrections (order_id, created_at);

-- Lowers the price of an order, or makes it a courtesy at no cost. The price may only go down:
-- raising it is an ordinary edit or a new payment. When the order already holds more money than
-- the new price, the ledger keeps only the new price (newest payments shrink first) and the
-- order counts as paid. Meta events still waiting in the outbox take the new value; a courtesy
-- skips them, since no money changed hands. Every call writes one audit row.
create or replace function public.correct_commercial_sales_order_price(
  p_order_id uuid,
  p_actor_id uuid,
  p_new_total numeric,
  p_new_discount numeric,
  p_reason text,
  p_courtesy boolean
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_order public.sales_orders%rowtype;
  v_before jsonb;
  v_reason text := nullif(trim(p_reason), '');
  v_courtesy boolean := coalesce(p_courtesy, false);
  v_total numeric := case when coalesce(p_courtesy, false) then 0 else p_new_total end;
  v_discount numeric := case when coalesce(p_courtesy, false) then 0 else coalesce(p_new_discount, 0) end;
  v_new_paid numeric;
  v_excess numeric;
  v_payment record;
  v_events integer := 0;
begin
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 500 then
    raise exception using errcode = '22023', message = 'Escriba el motivo de la corrección.';
  end if;
  if v_total is null or v_total < 0 or (not v_courtesy and v_total <= 0) then
    raise exception using errcode = '22023', message = 'Escriba el precio correcto.';
  end if;
  if v_discount < 0 then
    raise exception using errcode = '22023', message = 'El descuento no puede ser negativo.';
  end if;

  select * into v_order from public.sales_orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la orden de venta.';
  end if;
  if v_order.status in ('cancelled', 'lost') then
    raise exception using errcode = '22023', message = 'Una venta cancelada no se corrige.';
  end if;
  if v_total > v_order.total_amount then
    raise exception using errcode = '22023',
      message = 'La corrección solo baja el precio. Para subirlo, edite la venta.';
  end if;
  if v_total = v_order.total_amount and v_courtesy = v_order.is_courtesy then
    raise exception using errcode = '22023', message = 'El precio ya es ese.';
  end if;

  v_before := jsonb_build_object(
    'totalAmount', v_order.total_amount,
    'discountAmount', v_order.discount_amount,
    'amountPaid', v_order.amount_paid,
    'status', v_order.status,
    'isCourtesy', v_order.is_courtesy
  );

  v_new_paid := least(v_order.amount_paid, v_total);
  v_excess := v_order.amount_paid - v_new_paid;

  -- The ledger must add up to amount_paid: shrink the newest payments first.
  for v_payment in
    select id, amount from public.sales_order_payments
     where order_id = p_order_id
     order by paid_at desc, created_at desc
  loop
    exit when v_excess <= 0;
    if v_payment.amount <= v_excess then
      delete from public.sales_order_payments where id = v_payment.id;
      v_excess := v_excess - v_payment.amount;
    else
      update public.sales_order_payments
         set amount = amount - v_excess
       where id = v_payment.id;
      v_excess := 0;
    end if;
  end loop;

  update public.sales_orders
     set total_amount = v_total,
         discount_amount = v_discount,
         amount_paid = v_new_paid,
         is_courtesy = v_courtesy,
         status = case
           when v_courtesy or (v_new_paid > 0 and v_new_paid >= v_total) then 'paid'
           else status
         end,
         paid_at = case
           when (v_courtesy or (v_new_paid > 0 and v_new_paid >= v_total)) and paid_at is null
             then now()
           else paid_at
         end,
         updated_at = now()
   where id = p_order_id
  returning * into v_order;

  if v_courtesy then
    update public.meta_conversion_events
       set status = 'skipped',
           last_error_code = 'ORDER_COURTESY',
           last_error_message = 'The order became a courtesy before delivery.',
           next_attempt_at = null,
           updated_at = now()
     where order_id = p_order_id
       and status in ('pending', 'failed');
  else
    update public.meta_conversion_events
       set value = v_total,
           updated_at = now()
     where order_id = p_order_id
       and status in ('pending', 'failed');
  end if;
  get diagnostics v_events = row_count;

  insert into public.sales_order_corrections
    (order_id, kind, reason, before_values, after_values, corrected_by)
  values (
    p_order_id,
    case when v_courtesy then 'courtesy' else 'price' end,
    v_reason,
    v_before,
    jsonb_build_object(
      'totalAmount', v_order.total_amount,
      'discountAmount', v_order.discount_amount,
      'amountPaid', v_order.amount_paid,
      'status', v_order.status,
      'isCourtesy', v_order.is_courtesy
    ),
    p_actor_id
  );

  return jsonb_build_object('order', to_jsonb(v_order), 'updatedEvents', v_events);
end;
$$;

-- Fixes the name of the customer behind an order and keeps the old name in the audit table.
create or replace function public.rename_commercial_sales_order_customer(
  p_order_id uuid,
  p_actor_id uuid,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_order public.sales_orders%rowtype;
  v_name text := nullif(trim(p_display_name), '');
  v_old text;
begin
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 160 then
    raise exception using errcode = '22023', message = 'Escriba el nombre del cliente.';
  end if;

  select * into v_order from public.sales_orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la orden de venta.';
  end if;
  if v_order.customer_id is null then
    raise exception using errcode = '22023', message = 'La venta no tiene cliente.';
  end if;

  select display_name into v_old from public.customers where id = v_order.customer_id for update;
  if v_old is not distinct from v_name then
    return jsonb_build_object('displayName', v_name, 'idempotent', true);
  end if;

  update public.customers
     set display_name = v_name,
         updated_at = now()
   where id = v_order.customer_id;

  insert into public.sales_order_corrections
    (order_id, kind, reason, before_values, after_values, corrected_by)
  values (
    p_order_id,
    'customer_name',
    'Corrección del nombre del cliente.',
    jsonb_build_object('displayName', v_old),
    jsonb_build_object('displayName', v_name),
    p_actor_id
  );

  return jsonb_build_object('displayName', v_name, 'idempotent', false);
end;
$$;

revoke all on function public.correct_commercial_sales_order_price(uuid, uuid, numeric, numeric, text, boolean)
  from public, anon, authenticated;
grant execute on function public.correct_commercial_sales_order_price(uuid, uuid, numeric, numeric, text, boolean)
  to service_role;
revoke all on function public.rename_commercial_sales_order_customer(uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.rename_commercial_sales_order_customer(uuid, uuid, text)
  to service_role;

alter table public.sales_orders
  add column if not exists is_courtesy boolean not null default false;

comment on column public.sales_orders.is_courtesy is
  'The sale was given at no cost. It counts as a sale but adds nothing to revenue.';

commit;

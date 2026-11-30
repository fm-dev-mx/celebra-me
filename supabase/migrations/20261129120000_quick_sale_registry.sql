-- Quick sale registry: where each sale came from, and cancellation with an optional refund.
-- Additive: new nullable columns on sales_orders and one new service-role-only function. No
-- existing row changes meaning: orders recorded before this migration keep a null sale_source,
-- which the dashboard shows as «desconocido».
begin;

-- Cancels an order and records an optional refund. A cancelled order leaves the sales summary,
-- and its Meta events still waiting in the outbox are skipped so Meta never receives a Purchase
-- for a sale that did not happen. Events already sent cannot be withdrawn from Meta.
create or replace function public.cancel_commercial_sales_order(
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_refunded_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_order public.sales_orders%rowtype;
  v_reason text := nullif(trim(p_reason), '');
  v_refund numeric := coalesce(p_refunded_amount, 0);
  v_skipped integer := 0;
begin
  if v_reason is null or char_length(v_reason) < 3 or char_length(v_reason) > 500 then
    raise exception using errcode = '22023', message = 'Escriba el motivo de la cancelación.';
  end if;

  select * into v_order from public.sales_orders where id = p_order_id for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'No se encontró la orden de venta.';
  end if;

  if v_order.status = 'cancelled' then
    return jsonb_build_object('order', to_jsonb(v_order), 'skippedEvents', 0, 'idempotent', true);
  end if;

  if v_refund < 0 or v_refund > v_order.amount_paid then
    raise exception using errcode = '22023',
      message = 'El reembolso no puede ser mayor a lo pagado.';
  end if;

  update public.sales_orders
     set status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = p_actor_id,
         cancel_reason = v_reason,
         refunded_amount = v_refund,
         -- invitation_id is unique: free the invitation so it can be sold again.
         invitation_id = null,
         updated_at = now()
   where id = p_order_id
  returning * into v_order;

  update public.meta_conversion_events
     set status = 'skipped',
         last_error_code = 'ORDER_CANCELLED',
         last_error_message = 'The order was cancelled before delivery.',
         next_attempt_at = null,
         updated_at = now()
   where order_id = p_order_id
     and status in ('pending', 'failed');
  get diagnostics v_skipped = row_count;

  return jsonb_build_object('order', to_jsonb(v_order), 'skippedEvents', v_skipped, 'idempotent', false);
end;
$$;

revoke all on function public.cancel_commercial_sales_order(uuid, uuid, text, numeric)
  from public, anon, authenticated;
grant execute on function public.cancel_commercial_sales_order(uuid, uuid, text, numeric)
  to service_role;

alter table public.sales_orders
  add column if not exists sale_source text null
    check (sale_source in (
      'meta_whatsapp', 'meta_messenger', 'meta_instagram', 'organic', 'referral',
      'past_client', 'other', 'unknown'
    )),
  add column if not exists cancelled_at timestamptz null,
  add column if not exists cancelled_by uuid null,
  add column if not exists cancel_reason text null
    check (cancel_reason is null or char_length(cancel_reason) between 3 and 500),
  add column if not exists refunded_amount numeric(12, 2) not null default 0
    check (refunded_amount >= 0);

comment on column public.sales_orders.sale_source is
  'Where the sale came from, as the seller recorded it. Null on orders recorded before it existed.';
comment on column public.sales_orders.refunded_amount is
  'Money returned to the customer when the order was cancelled.';

create index if not exists sales_orders_sold_month_idx
  on public.sales_orders (coalesce(sold_at, confirmed_at, created_at));

commit;

-- Cancelling a sale takes back the referral credit it gave. Replaces
-- cancel_commercial_sales_order with the same signature and privileges; no existing row is
-- touched, so orders cancelled before this migration keep the referrer's balance as it is.
begin;

-- Cancels an order and records an optional refund. A cancelled order leaves the sales summary,
-- and its Meta events still waiting in the outbox are skipped so Meta never receives a Purchase
-- for a sale that did not happen. Events already sent cannot be withdrawn from Meta.
--
-- The credit the order gave to the referrer (referrer_credit_awarded) is taken from what the
-- referrer has not spent yet: the balance stops at zero and nothing is charged for the rest. The
-- order keeps the awarded amount as history, and the early return for a cancelled order, under the
-- row lock, keeps a repeated call from taking it twice.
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

  if v_order.referrer_credit_awarded > 0 and v_order.referred_by_customer_id is not null then
    update public.customers
       set referral_credit_mxn =
             greatest(referral_credit_mxn - v_order.referrer_credit_awarded, 0),
           updated_at = now()
     where id = v_order.referred_by_customer_id;
  end if;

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

commit;

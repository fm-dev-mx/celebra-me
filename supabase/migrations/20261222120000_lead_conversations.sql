-- Chat summaries (expand): one row per lead and channel with the dates, times and topics of a
-- WhatsApp, Messenger or Instagram conversation, and their retention.
-- Spec: docs/operations/customer-conversations.md
--
-- The table has no free-text column on purpose: messages, audios, photos and guest data never leave
-- the browser of the owner. The topics are a closed list.
--
-- Statement order matters for scripts/db/migration-sql-risk.ts: every created object is
-- initialized (revoke/grant) before the first non-initialization statement of the transaction.
begin;

create table public.lead_conversations (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  channel text not null check (channel in ('whatsapp', 'messenger', 'instagram')),
  first_message_at timestamptz not null,
  last_message_at timestamptz not null,
  last_sender text not null check (last_sender in ('customer', 'business')),
  last_customer_message_at timestamptz null,
  handoff_at timestamptz null,
  handoff_reply_at timestamptz null,
  topics text[] not null default '{}'
    check (
      array_position(topics, null) is null
      and topics <@ array[
        'price', 'style', 'demos', 'demo_not_opening', 'delivery_time', 'audio', 'referral',
        'event_soon', 'event_without_demo'
      ]::text[]
    ),
  captured_at timestamptz not null default now(),
  constraint lead_conversations_lead_channel_key unique (lead_id, channel),
  constraint lead_conversations_message_order_check check (last_message_at >= first_message_at),
  constraint lead_conversations_customer_message_check check (
    (
      last_customer_message_at is null
      or last_customer_message_at between first_message_at and last_message_at
    )
    and (last_sender = 'business' or last_customer_message_at is not distinct from last_message_at)
  ),
  constraint lead_conversations_handoff_check check (
    (handoff_at is null or handoff_at between first_message_at and last_message_at)
    and (
      handoff_reply_at is null
      or (handoff_at is not null and handoff_reply_at between handoff_at and last_message_at)
    )
  )
);

revoke all on table public.lead_conversations from public, anon, authenticated, service_role;
alter table public.lead_conversations enable row level security;
alter table public.lead_conversations force row level security;

comment on table public.lead_conversations is
  'Summary of each chat with a lead: dates, times and topics. Never the text of a message.';
comment on column public.lead_conversations.last_customer_message_at is
  'Last message of the customer, null when the customer never wrote. Follow-ups count from it.';
comment on column public.lead_conversations.handoff_at is
  'Last time the WhatsApp assistant said it was passing the chat to a person.';
comment on column public.lead_conversations.handoff_reply_at is
  'First message of the business after the handoff, null while nobody has answered.';
comment on column public.lead_conversations.captured_at is
  'Last time the chat was imported or its summary was changed by hand.';

-- Contact data is kept for the commercial relationship plus two years; the summary follows it.
create function public.lead_conversations_retention_cutoff(p_now timestamptz default now())
returns timestamptz
language sql
stable
set search_path = public
as $function$
  select p_now - interval '2 years';
$function$;

revoke all on function public.lead_conversations_retention_cutoff(timestamptz) from public, anon, authenticated, service_role;

-- Deletes at most p_batch summaries whose commercial relationship ended before the cutoff: the
-- chat, its lead and every order of that lead or its customer must all be older. An event still to
-- come keeps the relationship alive. Leads, customers and orders are only read.
create function public.purge_lead_conversations(p_batch integer default 5000)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_cutoff timestamptz := public.lead_conversations_retention_cutoff(now());
  v_deleted integer;
begin
  if p_batch is null or p_batch < 1 or p_batch > 10000 then
    raise exception using errcode = '22023', message = 'conversation_purge_batch_invalid';
  end if;

  with batch as (
    select c.id
    from public.lead_conversations c
    join public.leads l on l.id = c.lead_id
    where c.last_message_at < v_cutoff
      and greatest(l.created_at, l.stage_changed_at, l.event_date::timestamptz) < v_cutoff
      and not exists (
        select 1
        from public.sales_orders o
        where (o.lead_id = l.id or o.customer_id = l.customer_id)
          and greatest(o.created_at, o.updated_at, o.event_date::timestamptz) >= v_cutoff
      )
    order by c.last_message_at
    limit p_batch
    for update of c skip locked
  )
  delete from public.lead_conversations c
  using batch
  where c.id = batch.id;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$function$;

revoke all on function public.purge_lead_conversations(integer) from public, anon, authenticated, service_role;
grant execute on function public.purge_lead_conversations(integer) to service_role;

grant select, insert, update, delete on table public.lead_conversations to service_role;
create policy lead_conversations_service_role_full_access
  on public.lead_conversations
  for all
  to service_role
  using (true)
  with check (true);

commit;

-- Chat summaries: one row per lead and channel, rejected values, cascade with the lead, the
-- two-year retention after the commercial relationship ends, and privileges.
begin;
select plan(23);

insert into public.leads (id, lead_code, created_at) values
  ('d1000000-0000-4000-8000-000000000001', 'CHAT-TEST-1', now()),
  ('d1000000-0000-4000-8000-000000000002', 'CHAT-TEST-2', now() - interval '3 years'),
  ('d1000000-0000-4000-8000-000000000003', 'CHAT-TEST-3', now() - interval '3 years'),
  ('d1000000-0000-4000-8000-000000000004', 'CHAT-TEST-4', now() - interval '3 years'),
  ('d1000000-0000-4000-8000-000000000005', 'CHAT-TEST-5', now() - interval '3 years');

insert into public.lead_conversations
  (lead_id, channel, first_message_at, last_message_at, last_sender, last_customer_message_at, topics)
values
  ('d1000000-0000-4000-8000-000000000001', 'whatsapp', now() - interval '2 days', now(),
   'customer', now(), '{price,style}');

select throws_ok(
  $$insert into public.lead_conversations (lead_id, channel, first_message_at, last_message_at, last_sender)
    values ('d1000000-0000-4000-8000-000000000001', 'whatsapp', now(), now(), 'business')$$,
  '23505', null, 'a lead has one summary per channel'
);
select lives_ok(
  $$insert into public.lead_conversations (lead_id, channel, first_message_at, last_message_at, last_sender)
    values ('d1000000-0000-4000-8000-000000000001', 'instagram', now(), now(), 'business')$$,
  'the same lead can have a summary of another channel'
);
select lives_ok(
  $$insert into public.lead_conversations (lead_id, channel, first_message_at, last_message_at, last_sender)
    values ('d1000000-0000-4000-8000-000000000001', 'whatsapp', now(), now(), 'business')
    on conflict (lead_id, channel) do update
      set last_sender = excluded.last_sender, last_customer_message_at = null, topics = '{}'$$,
  'importing again updates the row'
);
select is(
  (select count(*)::integer from public.lead_conversations
   where lead_id = 'd1000000-0000-4000-8000-000000000001' and channel = 'whatsapp'),
  1, 'importing twice leaves one row'
);

select throws_ok(
  $$insert into public.lead_conversations (lead_id, channel, first_message_at, last_message_at, last_sender)
    values ('d1000000-0000-4000-8000-000000000001', 'sms', now(), now(), 'business')$$,
  '23514', null, 'an unknown channel is rejected'
);
select throws_ok(
  $$update public.lead_conversations set topics = '{Hola buenas tardes}'$$,
  '23514', null, 'the topics cannot hold free text'
);
select throws_ok(
  $$update public.lead_conversations set topics = array[null]::text[]$$,
  '23514', null, 'the topics cannot hold an empty value'
);
select throws_ok(
  $$update public.lead_conversations set last_message_at = first_message_at - interval '1 hour'$$,
  '23514', null, 'the last message cannot come before the first'
);
select throws_ok(
  $$update public.lead_conversations set last_sender = 'customer', last_customer_message_at = null$$,
  '23514', null, 'when the customer wrote last, that is the last customer message'
);
select throws_ok(
  $$update public.lead_conversations set handoff_reply_at = last_message_at$$,
  '23514', null, 'an answer needs a handoff'
);
select throws_ok(
  $$update public.lead_conversations set handoff_at = last_message_at + interval '1 hour'$$,
  '23514', null, 'the handoff is inside the chat'
);

delete from public.leads where id = 'd1000000-0000-4000-8000-000000000001';
select is(
  (select count(*)::integer from public.lead_conversations
   where lead_id = 'd1000000-0000-4000-8000-000000000001'),
  0, 'deleting the lead deletes its summaries'
);

select is(
  public.lead_conversations_retention_cutoff('2028-12-22 12:00:00+00'),
  '2026-12-22 12:00:00+00'::timestamptz,
  'the cutoff is exactly two years before the given instant'
);

-- Drain rows already past retention so the counts below describe only this fixture.
select public.purge_lead_conversations(10000);

insert into public.customers (id, display_name) values
  ('a1000000-0000-4000-8000-000000000001', 'Chat retention test');
insert into public.sales_orders (id, order_number, customer_id, lead_id, event_type, total_amount) values
  ('b1000000-0000-4000-8000-000000000001', 'CHAT-TEST-1', 'a1000000-0000-4000-8000-000000000001',
   'd1000000-0000-4000-8000-000000000003', 'boda', 100);
update public.leads set event_date = (now() + interval '1 month')::date
  where id = 'd1000000-0000-4000-8000-000000000004';

insert into public.lead_conversations (lead_id, channel, first_message_at, last_message_at, last_sender)
values
  -- Everything about this lead is three years old: goes.
  ('d1000000-0000-4000-8000-000000000002', 'whatsapp', now() - interval '3 years', now() - interval '3 years', 'business'),
  -- An order made today keeps it.
  ('d1000000-0000-4000-8000-000000000003', 'whatsapp', now() - interval '3 years', now() - interval '3 years', 'business'),
  -- An event still to come keeps it.
  ('d1000000-0000-4000-8000-000000000004', 'whatsapp', now() - interval '3 years', now() - interval '3 years', 'business'),
  -- A chat of last year keeps it.
  ('d1000000-0000-4000-8000-000000000005', 'whatsapp', now() - interval '3 years', now() - interval '1 year', 'business');

select is(public.purge_lead_conversations(5000), 1, 'only the summary past retention is deleted');
select ok(
  not exists (select 1 from public.lead_conversations where lead_id = 'd1000000-0000-4000-8000-000000000002'),
  'a summary whose relationship ended three years ago is deleted'
);
select is(
  (select count(*)::integer from public.lead_conversations where lead_id in (
    'd1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000004',
    'd1000000-0000-4000-8000-000000000005')),
  3, 'an order, an event to come or a recent chat keep the summary'
);
select is(
  (select count(*)::integer from public.leads where lead_code like 'CHAT-TEST-%'),
  4, 'the purge never deletes a lead'
);
select is(public.purge_lead_conversations(5000), 0, 'a second run finds nothing left');
select throws_ok(
  $$select public.purge_lead_conversations(0)$$,
  '22023', 'conversation_purge_batch_invalid', 'a batch of zero is rejected'
);

select ok(
  (select relrowsecurity and relforcerowsecurity from pg_class
   where oid = 'public.lead_conversations'::regclass),
  'row level security is enabled and forced'
);
select ok(
  not has_table_privilege('anon', 'public.lead_conversations', 'select')
    and not has_table_privilege('authenticated', 'public.lead_conversations', 'select, insert, update, delete'),
  'visitors and signed-in users cannot reach the summaries'
);
select ok(
  has_table_privilege('service_role', 'public.lead_conversations', 'select')
    and has_table_privilege('service_role', 'public.lead_conversations', 'insert')
    and has_table_privilege('service_role', 'public.lead_conversations', 'update'),
  'the server can read and write the summaries'
);
select ok(
  has_function_privilege('service_role', 'public.purge_lead_conversations(integer)', 'execute')
    and not has_function_privilege('authenticated', 'public.purge_lead_conversations(integer)', 'execute')
    and not has_function_privilege('anon', 'public.purge_lead_conversations(integer)', 'execute'),
  'only the server can run the purge'
);

select * from finish();
rollback;

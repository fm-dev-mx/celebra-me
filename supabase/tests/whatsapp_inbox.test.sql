-- WhatsApp inbox: one row per wamid, out-of-order delivery, read marks, person export and
-- deletion, the 12-month purge, and tables closed to every browser role.
begin;
select plan(35);

-- Drain rows already past retention so the counts below describe only this fixture.
select public.purge_whatsapp_chats(1000);

insert into public.customers (id, display_name, phone_e164) values
  ('a1000000-0000-4000-8000-000000000001', 'WhatsApp test customer', '+525500000101');
insert into public.leads (id, lead_code, channel, phone_e164) values
  ('a2000000-0000-4000-8000-000000000001', 'CM-WAPP01', 'whatsapp', '+525500000101');

-- Run as the application role: the functions are security invoker.
set local role service_role;

select is(
  public.store_whatsapp_message(
    'wa-test-1', 'wamid.test-1', 'inbound', 'text', now() - interval '1 hour', 'Hola',
    '{}'::jsonb, '+525500000101', 'Ana'
  ) ->> 'inserted',
  'true',
  'a new message is stored'
);
select is(
  public.store_whatsapp_message(
    'wa-test-1', 'wamid.test-1', 'inbound', 'text', now(), 'Hola otra vez',
    '{}'::jsonb, null, 'Otro nombre'
  ) ->> 'inserted',
  'false',
  'the same wamid is reported as already stored'
);
select is(
  (select count(*)::integer from public.whatsapp_messages where wamid = 'wamid.test-1'),
  1,
  'a repeated wamid leaves a single row'
);
select is(
  (select body from public.whatsapp_messages where wamid = 'wamid.test-1'),
  'Hola',
  'a repeated wamid keeps the first body'
);
select results_eq(
  $$select unread_count, last_message_at, profile_name
    from public.whatsapp_conversations where user_id = 'wa-test-1'$$,
  $$values (1, now() - interval '1 hour', 'Ana'::text)$$,
  'a repeated wamid does not change the conversation'
);
select throws_ok(
  $$insert into public.whatsapp_messages (conversation_id, wamid, direction, message_type, sent_at)
    select id, 'wamid.test-1', 'inbound', 'text', now()
    from public.whatsapp_conversations where user_id = 'wa-test-1'$$,
  '23505',
  null,
  'the wamid is unique in the table itself'
);
select results_eq(
  $$select customer_id, lead_id from public.whatsapp_conversations where user_id = 'wa-test-1'$$,
  $$values (
    'a1000000-0000-4000-8000-000000000001'::uuid, 'a2000000-0000-4000-8000-000000000001'::uuid
  )$$,
  'the phone links the conversation to its customer and lead'
);

-- An older message delivered late, without phone or name.
select public.store_whatsapp_message(
  'wa-test-1', 'wamid.test-2', 'inbound', 'text', now() - interval '2 hours', 'Antes'
);
select results_eq(
  $$select unread_count, last_message_at, last_inbound_at, phone_e164, profile_name
    from public.whatsapp_conversations where user_id = 'wa-test-1'$$,
  $$values (
    2, now() - interval '1 hour', now() - interval '1 hour', '+525500000101'::text, 'Ana'::text
  )$$,
  'a late older message counts as unread and keeps the newest time, phone and name'
);
select public.store_whatsapp_message(
  'wa-test-1', 'wamid.test-3', 'outbound', 'text', now(), 'Con gusto'
);
select results_eq(
  $$select unread_count, last_message_at, last_inbound_at
    from public.whatsapp_conversations where user_id = 'wa-test-1'$$,
  $$values (2, now(), now() - interval '1 hour')$$,
  'a reply moves the last message but not the unread count or the 24-hour window'
);

select is(
  public.mark_whatsapp_conversation_read(
    (select id from public.whatsapp_conversations where user_id = 'wa-test-1'),
    (select created_at from public.whatsapp_messages where wamid = 'wamid.test-1')
  ),
  1,
  'a message stored after the one on screen stays unread'
);
select is(
  public.mark_whatsapp_conversation_read(
    (select id from public.whatsapp_conversations where user_id = 'wa-test-1'),
    (select created_at from public.whatsapp_messages where wamid = 'wamid.test-2')
  ),
  0,
  'reading up to the newest message leaves nothing unread'
);
select is(
  (select unread_count from public.whatsapp_conversations where user_id = 'wa-test-1'),
  0,
  'the conversation stores the new unread count'
);
select is(
  public.mark_whatsapp_conversation_read(gen_random_uuid(), now()),
  null,
  'an unknown conversation returns null'
);

-- A status may arrive before its message, so it needs no stored message.
insert into public.whatsapp_message_statuses (wamid, status, user_id, occurred_at) values
  ('wamid.test-3', 'sent', 'wa-test-1', now()),
  ('wamid.test-3', 'read', 'wa-test-1', now()),
  ('wamid.test-early', 'sent', 'wa-test-1', now());
select throws_ok(
  $$insert into public.whatsapp_message_statuses (wamid, status, user_id, occurred_at)
    values ('wamid.test-3', 'read', 'wa-test-1', now())$$,
  '23505',
  null,
  'a repeated status of one message is refused'
);

-- A second person whose chat must survive every deletion below.
select public.store_whatsapp_message(
  'wa-test-2', 'wamid.test-20', 'inbound', 'text', now(), 'Otra persona'
);

select is(
  (select jsonb_build_array(
    jsonb_array_length(x -> 'conversations'),
    jsonb_array_length(x -> 'messages'),
    jsonb_array_length(x -> 'statuses')
  ) from public.export_whatsapp_chats(p_phone_e164 => '+525500000101') x),
  '[1, 3, 3]'::jsonb,
  'the export by phone holds the chat, its messages and every status'
);
select is(
  public.export_whatsapp_chats(p_user_id => 'wa-test-1'),
  public.export_whatsapp_chats(p_phone_e164 => '+525500000101'),
  'the export by user_id returns the same document'
);
select throws_ok(
  'select public.export_whatsapp_chats()',
  '22023',
  'whatsapp_person_selector_invalid',
  'an export needs a person'
);
select throws_ok(
  'select public.delete_whatsapp_chats()',
  '22023',
  'whatsapp_person_selector_invalid',
  'a deletion without a person is refused'
);
select is(
  public.delete_whatsapp_chats(p_phone_e164 => '+525500000101'),
  '{"conversations": 1, "messages": 3, "statuses": 3}'::jsonb,
  'the deletion by phone removes everything about that person'
);
select is(
  public.delete_whatsapp_chats(p_user_id => 'wa-test-1'),
  '{"conversations": 0, "messages": 0, "statuses": 0}'::jsonb,
  'repeating the deletion finds nothing'
);
select is(
  (select count(*)::integer from public.whatsapp_messages where wamid = 'wamid.test-20'),
  1,
  'another person keeps their chat'
);

-- Retention: 13 months without messages goes, 11 months stays.
select public.store_whatsapp_message(
  'wa-test-old', 'wamid.test-30', 'inbound', 'text', now() - interval '13 months', 'Viejo',
  '{}'::jsonb, '+525500000101'
);
select public.store_whatsapp_message(
  'wa-test-recent', 'wamid.test-40', 'inbound', 'text', now() - interval '13 months', 'Primero'
);
select public.store_whatsapp_message(
  'wa-test-recent', 'wamid.test-41', 'outbound', 'text', now() - interval '11 months', 'Segundo'
);
insert into public.whatsapp_message_statuses (wamid, status, user_id, occurred_at) values
  ('wamid.test-30', 'read', 'wa-test-old', now() - interval '13 months'),
  ('wamid.test-40', 'read', 'wa-test-recent', now() - interval '13 months'),
  ('wamid.test-orphan', 'sent', 'wa-test-orphan', now() - interval '13 months');

select is(
  public.purge_whatsapp_chats(200),
  '{"conversations": 1, "orphan_statuses": 1}'::jsonb,
  'the purge deletes the expired chat and the expired status without message'
);
select is(
  (select count(*)::integer from public.whatsapp_messages where wamid = 'wamid.test-30')
    + (select count(*)::integer from public.whatsapp_message_statuses where wamid = 'wamid.test-30'),
  0,
  'the messages and statuses of the expired chat are gone'
);
select is(
  (select count(*)::integer from public.whatsapp_messages where wamid in ('wamid.test-40', 'wamid.test-41'))
    + (select count(*)::integer from public.whatsapp_message_statuses where wamid = 'wamid.test-40'),
  3,
  'a chat with a message inside 12 months stays whole'
);
select is(
  public.purge_whatsapp_chats(200),
  '{"conversations": 0, "orphan_statuses": 0}'::jsonb,
  'a second purge finds nothing'
);
select throws_ok(
  'select public.purge_whatsapp_chats(0)',
  '22023',
  'whatsapp_purge_batch_invalid',
  'a batch below 1 is refused'
);

reset role;

select is(
  (select count(*)::integer from public.customers where id = 'a1000000-0000-4000-8000-000000000001')
    + (select count(*)::integer from public.leads where id = 'a2000000-0000-4000-8000-000000000001'),
  2,
  'deleting and purging chats keeps the customer and the lead'
);

-- Closed to browser roles, at the privilege and at the row level.
select ok(
  (
    select bool_and(c.relrowsecurity and c.relforcerowsecurity)
    from pg_class c
    where c.oid in (
      'public.whatsapp_conversations'::regclass,
      'public.whatsapp_messages'::regclass,
      'public.whatsapp_message_statuses'::regclass
    )
  ),
  'row level security is enabled and forced on the three tables'
);
select is(
  (select count(*)::integer from pg_policies where schemaname = 'public' and tablename like 'whatsapp%'),
  0,
  'no policy opens a row to anyone'
);
select ok(
  not exists (
    select 1
    from unnest(array['anon', 'authenticated']) as r (role_name)
    cross join unnest(array[
      'public.whatsapp_conversations', 'public.whatsapp_messages', 'public.whatsapp_message_statuses'
    ]) as t (table_name)
    where has_table_privilege(r.role_name, t.table_name, 'select, insert, update, delete')
  ),
  'browser roles hold no privilege on the tables'
);
select ok(
  not exists (
    select 1
    from pg_proc p
    cross join unnest(array['anon', 'authenticated']) as r (role_name)
    where p.pronamespace = 'public'::regnamespace
      and p.proname like '%whatsapp%'
      and has_function_privilege(r.role_name, p.oid, 'execute')
  ),
  'browser roles may not run any WhatsApp function'
);
set local role anon;
select throws_ok(
  'select * from public.whatsapp_messages', '42501', null, 'a visitor cannot read messages'
);
reset role;
set local role authenticated;
select throws_ok(
  'select * from public.whatsapp_conversations',
  '42501',
  null,
  'a signed-in user cannot read conversations'
);
reset role;

-- Even if a privilege were granted by mistake, row level security still returns nothing.
grant select on public.whatsapp_messages, public.whatsapp_conversations to authenticated;
set local role authenticated;
select is(
  (select count(*)::integer from public.whatsapp_messages),
  0,
  'row level security hides every message from a role with select'
);
select is(
  (select count(*)::integer from public.whatsapp_conversations),
  0,
  'row level security hides every conversation from a role with select'
);
reset role;

select * from finish();
rollback;

-- WhatsApp inbox storage (expand): conversations, messages and delivery statuses received from the
-- Meta Cloud API, reachable by service_role alone, with a 12-month retention purge.
-- Spec: docs/operations/whatsapp-bandeja-plan.md (sections 4 and 7)
--
-- A conversation is identified by the Meta user_id, present in every webhook. The phone is optional
-- because Meta omits it for people who use a username, and it is not unique because the user_id
-- changes when a person changes number.
--
-- Meta retries webhooks for days and delivers them out of order, so a wamid is stored once, each
-- (wamid, status) pair is stored once, and a status may arrive before its message. That is why
-- whatsapp_message_statuses has no foreign key to whatsapp_messages. A wamid encodes the phone
-- number, so statuses are deleted together with the conversation.
--
-- Functions run as security invoker: only service_role holds privileges on these tables.
-- customers, leads and sales_orders are read to link a conversation and are never written.
--
-- Statement order matters for scripts/db/migration-sql-risk.ts: a table grant ends the stretch in
-- which it accepts a revoke as initialization, so the table grants close the transaction.
begin;

create table public.whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id text not null unique check (length(btrim(user_id)) between 1 and 256),
  phone_e164 text null check (phone_e164 ~ '^[+][1-9][0-9]{6,14}$'),
  profile_name text null,
  customer_id uuid null references public.customers (id) on delete set null,
  lead_id uuid null references public.leads (id) on delete set null,
  last_message_at timestamptz not null,
  last_inbound_at timestamptz null,
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

revoke all on table public.whatsapp_conversations from public, anon, authenticated, service_role;
alter table public.whatsapp_conversations enable row level security;
alter table public.whatsapp_conversations force row level security;

create table public.whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.whatsapp_conversations (id) on delete cascade,
  wamid text not null unique check (length(btrim(wamid)) between 1 and 512),
  direction text not null check (direction in ('inbound', 'outbound')),
  message_type text not null check (length(btrim(message_type)) between 1 and 64),
  body text null,
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object'),
  sent_at timestamptz not null,
  seen_at timestamptz null,
  created_at timestamptz not null default clock_timestamp()
);

revoke all on table public.whatsapp_messages from public, anon, authenticated, service_role;
alter table public.whatsapp_messages enable row level security;
alter table public.whatsapp_messages force row level security;

create table public.whatsapp_message_statuses (
  wamid text not null check (length(btrim(wamid)) between 1 and 512),
  status text not null check (status in ('sent', 'delivered', 'read', 'failed')),
  user_id text not null check (length(btrim(user_id)) between 1 and 256),
  occurred_at timestamptz not null,
  error_code integer null,
  error_title text null,
  created_at timestamptz not null default now(),
  primary key (wamid, status)
);

revoke all on table public.whatsapp_message_statuses from public, anon, authenticated, service_role;
alter table public.whatsapp_message_statuses enable row level security;
alter table public.whatsapp_message_statuses force row level security;

-- Stores one message and creates or refreshes its conversation. A repeated wamid changes nothing
-- and returns inserted = false. The conversation row lock serializes messages of one chat, so
-- created_at follows the order in which they become visible.
create function public.store_whatsapp_message(
  p_user_id text,
  p_wamid text,
  p_direction text,
  p_message_type text,
  p_sent_at timestamptz,
  p_body text default null,
  p_content jsonb default '{}'::jsonb,
  p_phone_e164 text default null,
  p_profile_name text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_conversation_id uuid;
  v_message_id uuid;
  v_phone text;
begin
  select m.conversation_id, m.id into v_conversation_id, v_message_id
  from public.whatsapp_messages m
  where m.wamid = p_wamid;
  if found then
    return jsonb_build_object(
      'conversation_id', v_conversation_id, 'message_id', v_message_id, 'inserted', false
    );
  end if;

  insert into public.whatsapp_conversations as c (user_id, last_message_at)
  values (p_user_id, p_sent_at)
  on conflict (user_id) do update set updated_at = now()
  returning c.id into v_conversation_id;

  insert into public.whatsapp_messages
    (conversation_id, wamid, direction, message_type, body, content, sent_at)
  values (
    v_conversation_id, p_wamid, p_direction, p_message_type, p_body,
    coalesce(p_content, '{}'::jsonb), p_sent_at
  )
  on conflict (wamid) do nothing
  returning id into v_message_id;

  -- A concurrent delivery of the same wamid won while this one waited for the conversation.
  if v_message_id is null then
    select m.conversation_id, m.id into v_conversation_id, v_message_id
    from public.whatsapp_messages m
    where m.wamid = p_wamid;
    return jsonb_build_object(
      'conversation_id', v_conversation_id, 'message_id', v_message_id, 'inserted', false
    );
  end if;

  update public.whatsapp_conversations c
  set phone_e164 = coalesce(p_phone_e164, c.phone_e164),
      profile_name = coalesce(nullif(btrim(p_profile_name), ''), c.profile_name),
      last_message_at = greatest(c.last_message_at, p_sent_at),
      last_inbound_at = case
        when p_direction = 'inbound' then greatest(c.last_inbound_at, p_sent_at)
        else c.last_inbound_at
      end,
      unread_count = c.unread_count + case when p_direction = 'inbound' then 1 else 0 end,
      updated_at = now()
  where c.id = v_conversation_id
  returning c.phone_e164 into v_phone;

  -- Link by phone only while the link is empty: a link made by hand is never replaced.
  if v_phone is not null then
    update public.whatsapp_conversations c
    set customer_id = coalesce(
          c.customer_id,
          (select k.id from public.customers k where k.phone_e164 = v_phone limit 1)
        ),
        lead_id = coalesce(
          c.lead_id,
          (
            select l.id from public.leads l
            where l.phone_e164 = v_phone
            order by l.created_at desc
            limit 1
          )
        )
    where c.id = v_conversation_id
      and (c.customer_id is null or c.lead_id is null);
  end if;

  return jsonb_build_object(
    'conversation_id', v_conversation_id, 'message_id', v_message_id, 'inserted', true
  );
end;
$function$;

revoke all on function public.store_whatsapp_message(text, text, text, text, timestamptz, text, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.store_whatsapp_message(text, text, text, text, timestamptz, text, jsonb, text, text) to service_role;

-- Marks as seen the inbound messages stored up to p_through (the created_at of the newest message
-- on screen), so a message that arrives while the thread is open stays unread.
-- Returns the messages still unread, or null when the conversation does not exist.
create function public.mark_whatsapp_conversation_read(
  p_conversation_id uuid,
  p_through timestamptz
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_unread integer;
begin
  perform 1 from public.whatsapp_conversations c where c.id = p_conversation_id for update;
  if not found then
    return null;
  end if;

  update public.whatsapp_messages m
  set seen_at = now()
  where m.conversation_id = p_conversation_id
    and m.direction = 'inbound'
    and m.seen_at is null
    and m.created_at <= p_through;

  select count(*) into v_unread
  from public.whatsapp_messages m
  where m.conversation_id = p_conversation_id
    and m.direction = 'inbound'
    and m.seen_at is null;

  update public.whatsapp_conversations c
  set unread_count = v_unread, updated_at = now()
  where c.id = p_conversation_id;
  return v_unread;
end;
$function$;

revoke all on function public.mark_whatsapp_conversation_read(uuid, timestamptz) from public, anon, authenticated, service_role;
grant execute on function public.mark_whatsapp_conversation_read(uuid, timestamptz) to service_role;

-- Everything stored about one person, found by exactly one of user_id or phone, as one document.
create function public.export_whatsapp_chats(
  p_user_id text default null,
  p_phone_e164 text default null
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_users text[];
begin
  if num_nonnulls(p_user_id, p_phone_e164) <> 1 then
    raise exception using errcode = '22023', message = 'whatsapp_person_selector_invalid';
  end if;

  select array_agg(c.user_id) into v_users
  from public.whatsapp_conversations c
  where c.user_id = p_user_id or c.phone_e164 = p_phone_e164;
  v_users := array_append(v_users, p_user_id);

  return jsonb_build_object(
    'conversations', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at)
      from public.whatsapp_conversations c
      where c.user_id = any (v_users)
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(to_jsonb(m) order by m.sent_at, m.created_at)
      from public.whatsapp_messages m
      join public.whatsapp_conversations c on c.id = m.conversation_id
      where c.user_id = any (v_users)
    ), '[]'::jsonb),
    'statuses', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.occurred_at, s.wamid, s.status)
      from public.whatsapp_message_statuses s
      where s.user_id = any (v_users)
        or s.wamid in (
          select m.wamid
          from public.whatsapp_messages m
          join public.whatsapp_conversations c on c.id = m.conversation_id
          where c.user_id = any (v_users)
        )
    ), '[]'::jsonb)
  );
end;
$function$;

revoke all on function public.export_whatsapp_chats(text, text) from public, anon, authenticated, service_role;
grant execute on function public.export_whatsapp_chats(text, text) to service_role;

-- Deletes everything export_whatsapp_chats returns for the same person.
-- Returns the deleted counts as {conversations, messages, statuses}.
create function public.delete_whatsapp_chats(
  p_user_id text default null,
  p_phone_e164 text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_ids uuid[];
  v_users text[];
  v_conversations integer;
  v_messages integer;
  v_statuses integer;
begin
  if num_nonnulls(p_user_id, p_phone_e164) <> 1 then
    raise exception using errcode = '22023', message = 'whatsapp_person_selector_invalid';
  end if;

  with locked as (
    select c.id, c.user_id
    from public.whatsapp_conversations c
    where c.user_id = p_user_id or c.phone_e164 = p_phone_e164
    order by c.id
    for update
  )
  select array_agg(l.id), array_agg(l.user_id) into v_ids, v_users from locked l;
  v_users := array_append(v_users, p_user_id);

  delete from public.whatsapp_message_statuses s
  where s.user_id = any (v_users)
    or s.wamid in (
      select m.wamid from public.whatsapp_messages m where m.conversation_id = any (v_ids)
    );
  get diagnostics v_statuses = row_count;

  delete from public.whatsapp_messages m where m.conversation_id = any (v_ids);
  get diagnostics v_messages = row_count;

  delete from public.whatsapp_conversations c where c.id = any (v_ids);
  get diagnostics v_conversations = row_count;

  return jsonb_build_object(
    'conversations', v_conversations, 'messages', v_messages, 'statuses', v_statuses
  );
end;
$function$;

revoke all on function public.delete_whatsapp_chats(text, text) from public, anon, authenticated, service_role;
grant execute on function public.delete_whatsapp_chats(text, text) to service_role;

-- Deletes at most p_batch conversations whose last message is older than 12 months, with their
-- messages and statuses, then at most p_batch statuses of that age that never had a message.
-- Example: on 2027-12-29 the chats whose last message is from before 2026-12-29 are deleted.
-- Returns the deleted counts as {conversations, orphan_statuses}.
create function public.purge_whatsapp_chats(p_batch integer default 200)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_cutoff timestamptz := now() - interval '12 months';
  v_ids uuid[];
  v_conversations integer;
  v_orphans integer;
begin
  if p_batch is null or p_batch < 1 or p_batch > 1000 then
    raise exception using errcode = '22023', message = 'whatsapp_purge_batch_invalid';
  end if;

  with batch as (
    select c.id
    from public.whatsapp_conversations c
    where c.last_message_at < v_cutoff
    order by c.last_message_at
    limit p_batch
    for update skip locked
  )
  select array_agg(b.id) into v_ids from batch b;

  delete from public.whatsapp_message_statuses s
  using public.whatsapp_messages m
  where m.conversation_id = any (v_ids) and s.wamid = m.wamid;

  delete from public.whatsapp_conversations c where c.id = any (v_ids);
  get diagnostics v_conversations = row_count;

  with batch as (
    select s.wamid, s.status
    from public.whatsapp_message_statuses s
    where s.occurred_at < v_cutoff
      and not exists (select 1 from public.whatsapp_messages m where m.wamid = s.wamid)
    order by s.occurred_at
    limit p_batch
    for update of s skip locked
  )
  delete from public.whatsapp_message_statuses s
  using batch b
  where s.wamid = b.wamid and s.status = b.status;
  get diagnostics v_orphans = row_count;

  return jsonb_build_object('conversations', v_conversations, 'orphan_statuses', v_orphans);
end;
$function$;

revoke all on function public.purge_whatsapp_chats(integer) from public, anon, authenticated, service_role;
grant execute on function public.purge_whatsapp_chats(integer) to service_role;

-- The chat list and the purge both walk conversations by their last message.
create index idx_whatsapp_conversations_last_message
  on public.whatsapp_conversations (last_message_at desc, id desc);
create index idx_whatsapp_conversations_phone
  on public.whatsapp_conversations (phone_e164)
  where phone_e164 is not null;
-- Deleting a customer or a lead looks up its conversations.
create index idx_whatsapp_conversations_customer
  on public.whatsapp_conversations (customer_id)
  where customer_id is not null;
create index idx_whatsapp_conversations_lead
  on public.whatsapp_conversations (lead_id)
  where lead_id is not null;
create index idx_whatsapp_messages_thread
  on public.whatsapp_messages (conversation_id, sent_at desc, created_at desc);
create index idx_whatsapp_message_statuses_user
  on public.whatsapp_message_statuses (user_id);
create index idx_whatsapp_message_statuses_occurred_at
  on public.whatsapp_message_statuses (occurred_at);

comment on table public.whatsapp_conversations is
  'WhatsApp chats by Meta user_id. service_role only, deleted 12 months after the last message.';
comment on column public.whatsapp_conversations.last_inbound_at is
  'Newest message sent by the person, it opens the 24-hour window for free-form replies.';
comment on table public.whatsapp_messages is
  'WhatsApp messages, one row per wamid. service_role only.';
comment on column public.whatsapp_messages.content is
  'Type-specific fields of the message (media id, location, reaction), without credentials.';
comment on table public.whatsapp_message_statuses is
  'Delivery statuses of outbound messages, one row per wamid and status. service_role only.';

grant select, insert, update, delete on table public.whatsapp_conversations to service_role;
grant select, insert, update, delete on table public.whatsapp_messages to service_role;
grant select, insert, update, delete on table public.whatsapp_message_statuses to service_role;

commit;

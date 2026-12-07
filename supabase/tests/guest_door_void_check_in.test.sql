-- Door void: an entry can be taken back once, the counters are rebuilt from the entries left and
-- never go below zero, another event cannot void it, the pass admits again, and only the service
-- role may call it. The race with door_check_in runs in scripts/db/door-check-in-concurrency-test.ts.
begin;
select plan(20);

insert into auth.users (id, aud, role, email, created_at, updated_at) values
  ('e7000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'void-owner@example.test', now(), now());

insert into public.events (id, owner_user_id, slug, event_type, title, status) values
  ('e7100000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000001', 'void-a', 'xv', 'Void A', 'published'),
  ('e7100000-0000-4000-8000-000000000002', 'e7000000-0000-4000-8000-000000000001', 'void-b', 'xv', 'Void B', 'published');

insert into public.guest_invitations (event_id, invite_id, full_name, max_allowed_attendees) values
  ('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 'Pase de tres', 3);

create temporary table void_ids (label text primary key, id uuid) on commit drop;

insert into void_ids
select 'first', (public.door_check_in('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 1) ->> 'checkInId')::uuid;
insert into void_ids
select 'second', (public.door_check_in('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 2) ->> 'checkInId')::uuid;

select is(
  (select count(*)::integer from void_ids where id is not null),
  2,
  'door_check_in returns the id of each entry it writes'
);

select is(
  public.door_check_in('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 1) ->> 'checkInId',
  null,
  'a refused entry returns no entry id'
);

select is(
  public.door_void_check_in('e7100000-0000-4000-8000-000000000002', (select id from void_ids where label = 'second')) ->> 'status',
  'not_found',
  'another event cannot void the entry'
);

select is(
  (select checked_in_count from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001'),
  3,
  'a void from another event changes nothing'
);

select is(
  (select voided_at from public.guest_check_ins where id = (select id from void_ids where label = 'second')),
  null,
  'a void from another event leaves the entry active'
);

select is(
  public.door_void_check_in('e7100000-0000-4000-8000-000000000001', (select id from void_ids where label = 'second')) ->> 'status',
  'ok',
  'the host voids the second entry'
);

select is(
  (select checked_in_count from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001'),
  1,
  'the count drops by the people of the voided entry'
);

select isnt(
  (select voided_at from public.guest_check_ins where id = (select id from void_ids where label = 'second')),
  null,
  'the entry is kept and marked voided'
);

select is(
  public.door_void_check_in('e7100000-0000-4000-8000-000000000001', (select id from void_ids where label = 'second')) ->> 'status',
  'already_voided',
  'voiding the same entry again is reported, not repeated'
);

select is(
  (select checked_in_count from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001'),
  1,
  'a repeated void does not drop the count twice'
);

select is(
  (select last_checked_in_at from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001'),
  (select created_at from public.guest_check_ins where id = (select id from void_ids where label = 'first')),
  'the last entry time falls back to the entry that is left'
);

select is(
  (public.door_void_check_in('e7100000-0000-4000-8000-000000000001', (select id from void_ids where label = 'first')) ->> 'checkedInCount')::integer,
  0,
  'voiding every entry brings the count to zero'
);

select is(
  (select first_checked_in_at from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001'),
  null,
  'with no entries left there is no first entry time'
);

-- A count that drifted below the active entries, or a stray write, is rebuilt, never negative.
update public.guest_invitations set checked_in_count = 0
 where invite_id = 'e7200000-0000-4000-8000-000000000001';

select is(
  (public.door_void_check_in('e7100000-0000-4000-8000-000000000001', (select id from void_ids where label = 'first')) ->> 'checkedInCount')::integer,
  0,
  'voiding at zero stays at zero'
);

select is(
  public.door_check_in('e7100000-0000-4000-8000-000000000001', 'e7200000-0000-4000-8000-000000000001', 3) ->> 'status',
  'ok',
  'after the voids the whole pass can come in again'
);

select is(
  (select count(*)::integer from public.guest_check_ins
    where guest_invitation_id = (select id from public.guest_invitations where invite_id = 'e7200000-0000-4000-8000-000000000001')
      and voided_at is null),
  1,
  'only the new entry is active'
);

select is(
  public.door_void_check_in('e7100000-0000-4000-8000-000000000001', 'e7300000-0000-4000-8000-000000000999') ->> 'status',
  'not_found',
  'an unknown entry is not found'
);

select throws_ok(
  $sql$ select public.door_void_check_in(null, 'e7300000-0000-4000-8000-000000000999') $sql$,
  'P0001',
  'door_void_check_in_invalid_input',
  'a null event is invalid input'
);

select throws_ok(
  $sql$ select public.door_void_check_in('e7100000-0000-4000-8000-000000000001', null) $sql$,
  'P0001',
  'door_void_check_in_invalid_input',
  'a null entry is invalid input'
);

select ok(
  not has_function_privilege('anon', 'public.door_void_check_in(uuid, uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.door_void_check_in(uuid, uuid)', 'execute')
    and has_function_privilege('service_role', 'public.door_void_check_in(uuid, uuid)', 'execute'),
  'only the service role can call the void RPC'
);

select * from finish();
rollback;
